#!/bin/bash

cd "$(dirname "$0")"

# shellcheck disable=SC1091
source "$(pwd)/perf/env.sh"
load_perf_env "$(pwd)"
require_perf_secrets

# Android package unless the caller set one. The iOS script sets the iOS bundle.
if [[ -z "${APP_ID:-}" ]]; then
  export APP_ID="com.templewallet"
fi

flow="${1:-maestro/import-wallet.yaml}"

args=(
  -e "APP_ID=${APP_ID}"
  -e "HERMES_PROFILE=${HERMES_PROFILE:-0}"
  -e "DEFAULT_HD_ACCOUNT_SEED_PHRASE=${DEFAULT_HD_ACCOUNT_SEED_PHRASE}"
  -e "DEFAULT_PASSWORD=${DEFAULT_PASSWORD}"
)
if [[ -n "${WHALE_NAME:-}" ]]; then
  args+=(-e "WHALE_NAME=${WHALE_NAME}")
fi
if [[ -n "${WHALE_ADDRESS:-}" ]]; then
  args+=(-e "WHALE_ADDRESS=${WHALE_ADDRESS}")
fi
if [[ -n "${NFT_INDEX:-}" ]]; then
  args+=(-e "NFT_INDEX=${NFT_INDEX}")
fi
if [[ -n "${ACCOUNT_QUERY:-}" ]]; then
  args+=(-e "ACCOUNT_QUERY=${ACCOUNT_QUERY}")
fi

# These flags belong to the top-level maestro command. hierarchy rejects them
# after its subcommand, and an Android emulator is chosen when one is connected.
maestro_opts=()
case "$APP_ID" in
  com.madfish.temple-wallet) maestro_opts+=(--platform ios) ;;
  com.templewallet) maestro_opts+=(--platform android) ;;
esac
if [[ -n "${MAESTRO_DEVICE:-}" ]]; then
  maestro_opts+=(--device "$MAESTRO_DEVICE")
fi

# Screenshots, the Maestro log, and Maestro's own screen recording land here.
# A host recording fills video.mp4 when this run is not already being recorded.
test_opts=()
video_pid=""
video_file=""
device_video=""
emu_video=0
video_stopped=0
if [[ -n "${MAESTRO_ARTIFACTS:-}" ]]; then
  mkdir -p "$MAESTRO_ARTIFACTS"
  test_opts+=(--debug-output "$MAESTRO_ARTIFACTS" --flatten-debug-output)
fi
# Maestro 2.13 otherwise uninstalls its Android driver after every flow and
# streams the APK through adb on the next one. That write can fill the adb
# socket and never return. Leave a driver that is already installed.
if [[ "$APP_ID" == "com.templewallet" ]]; then
  test_opts+=(--no-reinstall-driver)
fi

stop_video() {
  if [[ "$video_stopped" -eq 1 ]]; then
    return 0
  fi
  video_stopped=1
  if [[ -n "$video_pid" ]] && kill -0 "$video_pid" 2>/dev/null; then
    kill -INT "$video_pid" 2>/dev/null || true
    for _ in $(seq 1 40); do
      if ! kill -0 "$video_pid" 2>/dev/null; then
        break
      fi
      sleep 0.25
    done
  fi
  if [[ -n "$video_pid" ]]; then
    wait "$video_pid" 2>/dev/null || true
  fi
  video_pid=""
  if [[ "$emu_video" -eq 1 ]]; then
    # The emulator already wrote the file on this machine. stop only closes it.
    adb emu screenrecord stop >>"$MAESTRO_ARTIFACTS/video.log" 2>&1 || true
    emu_video=0
  fi
  if [[ -n "$device_video" ]]; then
    adb pull "$device_video" "$video_file" >/dev/null 2>&1 || true
    adb shell rm -f "$device_video" >/dev/null 2>&1 || true
    device_video=""
  fi
  if [[ -n "$video_file" && -f "$video_file" ]]; then
    echo "Saved $video_file"
  fi
}

start_video() {
  if [[ -z "${MAESTRO_ARTIFACTS:-}" || "${HOST_VIDEO:-1}" == "0" ]]; then
    return 0
  fi
  case "$APP_ID" in
    com.madfish.temple-wallet)
      local device="${MAESTRO_DEVICE:-}"
      if [[ -z "$device" ]]; then
        device="$(xcrun simctl list devices booted | sed -n 's/.*(\([0-9A-Fa-f-]\{36\}\)) (Booted).*/\1/p' | head -n 1)"
      fi
      if [[ -z "$device" ]]; then
        echo "No booted simulator, so this run has no screen recording." >&2
        video_file=""
        return 0
      fi
      video_file="$MAESTRO_ARTIFACTS/video.mp4"
      xcrun simctl io "$device" recordVideo --codec=h264 --force "$video_file" >"$MAESTRO_ARTIFACTS/video.log" 2>&1 &
      video_pid=$!
      ;;
    com.templewallet)
      # The emulator records frames it already displayed and writes them here.
      # adb shell screenrecord encodes inside the guest, then rewrites the mp4 when it stops.
      video_file="$(cd "$MAESTRO_ARTIFACTS" && pwd)/video.webm"
      if adb emu screenrecord start "$video_file" >"$MAESTRO_ARTIFACTS/video.log" 2>&1; then
        emu_video=1
      else
        video_file="$MAESTRO_ARTIFACTS/video.mp4"
        device_video="/sdcard/temple-perf-video.mp4"
        adb shell rm -f "$device_video" >/dev/null 2>&1 || true
        # A physical device has no emulator recorder. screenrecord stops after three minutes.
        adb shell screenrecord --time-limit 180 "$device_video" >"$MAESTRO_ARTIFACTS/video.log" 2>&1 &
        video_pid=$!
      fi
      ;;
  esac
}

# A previous XCUITest runner keeps its port. The next flow then cannot bind it
# and never reaches the first tap. Drop those leftovers before starting.
reap_ios_driver() {
  pkill -f 'maestro-driver-iosUITests-Runner' >/dev/null 2>&1 || true
  pkill -f 'maestro-driver-ios-config.xctestrun' >/dev/null 2>&1 || true
}

watch_pid=""
stall_flag=""
stop_log_watch() {
  if [[ -n "$watch_pid" ]]; then
    kill "$watch_pid" 2>/dev/null || true
    wait "$watch_pid" 2>/dev/null || true
    watch_pid=""
  fi
}

# Bytes of a log written before this session. A retried flow appends to the same
# artifact log, so only new bytes count as this session starting.
log_offset() {
  local file="$1"
  if [[ -n "$file" && -f "$file" ]]; then
    stat -f%z "$file" 2>/dev/null || echo 0
  else
    echo 0
  fi
}

# "Running flow" means the driver is up and the commands have started. With
# --debug-output that line is in the artifact log, not ~/.maestro/tests.
flow_started_in() {
  local file="$1"
  local offset="$2"
  [[ -n "$file" && -f "$file" ]] || return 1
  local size
  size=$(stat -f%z "$file" 2>/dev/null || echo 0)
  if [[ "$size" -lt "$offset" ]]; then
    offset=0
  fi
  tail -c +$((offset + 1)) "$file" 2>/dev/null | grep -q 'Running flow '
}

# The driver install has no timeout. A healthy session prints "Running flow"
# about a second after the device is selected. Stop a session that never does,
# then let the caller restart adb so the next attempt is not stuck on that stream.
start_android_stall_watch() {
  local maestro_pid="$1"
  local started artifact_log="" artifact_offset=0
  started=$(date +%s)
  if [[ -n "${MAESTRO_ARTIFACTS:-}" ]]; then
    artifact_log="$MAESTRO_ARTIFACTS/maestro.log"
    artifact_offset=$(log_offset "$artifact_log")
  fi
  stall_flag="${TMPDIR:-/tmp}/maestro-driver-stall.$$"
  rm -f "$stall_flag"
  (
    local limit=90
    local tests_dir="${HOME}/.maestro/tests"
    while kill -0 "$maestro_pid" 2>/dev/null; do
      local now=$(( $(date +%s) ))
      local log="" newest=0 mtime=0
      if flow_started_in "$artifact_log" "$artifact_offset"; then
        break
      fi
      if [[ -d "$tests_dir" ]]; then
        while IFS= read -r candidate; do
          [[ -n "$candidate" ]] || continue
          mtime=$(stat -f%m "$candidate" 2>/dev/null || echo 0)
          if [[ "$mtime" -ge $((started - 2)) && "$mtime" -ge "$newest" ]]; then
            log="$candidate"
            newest=$mtime
          fi
        done < <(find "$tests_dir" -name maestro.log -type f -newermt "@$((started - 2))" 2>/dev/null)
      fi
      if flow_started_in "$log" 0; then
        break
      fi
      if [[ $((now - started)) -ge "$limit" ]]; then
        echo "MAESTRO_DRIVER_STALL Android driver produced no flow command for ${limit}s"
        touch "$stall_flag"
        kill -KILL "$maestro_pid" 2>/dev/null || true
        break
      fi
      sleep 2
    done
  ) &
  watch_pid=$!
}

restart_adb_after_stall() {
  [[ -n "$stall_flag" && -f "$stall_flag" ]] || return 0
  rm -f "$stall_flag"
  adb kill-server >/dev/null 2>&1 || true
  adb start-server >/dev/null 2>&1 || true
  local _attempt
  for _attempt in $(seq 1 20); do
    if adb devices 2>/dev/null | grep -q $'\tdevice'; then
      return 0
    fi
    sleep 1
  done
}

# After the driver process dies, Maestro retries isScreenStatic with no pause and
# writes a full stack for every try. A healthy debug log stays under a few MB.
start_log_watch() {
  local maestro_pid="$1"
  [[ -n "${MAESTRO_ARTIFACTS:-}" ]] || return 0
  (
    local log="$MAESTRO_ARTIFACTS/maestro.log"
    local size=0
    while kill -0 "$maestro_pid" 2>/dev/null; do
      if [[ -f "$log" ]]; then
        size=$(stat -f%z "$log" 2>/dev/null || echo 0)
        if [[ "$size" -gt 8388608 ]]; then
          echo "MAESTRO_DRIVER_LOST debug log passed 8MB after the iOS driver stopped answering"
          kill -KILL "$maestro_pid" 2>/dev/null || true
          reap_ios_driver
          break
        fi
      fi
      sleep 0.5
    done
  ) &
  watch_pid=$!
}

trap 'stop_log_watch; stop_video' EXIT
start_video

if [[ "$APP_ID" == "com.madfish.temple-wallet" ]]; then
  reap_ios_driver
fi

maestro_status=0
maestro "${maestro_opts[@]}" test "${test_opts[@]}" "${args[@]}" "$flow" &
maestro_pid=$!
if [[ "$APP_ID" == "com.madfish.temple-wallet" ]]; then
  start_log_watch "$maestro_pid"
elif [[ "$APP_ID" == "com.templewallet" ]]; then
  start_android_stall_watch "$maestro_pid"
fi
wait "$maestro_pid" || maestro_status=$?
stop_log_watch
restart_adb_after_stall
stop_video
exit "$maestro_status"
