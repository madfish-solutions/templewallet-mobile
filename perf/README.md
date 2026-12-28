# Performance comparison

Compare two git versions of the release app on the same watch-only wallet. The phone is the machine: this does not throttle CPU.

## Tools

Install Python and FFMPEG:
```bash
brew install python
brew install ffmpeg
```
If you don't have Homebrew, [install it](https://brew.sh/), which is better, or use the manuals for your system package manager.

Install [Maestro](https://docs.maestro.dev/get-started/quickstart). It drives the app during a comparison.

Install [Flashlight](https://docs.flashlight.dev/test/) when you want an Android score. It stays a separate command and cannot run beside Perfetto.

Use an Android emulator with 4 GB of RAM, 2 cores, and 24 GB of internal storage. There is no such stock AVD in Android Studio, so you have to either create it in Android studio, using 'Additional settings' tab of 'Configure virtual device' step, or create it in these steps:
1. Ensure you have Android SDK installed and `avdmanager` is found by your command shell. If you don't have Android SDK installed, use Android Studio to install it. If it is just not found by your shell, edit shell configuration file (like `.bashrc` for Bash or `.zshrc` for Zsh) and apply its changes.
2. Run `avdmanager create avd -n temple_perf -k "system-images;android-35;google_apis_playstore;arm64-v8a" -d pixel_9_pro`. If you want to use another image than Android 15 arm64-8a, adjust `-k` option according to the parameter of your image.
3. Set `hw.ramSize=4096`, `hw.cpu.ncore=2`, and `disk.dataPartition.size=24G` in `config.ini` file of the new emulator.

Android Studio can show 24 GB while an existing Play Store emulator still mounts the 6 GB userdata image it was created with. Changing Internal storage later does not enlarge that qcow2 image, and a snapshot restores the old size. Before an Android comparison, install, or Maestro flow, the test script reads `df /data`. If the mounted partition is smaller than 16 GB, it writes `disk.dataPartition.size=24G`, cold-boots the emulator with `-wipe-data`, and checks `df /data` again. That reset clears the emulator, so set a screen lock PIN and trust the mitmproxy certificate again. A physical device is only checked. The same script also stops the run when `/data` has less than 2 GB free, after deleting leftover Perfetto traces.

On Android 15, Gboard opens its "Try out your stylus" tutorial over the first text field, and the watch-only import cannot type. Before an Android flow, the test script runs `adb shell settings put secure stylus_handwriting_enabled 0` when the device is API 35 or newer and that setting is not already off.

iOS uses a booted simulator. 

### mitmproxy

The comparison replays wallet API answers from a cache. Install the binaries from the [mitmproxy installation guide](https://docs.mitmproxy.org/stable/overview/installation/), then start `mitmproxy` once. The first launch creates the certificate in `~/.mitmproxy/` and shows whether the proxy is listening on port 8080. Leave it running while you finish the steps for the platform you will measure. Quit it before a comparison: the measured run uses `mitmdump` instead, as shown below.

**iOS simulator.** The simulator uses the Mac network, so the certificate has to be trusted there and the Mac has to send traffic through the proxy.

1. Boot the simulator. `xcrun simctl list` prints the booted simulators. Copy the GUID of the one you will use.
2. Install the certificate into that simulator:

   ```bash
   xcrun simctl keychain <simulator-guid> add-cert ~/.mitmproxy/mitmproxy-ca-cert.pem
   ```

3. Trust the same certificate in the Mac system keychain:

   ```bash
   sudo security add-trusted-cert -d -p ssl -p basic -k /Library/Keychains/System.keychain ~/.mitmproxy/mitmproxy-ca-cert.pem
   ```

4. Open the Mac network settings for the connection you use and set its proxy to `localhost`, port `8080`.

   ![Web proxy and secure web proxy set to 127.0.0.1 port 8080](https://miro.medium.com/v2/resize:fit:1400/format:webp/1*eN-SHr-8wXXqqz1TQ4gSxA.png)

5. On the simulator, open Safari at `http://mitm.it` and follow the iOS instructions.

6. Turn on full trust for that same CA under Settings → General → About → Certificate Trust Settings.

Turn the Mac proxy off when you are finished. While it is on, traffic from this computer goes through mitmproxy as well. Wallet API hosts are decrypted. Every other host, including those Mac apps, is tunneled with its own certificate. `python3 api-cache.py --serve` starts `mitmdump` again if that process exits. A comparison starts the same command when nothing is listening on port 8080.

**Android emulator.** The emulator has its own network settings. Start the emulator you will use for the tests, open its current network details, and edit that connection. Set a manual proxy to the computer's address on the local network and port `8080`. Save, open Chrome in the emulator at `http://mitm.it`, and follow the Android instructions.

**Check.** From the simulator or emulator, open any page. The running `mitmproxy` window should list that request.

## Run

Before running tests on Android simulator, set up screen lock at least with PIN and make sure the `.env` file has `HERMES_RELEASE_PROFILE_ENABLED` set to `true`.

```bash
# Point mitmproxy at the cache, with the warm-up fill on, and leave it running.
# TW_API_CACHE is read from .env.perf. Unset, this proxy and yarn perf both use <repo>/api-cache.
# --serve starts mitmdump again if it exits.
TW_API_CACHE_FILL=1 python3 api-cache.py --serve

yarn perf --platform android base=$(git merge-base HEAD development) mine=.
yarn perf --platform ios --profile etherlink base=$(git merge-base HEAD development) mine=.
```

`.env.perf` is gitignored. It holds `XCTRACE_TEMPLATE`, `DEFAULT_HD_ACCOUNT_SEED_PHRASE`, `DEFAULT_PASSWORD`, `TW_API_CACHE`, `MYAPP_UPLOAD_STORE_PASSWORD`, and `MYAPP_UPLOAD_KEY_PASSWORD`. When `TW_API_CACHE` is unset, the proxy and the comparison both use the `api-cache` directory at the repository root. A comparison stops if a proxy is already listening and recording into a different directory. A run stops if the seed, the password, or, on Android, either keystore password is missing. The keystore passwords are written only for the Gradle install and cleared again when that step ends. Default `XCTRACE_TEMPLATE` is Time Profiler and can be set to any Xcode instruments template.

`android/app/temple-wallet.keystore` is gitignored. CI builds it by decrypting `android/app/temple-wallet.keystore.gpg` with `android/decrypt_script.sh` and the `KEYSTORE_KEY` secret; that file is the Play upload key, and its alias is `temple-wallet-alias`. A keystore you generate yourself with that same alias is enough for an emulator: the comparison installs the release APK with adb.

```bash
keytool -genkeypair -v -keystore android/app/temple-wallet.keystore -alias temple-wallet-alias -keyalg RSA -keysize 2048 -validity 10000
```

Use that password for both `MYAPP_UPLOAD_STORE_PASSWORD` and `MYAPP_UPLOAD_KEY_PASSWORD`.

An iOS comparison uses the one booted simulator, or `HERMES_DEVICE` when that is set, and passes that id to Maestro with `--platform ios`. The install and every flow, including the Settings hold, use that simulator. A cached iOS install reboots that simulator, then waits 20 seconds before Maestro starts.

`--profile tezos` (the default) watches `tz2RDjqC2bpUPvy43C7DNFNUuV6Ma5R9fcab`. `--profile etherlink` watches `0xb4a28bec10175315bafce05c5d474cee14e18971`. `--account <address>` imports that watch-only account instead. As of December 2026, `tz1QbXcDvKDY2UHi8j2RsnvYNZVCkH5e1m2K` had 2800+ NFTs, `tz1ZfrBRYW5ELJxdi5aPxbouzDJpkug2arNw` had 1000+ NFTs, and `tz1VsPdjLTp58SSbKSMBnoNZLuSVNVP6yars` had 1500+ NFTs, so those accounts are the ones that show collectibles performance problems. `--unlocks` defaults to 5. The first sample of a repeated probe is left out of the median once there are at least three. `--no-warmup` skips the fill. `--out` chooses the folder; the default is `perf/out/cmp-<time>/`.

`--flow unlock|tokens|nfts|network|send|activity|assets|collectible|buy|jank` measures that probe after the setup it needs. `--iterations N` repeats the selected probe; it requires `--flow`. A network iteration is one tokens pass and one collectibles pass, because those requests are what the cache counters measure. Unlock still repeats `--unlocks` times when no flow is selected. The other probes then run once. Setup also creates eight extra accounts from My Accounts and selects the watch-only account again, so later probes still measure that account. Send selects Account 1, fills a transfer, opens the confirmation sheet, and leaves it unconfirmed, then selects the watch-only account again. Activity scrolls until the bottom loader appears three times. Tokens, collectibles, and the Manage assets Collectibles tab scroll to the end of the list and back. Collectibles and the Manage assets Collectibles tab scroll down and back up as two Maestro processes, because the iOS driver dies after about ten minutes. A scroll that does not finish continues in a new process, up to four times, without leaving the list. The same collectibles scroll is what `--account` repeats for one of the large accounts above. The NFT modal opens one visible cell; the same index is used for every version. Buy types a crypto quote and a card quote from Account 1, opens the deposit step and the provider page, cancels both, and selects the watch-only account again.

```bash
yarn perf --platform ios --profile etherlink --flow tokens --iterations 5 base=origin/TW-2411-only-add-tests-selectors mine=.
yarn perf --platform ios --account tz1QbXcDvKDY2UHi8j2RsnvYNZVCkH5e1m2K --flow nfts base=origin/TW-2411-only-add-tests-selectors mine=.
```

A driver that never opens its port, or dies during a command, restarts that version before the wallet import finishes, up to twice. After the import, the same failure, including a cancelled Android view hierarchy, stops the app, unlocks it, and runs the failed flow once more. On Android the driver stays installed between flows, because reinstalling it streams an APK through adb and that write can stall with no timeout. A session that never logs its first command for 90 seconds is stopped, adb is restarted, and the flow is retried the same way. The watch reads the log of that session, so an import that is already tapping through the screens keeps running. A driver that dies as soon as the flow starts is retried the same way. On iOS the next flow first stops a leftover XCUITest runner, because that runner keeps the driver port. If the debug log passes 8MB, the run is stopped: that growth is Maestro retrying a driver that has already exited.

Each version is installed from a git worktree under that folder. A failed release build stops the comparison before its scenarios, and before the next version. A configure failure that names a missing native project directory removes `android/build` and runs that install once more, so autolinking is generated from the dependencies that are installed now. `mine=.` is the current checkout and is left as it is, and it is built on every run. A worktree does not contain ignored files, so the keystore, `.env`, `local.properties`, Sentry properties, and `.xcode.env.local` are copied from the current checkout. A release build of a git commit is saved in `perf/out/builds/<platform>/<commit>-<env>/`. The next comparison of that commit installs the saved APK or simulator app. The directory name includes a hash of `.env`, which the release build embeds. Release builds cannot export their data, so setup runs again for each version: import a wallet, hold Settings for 4.5 seconds, then import the watch-only address. Maestro's own long press stops at 3 seconds, so that hold is one stationary swipe at the button, which can last 4.5 seconds. The rest of the screen stays in the normal Maestro flow. The shared `TW_API_CACHE` directory is what makes the server answers match. After setup, and before the timed probes, the script runs `python3 api-cache.py --fill` while the app is idle.

Each flow writes its Maestro screenshots, log, and screen recording under `artifacts/<version>/` in the comparison folder. A host recording fills `video.mp4` on iOS, and `video.webm` on Android, when that run is not already being recorded. Android recorders close the file after three minutes, so the script records pieces of about two and a half minutes and joins them with ffmpeg into that one file. Each piece is already finished, and the emulator still writes its frames on this machine. A physical device uses `screenrecord`. On Android, each of those flows also writes an `.perfetto-trace` in the same folder. If Perfetto does not start, it is tried three times. The flow is skipped when all three fail. The session runs until the flow ends, so a long import keeps a large file. On iOS, each flow is recorded with xctrace using the Time Profiler template, the same way as `xctrace-test.sh`. That `.trace` opens in Instruments. Animation Hitches is only for a physical device (`XCTRACE_TEMPLATE='Animation Hitches'`); on a simulator that template exits at once and leaves a shell Instruments rejects as missing run data. Allocations is recorded once for the whole version, as `artifacts/<version>/ios-allocations-<time>.trace`, with freed allocations discarded while recording. A relaunch of Temple Wallet appends another run to that file. Adding a template name to `SESSION_TRACE_TEMPLATES` in `perf/compare-maestro.mjs` records it the same way. Activity Monitor has no service on a simulator, and attaching it there records nothing and leaves taps unanswered, so that template is sampled with `footprint` instead. The chart is `artifacts/<version>/ios-activity-monitor-<time>.html`. The measured time stays the Maestro run. Crash reports from that version's run are copied into `artifacts/<version>/crashes/`.

Each flow also records a Hermes sample profile. The symbolicated trace is `artifacts/<version>/<flow>/hermes/profile.json`, next to the raw `profile.cpuprofile` and the build's `bundle.map`. The source map on its own has no samples. In the profile, a re-render is time spent in that component while Maestro was waiting. A cached build made before this keeps its samples as bytecode offsets until that commit is built again.

Open one flow's base and mine profiles in two tabs of the default browser:

```bash
yarn perf:hermes cmp-2026-11-25-10-59-46 nfts-1-scroll-down
```

The first tab is base and the second is mine. The pages are the local Perfetto UI v59.1, because ui.perfetto.dev is not allowed to read a file served on this machine. The first run downloads that UI into `perf/out/perfetto-ui/`. Leave the command running while the tabs are open.

The report is `report.md` in the comparison folder. The headline follows freeze counts. A freeze on Android is the next frame starting at least 100 ms, and less than 2 s, after the previous one. A freeze on iOS is a hitch or a hang of at least 100 ms in Temple Wallet, and the report keeps the larger of those two counts. Counts are "same" within 3 or 10%. Fewer freezes is better. Maestro timings stay in the table, because its animation waits move them, and they do not change the headline. When a folder has no freeze counts, the headline falls back to those timings. Timings are "same" when the medians differ by less than 10% or the ranges overlap. Trust fails when a version got more than 100 throttled answers or never reached the token list. Print it again with `node perf/results.mjs <folder>`.

## Reading a Perfetto trace

Open an `.perfetto-trace` from `artifacts/<version>/<flow>/` at [ui.perfetto.dev](https://ui.perfetto.dev) with **Open trace file**. The file stays in the browser. `yarn perf:hermes` does not open this file. That command opens the Hermes profile, which is JavaScript samples.

In the search box, type `com.templewallet` and pin these tracks:

| Track | What it shows |
| --- | --- |
| `mqt_v_js` | JavaScript running. A colored stretch is time on a CPU. A gap is the thread waiting. |
| `om.templewallet` | The main thread. The kernel name is cut off at 15 characters. |
| `RenderThread` | Drawing the frame. |

Click a slice. The details panel shows its duration. On the main thread, slices named `Choreographer#doFrame` are frames. At 60 Hz, longer than about 16 ms is late. A wide empty gap between those slices, while the list is moving, is a freeze. `previousFramePending` on `surfaceflinger` marks a frame the display did not finish in time.

For the totals, open the **Query (SQL)** tab in that same UI and run:

```sql
SELECT t.name, SUM(s.dur) / 1e9 AS cpu_s
FROM sched_slice s
JOIN thread t ON s.utid = t.utid
JOIN process p ON t.upid = p.upid
WHERE p.name = 'com.templewallet'
GROUP BY t.name
ORDER BY cpu_s DESC
```

`cpu_s` is seconds that thread was scheduled. The main thread, `mqt_v_js`, and `RenderThread` are the ones that match the tracks above.

```sql
SELECT
  COUNT(*) AS frames,
  MAX(s.dur) / 1e6 AS max_ms,
  SUM(CASE WHEN s.dur > 16666666 THEN 1 ELSE 0 END) AS over_16ms,
  SUM(CASE WHEN s.dur > 100000000 THEN 1 ELSE 0 END) AS over_100ms
FROM slice s
JOIN thread_track tt ON s.track_id = tt.id
JOIN thread t ON tt.utid = t.utid
JOIN process p ON t.upid = p.upid
WHERE p.name = 'com.templewallet'
  AND s.name LIKE 'Choreographer#doFrame%'
  AND s.dur > 0
```

`over_16ms` counts late frames. `over_100ms` counts the long callbacks. The report's freeze count is the gaps between those frames. This emulator often records no `cpu_frequency` track, so an empty frequency row means the counter was not traced.

To see each long frame or long callback separately, use the following request:

```sql
SELECT
  s.id, (ts - slice_helpers.start_ts) / 1e9 as ts_offset, s.dur / 1000000.0 as dur_ms
FROM slice s
JOIN thread_track tt ON s.track_id = tt.id
JOIN thread t ON tt.utid = t.utid
JOIN process p ON t.upid = p.upid
CROSS JOIN (SELECT start_ts FROM trace_bounds) as slice_helpers
WHERE p.name = 'com.templewallet'
  AND s.name LIKE 'Choreographer#doFrame%'
  AND s.dur > 16666666
```

`ts_offset` is time in seconds since the first slice.

To see freezes mentioned in the report from console, use the following request:

```sql
WITH slice_helpers AS (
  SELECT start_ts FROM trace_bounds
),
frames AS (
  SELECT s.id as id, s.ts as ts, s.dur as dur
  FROM slice s
  JOIN thread_track tt ON s.track_id = tt.id
  JOIN thread t ON tt.utid = t.utid
  JOIN process p ON t.upid = p.upid
  CROSS JOIN (SELECT ts AS start_ts FROM slice ORDER BY ts ASC LIMIT 1) as slice_helpers
  WHERE p.name = 'com.templewallet' AND s.name LIKE 'Choreographer#doFrame%' AND s.dur > 0
),
ordered AS (
  SELECT id, ts, dur, LEAD(ts) OVER (ORDER BY ts) - ts AS gap
  FROM frames
)
SELECT o.id as id, (o.ts - h.start_ts) / 1e9 as ts_offset, o.dur / 1e6 as dur_ms, o.gap / 1e6 as gap_ms
FROM ordered o
CROSS JOIN slice_helpers h
WHERE o.gap >= 1e8 AND o.gap < 2e9;
```

TODO: Fix interpreting application restart as a freeze.

### Matching a Perfetto trace with a Hermes profile

The screen recording may not line up with the Perfetto trace, so you will have to look for FPS decrease or long re-renders yourself. The Hermes profile usually starts earlier and ends later: sampling starts on the `hermes-start` link, before Perfetto attaches, and stops on the `hermes-stop` link, after Perfetto is pulled.

Open each file in the Perfetto UI and run this query on each one. The UI stores both clocks in nanoseconds. The numbers in `profile.json` are microseconds, so dividing those raw numbers by `1e9` does not match the trace.

```sql
SELECT start_ts / 1e9 AS start_s, end_ts / 1e9 AS end_s FROM trace_bounds;
```

`shift_s` is the Perfetto `start_s` minus the Hermes `start_s`. A time `P` seconds from the left edge of the Perfetto timeline is at `P + shift_s` seconds in the Hermes timeline.

Hermes samples only `mqt_v_js`, about every 11 ms, and only while that thread is inside JavaScript. A sample whose stack is only `[root]` means the thread was not running JavaScript. A freeze is a gap between `Choreographer#doFrame` slices on `om.templewallet`. That gap often contains no JavaScript stack: the main thread missed frames while `mqt_v_js` was idle. The last stack whose name is not `[root]` before the gap is the last JavaScript work before the stall. The frames, input, and the gap itself stay on the main thread in the Perfetto trace.

## Profiling for iOS

On iOS, open the flow's `.trace` in Instruments. Time Profiler shows CPU samples. Freeze counts need the Animation Hitches template on a physical device; a hitch or hang of at least 100 ms is what the report counts. On a simulator those freeze rows stay empty.

`yarn android:hermes` and `yarn ios:hermes` still record one profile of the import flow on their own.

Flashlight stays `yarn android:flashlight`. It cannot run beside Perfetto.
