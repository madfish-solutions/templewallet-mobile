# Testing a stale Tezos node

This guide is for checking that the wallet stops using a Tezos node whose latest block is too old, and switches to another node.

You do this with a real phone. The computer sits between the phone and the internet and makes one node's block look older than it is. The phone does not need Metro, and you do not change the wallet's RPC list.

WalletConnect and every other connection are passed through unchanged. Only block responses from these four nodes can be delayed:

| Name in the commands | Address |
| --- | --- |
| temple | `https://prod.tcinfra.net/rpc/mainnet` |
| smartpy | `https://mainnet.smartpy.io` |
| tzkt | `https://rpc.tzkt.io/mainnet` |
| tzbeta | `https://rpc.tzbeta.net` |

The wallet treats the node it is using as stale when that block is more than **2.5 minutes** (150 seconds) behind the phone's clock. It then asks the other nodes one by one and switches to the first whose block is more than 150 seconds newer. If none is, it stays and does not ask again for 60 seconds. Use **180 seconds** in the scenarios below.

## What you need

- A computer and a phone on the **same Wi-Fi**. Guest Wi-Fi and a VPN on either device will block this.
- Python 3: `brew install python3`
- [mitmproxy](https://mitmproxy.org/) on the computer: `brew install mitmproxy`
- The wallet already installed:
  - **iPhone:** a Release build. A Debug build installed from Xcode onto a phone also works, but Release does not pause to look for Metro.
  - **Android:** the `qa` APK, not a Play Store build and not a normal debug APK. A Play or release build will not trust the certificate. A normal debug APK still needs Metro.

## Install the Android qa build

On the computer, in the project folder:

```bash
cd android && ./gradlew assembleQa
```

The APK is `android/app/build/outputs/apk/qa/app-qa.apk`. Copy it to the phone and open it, or install it with `adb install -r android/app/build/outputs/apk/qa/app-qa.apk`.

This APK follows the production runtime: the JavaScript is bundled in, startup does not wait for Metro, and the app is signed with the debug key so it can be installed by hand. It still trusts a certificate you install, which a Play or release build will not. Leave Metro stopped.

## Start the proxy

In the project folder:

```bash
scripts/rpc-lag/start
```

Leave this window open. It prints a line like:

```text
Phone:   192.168.1.20:8080
```

That address is what you type into the phone. If macOS asks whether to allow incoming connections, allow it.

The first start also creates the mitmproxy certificate. The window prints the file path, usually `~/.mitmproxy/mitmproxy-ca-cert.pem`. You install it from the phone in the next steps, not by copying that file.

## Point the phone at the computer

Do this before opening the certificate page. `http://mitm.it` only works while the phone is using the proxy.

### iPhone

1. Settings → Wi-Fi.
2. Tap the **i** next to the current network.
3. Scroll to **Configure Proxy** → **Manual**.
4. Server: the address printed by the proxy (for example `192.168.1.20`). Port: `8080`.
5. Leave authentication off. Save.

### Android

1. Settings → Network & internet → Internet (or Wi-Fi).
2. Long-press the current network, or tap the gear, then **Modify** / **Advanced**.
3. Proxy: **Manual**.
4. Hostname: the address printed by the proxy. Port: `8080`. Save.

The labels differ by phone. You want the proxy for the Wi-Fi network you are on, not a VPN profile.

## Trust the certificate

On the phone, open Safari or Chrome and go to `http://mitm.it` (not https). Tap the button for your platform and install the certificate.

### iPhone

1. Install the downloaded profile (Settings → Profile Downloaded, or Settings → General → VPN & Device Management).
2. Then Settings → General → About → **Certificate Trust Settings**.
3. Turn on full trust for **mitmproxy**.

Until that second step, iOS has the profile but still rejects the connection.

### Android

The `qa` build is required for this step. A release build ignores a certificate you install yourself.

1. From `http://mitm.it`, download the Android certificate.
2. Settings → Security → Encryption & credentials → **Install a certificate** → **CA certificate**.
3. Confirm the warning and pick the downloaded file.

Android 14 and later may ask you to install it from Settings and may call it a user credential. That is the right certificate.

## Set a lag

Open a **second** terminal on the computer. The proxy window stays running.

Show or change the delay with:

```bash
scripts/rpc-lag/set-lag --seconds 180 --rpc temple
```

`--seconds` is how far behind that node's block looks. `--rpc` can be repeated, and can be `temple`, `smartpy`, `tzkt`, `tzbeta`, `all`, or the full URL.

```bash
scripts/rpc-lag/set-lag --seconds 180 --rpc smartpy --rpc tzkt
scripts/rpc-lag/set-lag --seconds 0 --rpc all
```

`0` clears the lag. You do not restart the proxy. The next block response uses the new value.

The wallet looks at the node it is using about every **10 seconds**. After you set a lag, wait that long before deciding nothing happened. If no other node is far enough ahead, it stays for **60 seconds** before asking again. After it has left Temple, it checks Temple about every **5 minutes** and comes back once that block is within 2.5 minutes of the phone's clock.

## What you should see

1. On the wallet's main screen, **long-press the settings button** (the gear). That opens the Debug screen.
2. Scroll to the Tezos panel. It shows **Used Tezos RPC URL** and a log of blocks.
3. With Temple lagged by 180 seconds and the others at 0, that URL should leave `https://prod.tcinfra.net/rpc/mainnet` and show one of the other three.
4. The proxy window logs a line like `Lagged temple .../blocks/head/header by 180s` when it rewrites a block.

Sending, balances, and WalletConnect should keep working. Those requests are not delayed. Only the block time we show the wallet is changed.

## Scenarios

**One node is behind.** `set-lag --seconds 180 --rpc temple`. Within about 10 seconds the Debug URL should change to another node. Blocks should keep arriving.

**That node recovers.** `set-lag --seconds 0 --rpc temple`. The wallet keeps using the other node until the next Temple check, about 5 minutes after the switch. Then the Debug URL can move back to Temple.

**Only one node is healthy.** `set-lag --seconds 180 --rpc smartpy --rpc tzkt --rpc tzbeta`, and `set-lag --seconds 0 --rpc temple`. The Debug URL should stay on Temple.

A lag of 30 seconds should **not** switch nodes. That is still inside the 2.5 minute limit.

## When you are finished

1. Clear the lags: `scripts/rpc-lag/set-lag --seconds 0 --rpc all`
2. In the proxy window, press Ctrl-C.
3. On the phone, set the Wi-Fi proxy back to **Off**.

If you skip the last step, the phone loses internet as soon as the computer proxy stops.
