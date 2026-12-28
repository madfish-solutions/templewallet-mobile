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
video_chunk_pid=""
video_chunk_dir=""
video_stop_flag=""
video_kind=""
video_file=""
video_stopped=0
# Android's emulator recorder and screenrecord both close the file at three
# minutes. A new piece starts before that, and the pieces are joined at the end.
# Each piece is already a finished file, so a crash keeps the minutes recorded so far.
VIDEO_CHUNK_SECONDS=150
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

join_video_chunks() {
  local ext="${video_file##*.}"
  local chunks=() chunk list
  while IFS= read -r chunk; do
    [[ -s "$chunk" ]] && chunks+=("$chunk")
  done < <(find "$video_chunk_dir" -name "chunk-*.${ext}" -type f | sort)
  if [[ ${#chunks[@]} -eq 0 ]]; then
    return 0
  fi
  if [[ ${#chunks[@]} -eq 1 ]]; then
    mv "${chunks[0]}" "$video_file"
    rmdir "$video_chunk_dir" 2>/dev/null || true
    echo "Saved $video_file"
    return 0
  fi
  if ! command -v ffmpeg >/dev/null 2>&1; then
    echo "ffmpeg is not installed, so the recording stays in $video_chunk_dir" >&2
    return 0
  fi
  list="$video_chunk_dir/concat.txt"
  : >"$list"
  for chunk in "${chunks[@]}"; do
    printf "file '%s'\n" "$chunk" >>"$list"
  done
  # Copying the streams joins the pieces without encoding them again.
  if ffmpeg -y -loglevel error -f concat -safe 0 -i "$list" -c copy "$video_file" >>"$MAESTRO_ARTIFACTS/video.log" 2>&1; then
    rm -f "${chunks[@]}" "$list"
    rmdir "$video_chunk_dir" 2>/dev/null || true
    echo "Saved $video_file"
  else
    echo "The recording pieces could not be joined. They stay in $video_chunk_dir" >&2
  fi
}

# The emulator writes each piece on this machine. stop closes the current file.
record_emu_chunks() {
  local index=0 elapsed=0 chunk
  while [[ ! -f "$video_stop_flag" ]]; do
    chunk="$video_chunk_dir/$(printf 'chunk-%03d.webm' "$index")"
    if ! adb emu screenrecord start "$chunk" >>"$MAESTRO_ARTIFACTS/video.log" 2>&1; then
      echo "Emulator screen recording did not start." >>"$MAESTRO_ARTIFACTS/video.log"
      return 1
    fi
    elapsed=0
    while [[ "$elapsed" -lt "$VIDEO_CHUNK_SECONDS" && ! -f "$video_stop_flag" ]]; do
      sleep 1
      elapsed=$((elapsed + 1))
    done
    adb emu screenrecord stop >>"$MAESTRO_ARTIFACTS/video.log" 2>&1 || true
    sleep 0.5
    index=$((index + 1))
  done
}

# A physical device encodes in the guest. --time-limit asks it to close the file
# itself; an interrupt does the same for the last piece.
record_shell_chunks() {
  local index=0 remote chunk
  while [[ ! -f "$video_stop_flag" ]]; do
    remote="/sdcard/temple-perf-video-$(printf '%03d' "$index").mp4"
    chunk="$video_chunk_dir/$(printf 'chunk-%03d.mp4' "$index")"
    adb shell rm -f "$remote" >/dev/null 2>&1 || true
    adb shell screenrecord --time-limit "$VIDEO_CHUNK_SECONDS" "$remote" >>"$MAESTRO_ARTIFACTS/video.log" 2>&1 || true
    if [[ -f "$video_stop_flag" ]]; then
      sleep 1
    fi
    adb pull "$remote" "$chunk" >>"$MAESTRO_ARTIFACTS/video.log" 2>&1 || true
    adb shell rm -f "$remote" >/dev/null 2>&1 || true
    index=$((index + 1))
  done
}

stop_video() {
  if [[ "$video_stopped" -eq 1 ]]; then
    return 0
  fi
  video_stopped=1
  if [[ -n "$video_stop_flag" ]]; then
    touch "$video_stop_flag"
  fi
  if [[ "$video_kind" == "emu" ]]; then
    adb emu screenrecord stop >>"$MAESTRO_ARTIFACTS/video.log" 2>&1 || true
  elif [[ "$video_kind" == "shell" ]]; then
    local screen_pid
    screen_pid="$(adb shell pidof screenrecord 2>/dev/null | tr -d '\r' || true)"
    if [[ -n "$screen_pid" ]]; then
      adb shell kill -INT "$screen_pid" >/dev/null 2>&1 || true
    fi
  fi
  if [[ -n "$video_chunk_pid" ]]; then
    local _wait
    for _wait in $(seq 1 240); do
      if ! kill -0 "$video_chunk_pid" 2>/dev/null; then
        break
      fi
      sleep 0.25
    done
    if kill -0 "$video_chunk_pid" 2>/dev/null; then
      kill -TERM "$video_chunk_pid" 2>/dev/null || true
    fi
    wait "$video_chunk_pid" 2>/dev/null || true
    video_chunk_pid=""
  fi
  if [[ -n "$video_pid" ]] && kill -0 "$video_pid" 2>/dev/null; then
    kill -INT "$video_pid" 2>/dev/null || true
    local _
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
  if [[ -n "$video_chunk_dir" && -n "$video_file" ]]; then
    join_video_chunks
  elif [[ -n "$video_file" && -f "$video_file" ]]; then
    echo "Saved $video_file"
  fi
  rm -f "$video_stop_flag"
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
      local artifacts _wait started=0
      artifacts="$(cd "$MAESTRO_ARTIFACTS" && pwd)"
      video_chunk_dir="$artifacts/video-chunks"
      rm -rf "$video_chunk_dir"
      mkdir -p "$video_chunk_dir"
      video_stop_flag="$artifacts/video.stop"
      rm -f "$video_stop_flag"
      video_file="$artifacts/video.webm"
      record_emu_chunks &
      video_chunk_pid=$!
      for _wait in $(seq 1 20); do
        if find "$video_chunk_dir" -name 'chunk-*.webm' -type f | grep -q .; then
          started=1
          break
        fi
        if ! kill -0 "$video_chunk_pid" 2>/dev/null; then
          break
        fi
        sleep 0.25
      done
      if [[ "$started" -eq 1 ]]; then
        video_kind="emu"
      else
        touch "$video_stop_flag"
        adb emu screenrecord stop >>"$artifacts/video.log" 2>&1 || true
        wait "$video_chunk_pid" 2>/dev/null || true
        video_chunk_pid=""
        rm -rf "$video_chunk_dir"
        mkdir -p "$video_chunk_dir"
        rm -f "$video_stop_flag"
        video_file="$artifacts/video.mp4"
        record_shell_chunks &
        video_chunk_pid=$!
        video_kind="shell"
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

# Android 15 draws Gboard's stylus tutorial over the first text field.
disable_stylus_handwriting() {
  [[ "$APP_ID" == "com.templewallet" ]] || return 0
  local sdk current
  sdk="$(adb shell getprop ro.build.version.sdk 2>/dev/null | tr -d '\r')"
  [[ "$sdk" =~ ^[0-9]+$ && "$sdk" -ge 35 ]] || return 0
  current="$(adb shell settings get secure stylus_handwriting_enabled 2>/dev/null | tr -d '\r')"
  [[ "$current" == "0" ]] && return 0
  if ! adb shell settings put secure stylus_handwriting_enabled 0; then
    echo "Could not turn off Gboard's stylus tutorial (stylus_handwriting_enabled)." >&2
    exit 1
  fi
  echo "Turned off Gboard's stylus tutorial on this Android 15 device."
}

if [[ "$APP_ID" == "com.templewallet" ]]; then
  bash "$(pwd)/perf/ensure-android-storage.sh" || exit 1
fi

trap 'stop_log_watch; stop_video' EXIT
start_video

if [[ "$APP_ID" == "com.madfish.temple-wallet" ]]; then
  reap_ios_driver
else
  disable_stylus_handwriting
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
