#!/bin/bash
# Record Temple Wallet with xctrace for one Maestro run, then stop the trace.
#
# Recording every process makes Instruments open a second debug session on the
# simulator. The simulator then relaunches Maestro's XCTest driver
# ("terminate for debugging launch request") and the in-flight tap dies with
# "Transport unreachable". Attach only to the app process Maestro just launched.
# The trace therefore starts once the app is up, and covers the rest of the
# flow. The Simulator window is brought forward, and simctl records its
# framebuffer for the whole run. That recording stays outside the XCTest
# driver. xctrace and simctl have no time limit: SIGINT after Maestro exits
# flushes both files.
#
# Usage:
#   ./xctrace-test.sh
#   XCTRACE_TEMPLATE='Animation Hitches' ./xctrace-test.sh
#   XCTRACE_DEVICE=<simulator-udid> ./xctrace-test.sh
#   XCTRACE_RELAUNCH=0 ./xctrace-test.sh   # the app is already running
#   XCTRACE_ROLE=session ./xctrace-test.sh # one recording for every flow; compare.mjs owns it
#   XCTRACE_SESSION=1 ./xctrace-test.sh    # video and Maestro only; the session recording stays up
#
# APP_ID defaults to the iOS bundle. maestro-test.sh supplies the wallet env.

set -uo pipefail

root="$(cd "$(dirname "$0")" && pwd)"
cd "$root"

template="${XCTRACE_TEMPLATE:-Time Profiler}"
out_dir="${XCTRACE_OUT_DIR:-$root/xctrace-reports}"
device="${XCTRACE_DEVICE:-}"

if [[ -z "${APP_ID:-}" ]]; then
  export APP_ID="com.madfish.temple-wallet"
fi

if [[ -z "$device" ]]; then
  udids=()
  while IFS= read -r udid; do
    [[ -n "$udid" ]] && udids+=("$udid")
  done < <(xcrun simctl list devices booted | sed -n 's/.*(\([0-9A-Fa-f-]\{36\}\)) (Booted).*/\1/p')

  if [[ "${#udids[@]}" -eq 0 ]]; then
    echo "No booted iOS simulator. Boot one, or set XCTRACE_DEVICE." >&2
    exit 1
  fi
  if [[ "${#udids[@]}" -gt 1 ]]; then
    echo "More than one simulator is booted. Set XCTRACE_DEVICE to one of:" >&2
    printf '  %s\n' "${udids[@]}" >&2
    exit 1
  fi
  device="${udids[0]}"
fi

# Animation Hitches needs a physical device. On a simulator it exits at once and
# leaves a .trace shell that Instruments rejects as missing run data.
if [[ "$template" == "Animation Hitches" ]] &&
  xcrun simctl list devices booted 2>/dev/null | grep -q "$device"; then
  echo "Animation Hitches is not supported on the simulator. Using Time Profiler." >&2
  template="Time Profiler"
fi

# xctrace rejects a partial options file. This is the Allocations template with
# freed blocks dropped while recording, so a long trace does not fill the disk.
# An appended run keeps the options stored in the original trace.
recording_options=()
if [[ "$template" == "Allocations" ]]; then
  recording_options=(--recording-options "$root/perf/allocations-recording-options.json")
fi

# Simulator apps are host processes. -ww keeps the full path, which contains
# the device id and ends in TempleWallet. A narrow `ps` truncates that away.
list_app_pids() {
  local pid cmd
  while read -r pid cmd; do
    case "$cmd" in
      *"$device"*/TempleWallet) printf '%s\n' "$pid" ;;
    esac
  done < <(ps -axww -o pid=,command=)
}

fresh_app_pid() {
  local pid
  while IFS= read -r pid; do
    [[ -z "$pid" ]] && continue
    case $'\n'"$existing_pids"$'\n' in
      *$'\n'"$pid"$'\n'*) ;;
      *) printf '%s\n' "$pid"; return 0 ;;
    esac
  done < <(list_app_pids)
  return 1
}

mkdir -p "$out_dir"
stamp="$(date +%Y-%m-%d-%H-%M-%S)"
trace="$out_dir/ios-$stamp.trace"
log="$out_dir/ios-$stamp.log"
video="$out_dir/ios-$stamp.mp4"
video_log="$out_dir/ios-$stamp.video.log"

xctrace_pid=""
video_pid=""
maestro_pid=""
xctrace_stopped=0
video_stopped=0

stop_pid() {
  local pid="$1"
  if [[ -z "$pid" ]] || ! kill -0 "$pid" 2>/dev/null; then
    [[ -n "$pid" ]] && wait "$pid" 2>/dev/null || true
    return 0
  fi
  kill -INT "$pid" 2>/dev/null || true
  for _ in $(seq 1 60); do
    if ! kill -0 "$pid" 2>/dev/null; then
      break
    fi
    sleep 0.5
  done
  wait "$pid" 2>/dev/null || true
}

# The simulator has no activity-monitoring service. Attaching that instrument
# records nothing and leaves taps on the app unanswered. Sample physical
# footprint from the host instead, and write a chart next to the other artifacts.
run_footprint_session() {
  local slug stamp raw csv html app_pid current
  slug="$(printf '%s' "$template" | tr '[:upper:]' '[:lower:]' | tr ' ' '-')"
  stamp="$(date +%Y-%m-%d-%H-%M-%S)"
  mkdir -p "$out_dir"
  raw="$out_dir/ios-$slug-$stamp.txt"
  csv="$out_dir/ios-$slug-$stamp.csv"
  html="$out_dir/ios-$slug-$stamp.html"
  : >"$raw"
  seen_pids=" "
  xctrace_pid=""

  write_footprint_chart() {
    [[ -s "$raw" ]] || return 0
    python3 "$root/perf/footprint-chart.py" "$raw" "$csv" "$html"
  }

  trap 'stop_pid "$xctrace_pid"; write_footprint_chart; exit 0' INT TERM
  echo "Sampling physical footprint for every test in this version."
  echo "Chart: $html"

  while true; do
    app_pid=""
    while [[ -z "$app_pid" ]]; do
      while IFS= read -r current; do
        [[ -z "$current" ]] && continue
        case "$seen_pids" in
          *" $current "*) ;;
          *) app_pid="$current"; break ;;
        esac
      done < <(list_app_pids)
      [[ -n "$app_pid" ]] && break
      sleep 0.5
    done

    echo "Sampling Temple Wallet ($app_pid)"
    footprint --pid "$app_pid" --sample 1 --noCategories >>"$raw" 2>&1 &
    xctrace_pid=$!
    seen_pids+="$app_pid "
    while kill -0 "$xctrace_pid" 2>/dev/null && kill -0 "$app_pid" 2>/dev/null; do
      sleep 1
    done
    stop_pid "$xctrace_pid"
  done
}

# One recording for every flow of this version. Attaching again to a process that
# is already being recorded freezes the app, so a new run is added only after
# Temple Wallet has exited and come back as a different process.
run_xctrace_session() {
  local slug stamp trace log seen_pids have_run app_pid log_from ready current new_log
  slug="$(printf '%s' "$template" | tr '[:upper:]' '[:lower:]' | tr ' ' '-')"
  stamp="$(date +%Y-%m-%d-%H-%M-%S)"
  mkdir -p "$out_dir"
  trace="$out_dir/ios-$slug-$stamp.trace"
  log="$out_dir/ios-$slug-$stamp.log"
  : >"$log"
  seen_pids=" "
  have_run=0
  xctrace_pid=""

  trap 'stop_pid "$xctrace_pid"; exit 0' INT TERM
  echo "One $template trace for every test in this version: $trace"

  while true; do
    app_pid=""
    while [[ -z "$app_pid" ]]; do
      while IFS= read -r current; do
        [[ -z "$current" ]] && continue
        case "$seen_pids" in
          *" $current "*) ;;
          *) app_pid="$current"; break ;;
        esac
      done < <(list_app_pids)
      [[ -n "$app_pid" ]] && break
      sleep 0.5
    done

    log_from="$(stat -f%z "$log" 2>/dev/null || echo 0)"
    if [[ "$have_run" -eq 1 ]]; then
      echo "Temple Wallet is back ($app_pid). Appending to $trace"
      xcrun xctrace record \
        --append-run \
        --run-name "pid-$app_pid" \
        --device "$device" \
        --attach "$app_pid" \
        --no-prompt \
        --output "$trace" \
        >>"$log" 2>&1 &
    else
      xcrun xctrace record \
        --template "$template" \
        ${recording_options[@]+"${recording_options[@]}"} \
        --device "$device" \
        --attach "$app_pid" \
        --no-prompt \
        --output "$trace" \
        >>"$log" 2>&1 &
    fi
    xctrace_pid=$!

    ready=0
    for _ in $(seq 1 40); do
      # grep -q in a pipeline returns before tail finishes, and pipefail then
      # treats that closed pipe as a failed attach.
      new_log="$(tail -c +"$((log_from + 1))" "$log" 2>/dev/null || true)"
      # "Ctrl-C to stop" is printed before a failed instrument reports that it
      # recorded nothing. Treat that as a failed attach, and do not append to it.
      if [[ "$new_log" == *"Recording failed"* || "$new_log" == *"not available on this device"* ]]; then
        break
      fi
      if [[ "$new_log" == *"Ctrl-C to stop the recording"* ]] && kill -0 "$xctrace_pid" 2>/dev/null; then
        ready=1
        break
      fi
      if ! kill -0 "$xctrace_pid" 2>/dev/null; then
        break
      fi
      sleep 0.5
    done

    if [[ "$ready" -eq 1 ]] && ! kill -0 "$xctrace_pid" 2>/dev/null; then
      ready=0
    fi
    seen_pids+="$app_pid "
    if [[ "$ready" -ne 1 ]]; then
      stop_pid "$xctrace_pid"
      if [[ "$have_run" -eq 0 ]]; then
        rm -rf "$trace"
      fi
      echo "xctrace did not attach to Temple Wallet ($app_pid). The next launch can start the trace. Log: $log" >&2
      continue
    fi

    if [[ "$have_run" -eq 0 ]]; then
      echo "Recording $template for Temple Wallet ($app_pid) on $device"
    fi
    have_run=1

    while kill -0 "$xctrace_pid" 2>/dev/null && kill -0 "$app_pid" 2>/dev/null; do
      sleep 1
    done
    stop_pid "$xctrace_pid"
  done
}

if [[ "${XCTRACE_ROLE:-}" == "session" ]]; then
  if [[ "$template" == "Activity Monitor" ]] &&
    xcrun simctl list devices booted 2>/dev/null | grep -q "$device"; then
    echo "Activity Monitor cannot attach on the simulator. Sampling physical footprint instead."
    run_footprint_session
  fi
  run_xctrace_session
  exit 0
fi

stop_recording() {
  if [[ "$xctrace_stopped" -eq 1 ]]; then
    return 0
  fi
  xctrace_stopped=1
  stop_pid "$xctrace_pid"
}

stop_video() {
  if [[ "$video_stopped" -eq 1 ]]; then
    return 0
  fi
  video_stopped=1
  stop_pid "$video_pid"
}

finish() {
  stop_video
  stop_recording
}

stop_maestro() {
  if [[ -n "$maestro_pid" ]] && kill -0 "$maestro_pid" 2>/dev/null; then
    kill -INT "$maestro_pid" 2>/dev/null || true
    wait "$maestro_pid" 2>/dev/null || true
  fi
}

trap 'stop_maestro; finish; exit 130' INT TERM
trap finish EXIT

open -a Simulator >/dev/null 2>&1 || true

xcrun simctl io "$device" recordVideo --codec=h264 --force "$video" >"$video_log" 2>&1 &
video_pid=$!
video_ready=0
for _ in $(seq 1 40); do
  if grep -q "Recording started" "$video_log" 2>/dev/null; then
    video_ready=1
    break
  fi
  if ! kill -0 "$video_pid" 2>/dev/null; then
    break
  fi
  sleep 0.25
done
if [[ "$video_ready" -eq 1 ]]; then
  echo "Simulator is in front. Video: $video"
else
  echo "Screen recording did not start. The test continues. Log: $video_log" >&2
  cat "$video_log" >&2 || true
fi

existing_pids="$(list_app_pids | sort -u)"

now_ms() {
  perl -MTime::HiRes=time -e 'printf "%d\n", time * 1000'
}

# This script already records the simulator. A second recorder would fail.
maestro_started="$(now_ms)"
if [[ -n "${MAESTRO_FLOW:-}" ]]; then
  HOST_VIDEO=0 bash "$root/maestro-test.sh" "$MAESTRO_FLOW" &
else
  HOST_VIDEO=0 bash "$root/maestro-test.sh" &
fi
maestro_pid=$!

# A relaunch shows up as a new process, and the trace has to follow that one.
# XCTRACE_RELAUNCH=0 means this flow leaves the app running, so attach to it.
app_pid=""
for _ in $(seq 1 140); do
  if ! kill -0 "$maestro_pid" 2>/dev/null; then
    break
  fi
  if app_pid="$(fresh_app_pid)"; then
    break
  fi
  if [[ "${XCTRACE_RELAUNCH:-1}" == "0" ]]; then
    current="$(list_app_pids | head -n 1)"
    if [[ -n "$current" ]]; then
      app_pid="$current"
      break
    fi
  fi
  sleep 0.5
done

# A session recording is already attached for this template. Starting another
# one against the running app freezes it.
if [[ "${XCTRACE_SESSION:-}" == "1" ]]; then
  :
elif [[ -z "$app_pid" ]]; then
  echo "Temple Wallet did not stay running long enough to attach xctrace." >&2
else
  xcrun xctrace record \
    --template "$template" \
    ${recording_options[@]+"${recording_options[@]}"} \
    --device "$device" \
    --attach "$app_pid" \
    --no-prompt \
    --output "$trace" \
    >"$log" 2>&1 &
  xctrace_pid=$!

  ready=0
  for _ in $(seq 1 40); do
    if grep -q "Ctrl-C to stop the recording" "$log" 2>/dev/null; then
      ready=1
      break
    fi
    if ! kill -0 "$xctrace_pid" 2>/dev/null; then
      break
    fi
    sleep 0.5
  done

  if [[ "$ready" -eq 1 ]]; then
    echo "Recording $template for Temple Wallet ($app_pid) on $device"
    echo "Trace: $trace"
  else
    echo "xctrace did not attach to Temple Wallet ($app_pid). The test continues. Log: $log" >&2
    cat "$log" >&2 || true
  fi
fi

maestro_status=0
wait "$maestro_pid" || maestro_status=$?
maestro_pid=""
maestro_ended="$(now_ms)"
if [[ -n "$maestro_started" && -n "$maestro_ended" ]]; then
  echo "MAESTRO_MS $((maestro_ended - maestro_started))"
fi

finish
if [[ "${XCTRACE_SESSION:-}" != "1" && -d "$trace" ]]; then
  echo "Saved $trace"
fi
if [[ -f "$video" ]]; then
  echo "Saved $video"
fi
exit "$maestro_status"
