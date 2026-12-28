#!/bin/bash
# Make sure the Android device used for tests has enough /data space.
#
# Android Studio can show 24 GB while an existing emulator still mounts the
# userdata image it was created with. Play Store images start at 6 GB, qcow2
# overlays ignore a later config.ini size, and a snapshot restores that old
# geometry. The guest /data size is what fills up during a long run.

set -uo pipefail

TARGET_PARTITION="24G"
MIN_DATA_KB=$((16 * 1024 * 1024))
MIN_FREE_KB=$((2 * 1024 * 1024))
BOOT_TIMEOUT_SECONDS=600

adb_cmd=(adb)
serial="${ANDROID_SERIAL:-${MAESTRO_DEVICE:-}}"

usage() {
  echo "Usage: bash perf/ensure-android-storage.sh" >&2
}

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  usage
  exit 0
fi

select_device() {
  local serials=() listed state
  if [[ -n "$serial" ]]; then
    adb_cmd+=(-s "$serial")
    return 0
  fi

  while read -r listed state; do
    [[ "$state" == "device" ]] && serials+=("$listed")
  done < <(adb devices | tail -n +2)

  if [[ "${#serials[@]}" -eq 0 ]]; then
    echo "No Android device is connected. Start an emulator, or set ANDROID_SERIAL." >&2
    exit 1
  fi
  if [[ "${#serials[@]}" -gt 1 ]]; then
    echo "More than one Android device is connected. Set ANDROID_SERIAL to one of:" >&2
    printf '  %s\n' "${serials[@]}" >&2
    exit 1
  fi
  serial="${serials[0]}"
  adb_cmd+=(-s "$serial")
}

adb_shell() {
  "${adb_cmd[@]}" shell "$@"
}

read_data_usage() {
  local total_kb="" free_kb=""
  # toybox df prints 1K-blocks and Available. A wrapped line puts those numbers first.
  read -r total_kb free_kb < <(
    adb_shell df -k /data | tr -d '\r' | awk '
      NR == 1 { next }
      NF >= 4 && $2 ~ /^[0-9]+$/ { print $2, $4; exit }
      NF >= 3 && $1 ~ /^[0-9]+$/ { print $1, $3; exit }
    '
  )
  if [[ ! "$total_kb" =~ ^[0-9]+$ || ! "$free_kb" =~ ^[0-9]+$ ]]; then
    echo "Could not read /data usage from the Android device." >&2
    adb_shell df -k /data >&2 || true
    exit 1
  fi
  DATA_TOTAL_KB="$total_kb"
  DATA_FREE_KB="$free_kb"
}

format_gb() {
  awk -v kb="$1" 'BEGIN { printf "%.1f", kb / 1024 / 1024 }'
}

is_emulator() {
  local qemu
  qemu="$(adb_shell getprop ro.kernel.qemu | tr -d '\r')"
  [[ "$qemu" == "1" || "$serial" == emulator-* ]]
}

find_emulator() {
  local candidate
  for candidate in \
    "${ANDROID_HOME:-}/emulator/emulator" \
    "${ANDROID_SDK_ROOT:-}/emulator/emulator" \
    "$HOME/Library/Android/sdk/emulator/emulator"; do
    if [[ -x "$candidate" ]]; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  if command -v emulator >/dev/null 2>&1; then
    command -v emulator
    return 0
  fi
  return 1
}

avd_directory() {
  local name="$1"
  local home="${ANDROID_AVD_HOME:-$HOME/.android/avd}"
  local ini="$home/${name}.ini"
  local path=""
  if [[ -f "$ini" ]]; then
    path="$(awk -F= '/^path=/{print $2; exit}' "$ini" | tr -d '\r')"
  fi
  if [[ -z "$path" ]]; then
    path="$home/${name}.avd"
  fi
  if [[ ! -d "$path" ]]; then
    echo "Could not find the AVD directory for $name." >&2
    exit 1
  fi
  printf '%s\n' "$path"
}

set_partition_size() {
  local config="$1"
  if grep -Eq '^disk\.dataPartition\.size=' "$config"; then
    if [[ "$(uname -s)" == "Darwin" ]]; then
      sed -i '' "s/^disk\\.dataPartition\\.size=.*/disk.dataPartition.size=${TARGET_PARTITION}/" "$config"
    else
      sed -i "s/^disk\\.dataPartition\\.size=.*/disk.dataPartition.size=${TARGET_PARTITION}/" "$config"
    fi
  else
    printf '\ndisk.dataPartition.size=%s\n' "$TARGET_PARTITION" >>"$config"
  fi
}

wait_for_boot() {
  local deadline=$((SECONDS + BOOT_TIMEOUT_SECONDS))
  local boot=""
  "${adb_cmd[@]}" wait-for-device
  while ((SECONDS < deadline)); do
    boot="$(adb_shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')"
    if [[ "$boot" == "1" ]]; then
      return 0
    fi
    sleep 2
  done
  echo "The emulator did not finish booting within ${BOOT_TIMEOUT_SECONDS} seconds." >&2
  exit 1
}

wait_for_disconnect() {
  local deadline=$((SECONDS + 60))
  while ((SECONDS < deadline)); do
    if ! "${adb_cmd[@]}" get-state >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  echo "The emulator did not stop." >&2
  exit 1
}

clear_perfetto_traces() {
  adb_shell rm -rf /data/misc/perfetto-traces >/dev/null 2>&1 || true
}

recreate_emulator_userdata() {
  local emulator avd_name avd_dir config log_file
  emulator="$(find_emulator)" || {
    echo "The Android emulator binary was not found. Install the SDK emulator package." >&2
    exit 1
  }

  avd_name="$(adb_shell getprop ro.boot.qemu.avd_name | tr -d '\r')"
  if [[ -z "$avd_name" ]]; then
    avd_name="$("${adb_cmd[@]}" emu avd name | tr -d '\r' | awk 'NF && $0 != "OK" { print; exit }')"
  fi
  if [[ -z "$avd_name" ]]; then
    echo "Could not read the emulator AVD name." >&2
    exit 1
  fi

  avd_dir="$(avd_directory "$avd_name")"
  config="$avd_dir/config.ini"
  if [[ ! -f "$config" ]]; then
    echo "AVD config not found: $config" >&2
    exit 1
  fi

  echo "Growing $avd_name userdata to ${TARGET_PARTITION}. Studio's size does not enlarge an existing qcow2 image, so the emulator will be reset."
  set_partition_size "$config"

  "${adb_cmd[@]}" emu kill >/dev/null
  wait_for_disconnect

  log_file="${TMPDIR:-/tmp}"
  log_file="${log_file%/}/temple-emulator-${avd_name}.log"
  # Recreating userdata is what actually applies disk.dataPartition.size.
  # A snapshot would restore the old 6 GB geometry. Start in a new session so
  # the emulator stays up after this script exits.
  python3 - "$emulator" "$avd_name" "$log_file" <<'PY'
import os
import sys

emulator, avd_name, log_file = sys.argv[1:4]
pid = os.fork()
if pid > 0:
    os.waitpid(pid, 0)
    sys.exit(0)
os.setsid()
pid = os.fork()
if pid > 0:
    sys.exit(0)
log_fd = os.open(log_file, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o644)
os.dup2(log_fd, 1)
os.dup2(log_fd, 2)
null_fd = os.open("/dev/null", os.O_RDONLY)
os.dup2(null_fd, 0)
os.execv(
    emulator,
    [emulator, "-avd", avd_name, "-wipe-data", "-no-snapshot-load", "-no-snapshot-save"],
)
PY
  echo "Cold-booting $avd_name. Emulator log: $log_file"
  wait_for_boot
}

require_pin_after_reset() {
  local disabled
  disabled="$(adb_shell locksettings get-disabled | tr -d '\r')"
  if [[ "$disabled" == "true" ]]; then
    echo "The emulator was reset to enlarge /data. Set a screen lock PIN, then trust the mitmproxy certificate again before running tests." >&2
    exit 1
  fi
}

select_device
read_data_usage

if ((DATA_TOTAL_KB < MIN_DATA_KB)); then
  echo "Android /data is $(format_gb "$DATA_TOTAL_KB") GB, which is too small for these tests."
  if ! is_emulator; then
    echo "This physical device does not have enough internal storage." >&2
    exit 1
  fi
  recreate_emulator_userdata
  read_data_usage
  if ((DATA_TOTAL_KB < MIN_DATA_KB)); then
    echo "After the reset, /data is still $(format_gb "$DATA_TOTAL_KB") GB." >&2
    exit 1
  fi
  echo "Android /data is now $(format_gb "$DATA_TOTAL_KB") GB with $(format_gb "$DATA_FREE_KB") GB free."
  require_pin_after_reset
fi

if ((DATA_FREE_KB < MIN_FREE_KB)); then
  clear_perfetto_traces
  read_data_usage
fi

if ((DATA_FREE_KB < MIN_FREE_KB)); then
  echo "Android /data has $(format_gb "$DATA_FREE_KB") GB free of $(format_gb "$DATA_TOTAL_KB") GB. Free at least 2 GB before running tests." >&2
  exit 1
fi

echo "Android /data has $(format_gb "$DATA_FREE_KB") GB free of $(format_gb "$DATA_TOTAL_KB") GB."
