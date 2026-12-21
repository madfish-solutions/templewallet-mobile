"""Record and replay the wallet API through mitmproxy, the way the extension does.

The first run stores each answer. Later runs receive that file instead of
calling the server. A 429 is not stored: replaying it would make every run look
throttled. The warm-up pass remembers those requests and fetches them again
after the app has stopped, one at a time, so the measured run replays a
complete set.

    TW_API_CACHE_FILL=1 python3 api-cache.py --serve
    # run the import once, leave the app idle, then:
    python3 api-cache.py --fill
    # measured runs, fill off. --serve starts mitmdump again if it exits:
    python3 api-cache.py --serve
    # TW_API_CACHE is read from .env.perf when it is not already set.
    # Unset, both this proxy and yarn perf use the api-cache directory
    # next to this file.

Only GET and POST to the wallet APIs are stored. Every other connection,
including the Mac's own traffic while the iOS simulator uses this proxy, is
tunneled without decryption. dexes-api-mainnet.stage.madfish.xyz has no DNS
record, so its block socket is answered on this machine instead of CONNECT
returning 502.

Running counters are written to stats.json in the cache directory: hits,
recorded, throttled, and httpErrors.
"""

import base64
import hashlib
import json
import os
import re
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path


def _load_perf_env():
    path = Path(__file__).resolve().parent / ".env.perf"
    if not path.is_file():
        return
    for raw in path.read_text().splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        if not key or os.environ.get(key):
            continue
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        os.environ[key] = value


_load_perf_env()


def cache_dir() -> Path:
    """The directory yarn perf reads. A relative TW_API_CACHE is next to this file, not the shell cwd."""
    raw = os.environ.get("TW_API_CACHE") or "api-cache"
    path = Path(raw)
    if not path.is_absolute():
        path = Path(__file__).resolve().parent / path
    return path.resolve()


def _write_proxy_marker(directory: Path):
    path = Path(__file__).resolve().parent / "perf" / "out" / "api-cache-proxy.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".json.tmp")
    temporary.write_text(json.dumps({"dir": str(directory)}))
    temporary.replace(path)


from email.message import EmailMessage
from urllib.parse import urlparse

CACHEABLE_HOST = ("madfish", "templewallet", "tzkt", "objkt")
# The system proxy also carries this Mac's browser. These sites are not APIs.
WEBSITE_HOSTS = {"tzkt.io", "www.tzkt.io", "objkt.com", "www.objkt.com", "templewallet.com", "www.templewallet.com"}
# This name is NXDOMAIN. The app reconnects every few seconds, and an eager
# CONNECT looks it up and answers 502. It is decrypted and sent to the local socket.
DEAD_BLOCK_HOST = "dexes-api-mainnet.stage.madfish.xyz"
# Decrypt only the API hosts. Everything else, including chromewebstore.google.com,
# keeps its real certificate. mitmproxy matches "host:port", so the port is optional.
ALLOW_HOSTS = [
    r"^dexes-api-mainnet\.stage\.madfish\.xyz(?::\d+)?$",
    r"^(?!((www\.)?(tzkt\.io|objkt\.com|templewallet\.com))(?::\d+)?$).*(tzkt\.io|objkt\.(com|media)|templewallet\.com|madfish\.solutions)(?::\d+)?$",
]
_WS_GUID = b"258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
# content-encoding and content-length describe the compressed body, which is not
# what we store. nel and report-to point at a.nel.cloudflare.com; they are not
# part of the API answer. alt-svc would send the next call around the proxy.
DROP_HEADERS = ("content-encoding", "content-length", "nel", "report-to", "alt-svc")
FILL_HEADERS = ("accept", "content-type", "origin", "referer", "user-agent")
FILL_DRAIN_MS = 3 * 60 * 1000
PENDING_NAME = "pending.json"


def _decrypt_host(host: str) -> bool:
    name = host.lower().rstrip(".").split("%")[0]
    if name == DEAD_BLOCK_HOST:
        return True
    candidate = name if ":" in name else f"{name}:443"
    return any(re.search(pattern, candidate, re.IGNORECASE) for pattern in ALLOW_HOSTS)


def serve():
    """Run mitmdump and start it again when it exits. Ctrl-C stops both."""
    mitmdump = shutil.which("mitmdump")
    if not mitmdump:
        print("mitmdump was not found on PATH.", file=sys.stderr)
        return 1
    extra = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    command = [mitmdump, "-s", str(Path(__file__).resolve()), *extra]
    stopping = False

    def stop(_signum, _frame):
        nonlocal stopping
        stopping = True

    signal.signal(signal.SIGINT, stop)
    signal.signal(signal.SIGTERM, stop)
    fast_failures = 0
    while not stopping:
        print("Starting mitmdump.", flush=True)
        started = time.monotonic()
        process = subprocess.Popen(command)
        code = 0
        while True:
            try:
                code = process.wait(timeout=0.5)
                break
            except subprocess.TimeoutExpired:
                if stopping:
                    process.send_signal(signal.SIGINT)
                    try:
                        process.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        process.kill()
                        process.wait(timeout=5)
                    return 0
        if stopping:
            return code
        if time.monotonic() - started < 2:
            fast_failures += 1
            if fast_failures >= 5:
                print("mitmdump failed at startup. Stopped restarting it.", file=sys.stderr)
                return code
        else:
            fast_failures = 0
        print(f"mitmdump exited ({code}). Starting it again.", flush=True)
        time.sleep(0.5)
    return 0


def _read_exact(conn, size):
    buf = b""
    while len(buf) < size:
        chunk = conn.recv(size - len(buf))
        if not chunk:
            return None
        buf += chunk
    return buf


def _serve_block_socket(conn):
    """Accept one websocket and keep it open. The app treats a close as a reason to dial again."""
    try:
        data = b""
        while b"\r\n\r\n" not in data:
            chunk = conn.recv(4096)
            if not chunk or len(data) > 65536:
                return
            data += chunk
        key = b""
        for line in data.split(b"\r\n"):
            if line.lower().startswith(b"sec-websocket-key:"):
                key = line.split(b":", 1)[1].strip()
        accept = base64.b64encode(hashlib.sha1(key + _WS_GUID).digest())
        conn.sendall(
            b"HTTP/1.1 101 Switching Protocols\r\n"
            b"Upgrade: websocket\r\n"
            b"Connection: Upgrade\r\n"
            b"Sec-WebSocket-Accept: " + accept + b"\r\n\r\n"
        )
        while True:
            header = _read_exact(conn, 2)
            if header is None:
                return
            opcode = header[0] & 0x0F
            length = header[1] & 0x7F
            if length == 126:
                extended = _read_exact(conn, 2)
                if extended is None:
                    return
                length = int.from_bytes(extended, "big")
            elif length == 127:
                extended = _read_exact(conn, 8)
                if extended is None:
                    return
                length = int.from_bytes(extended, "big")
            mask = b""
            if header[1] & 0x80:
                mask = _read_exact(conn, 4)
                if mask is None:
                    return
            payload = _read_exact(conn, length) if length else b""
            if payload is None:
                return
            if mask:
                payload = bytes(byte ^ mask[index % 4] for index, byte in enumerate(payload))
            if opcode == 0x8:
                conn.sendall(b"\x88\x00")
                return
            if opcode == 0x9 and length <= 125:
                conn.sendall(bytes([0x8A, len(payload)]) + payload)
    except OSError:
        return
    finally:
        conn.close()


class _BlockSocket(threading.Thread):
    def __init__(self):
        super().__init__(daemon=True)
        self.port = None
        self._ready = threading.Event()

    def run(self):
        server = socket.socket()
        server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        server.bind(("127.0.0.1", 0))
        self.port = server.getsockname()[1]
        self._ready.set()
        server.listen()
        while True:
            conn, _ = server.accept()
            threading.Thread(target=_serve_block_socket, args=(conn,), daemon=True).start()

    def wait_port(self):
        self._ready.wait(2)
        return self.port


def _pending_path(directory: Path) -> Path:
    return directory / PENDING_NAME


def _read_pending(directory: Path):
    path = _pending_path(directory)
    if not path.exists():
        return []
    return json.loads(path.read_text())


def _write_pending(directory: Path, pending):
    path = _pending_path(directory)
    temporary = path.with_suffix(".json.tmp")
    temporary.write_text(json.dumps(pending))
    temporary.replace(path)


def _retry_after_ms(value):
    if not value:
        return None
    value = value.strip()
    if value.isdigit():
        ms = int(value) * 1000
    else:
        parsed = email_date_ms(value)
        ms = parsed - int(time.time() * 1000) if parsed is not None else None
    return ms if ms and ms > 0 else None


def email_date_ms(value):
    from email.utils import parsedate_to_datetime

    try:
        return int(parsedate_to_datetime(value).timestamp() * 1000)
    except (TypeError, ValueError, OverflowError):
        return None


def _human_duration(ms):
    if ms >= 86_400_000:
        return f"{round(ms / 86_400_000)} days"
    if ms >= 3_600_000:
        return f"{round(ms / 3_600_000)} hours"
    return f"{max(1, round(ms / 60_000))} min"


def _direct_opener():
    # The Mac proxy is this mitmproxy. The refill must reach the server itself.
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def http_error_302(self, req, fp, code, msg, headers):
            return fp

        http_error_301 = http_error_303 = http_error_307 = http_error_308 = http_error_302

    class KeepStatus(urllib.request.HTTPErrorProcessor):
        def http_response(self, request, response):
            return response

        https_response = http_response

    return urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect, KeepStatus)


def _header_value(headers, name):
    if isinstance(headers, EmailMessage):
        return headers.get(name)
    return headers.get(name) or headers.get(name.lower())


def fill_pending(directory: Path, max_ms: int = FILL_DRAIN_MS):
    """Fetch throttled answers again and record them. The app must be idle."""
    pending = _read_pending(directory)
    deadline = time.time() + max_ms / 1000
    opener = _direct_opener()
    interval = 0.25
    pause_until = 0.0
    refused_in_a_row = 0
    filled = failed = 0
    reason = None

    while pending and time.time() < deadline:
        time.sleep(min(max(interval, pause_until - time.time()), max(0, deadline - time.time())))
        item = pending.pop(0)
        target = directory / item["file"]
        if target.exists():
            continue
        request = urllib.request.Request(
            item["url"],
            data=base64.b64decode(item["bodyBase64"]) if item.get("bodyBase64") else None,
            headers=item.get("headers") or {},
            method=item["method"],
        )
        try:
            response = opener.open(request, timeout=20)
            status = response.status
            response_headers = response.headers
            body = response.read()
        except (urllib.error.URLError, TimeoutError, OSError):
            failed += 1
            continue

        if status == 429 or status >= 500:
            retry_after = _retry_after_ms(_header_value(response_headers, "Retry-After"))
            if retry_after is not None and retry_after > max_ms:
                reason = f"the server asks to come back in {_human_duration(retry_after)}"
            else:
                refused_in_a_row += 1
                if refused_in_a_row >= 8:
                    reason = "the server refused 8 attempts in a row"
            if reason:
                pending.insert(0, item)
                break
            pause_until = time.time() + min((retry_after or interval * 4 * 1000) / 1000, 60)
            interval = min(interval * 2, 5)
            item["attempts"] = item.get("attempts", 0) + 1
            if item["attempts"] < 4:
                pending.append(item)
            else:
                failed += 1
            continue

        refused_in_a_row = 0
        interval = max(0.25, interval / 2)
        stored_headers = {}
        for name in response_headers.keys():
            if name.lower() not in DROP_HEADERS:
                stored_headers[name] = response_headers.get(name)
        target.write_text(
            json.dumps({"status": status, "headers": stored_headers, "bodyBase64": base64.b64encode(body).decode("ascii")})
        )
        filled += 1

    left = len(pending)
    if pending:
        _write_pending(directory, pending)
    elif _pending_path(directory).exists():
        _pending_path(directory).unlink()
    print(
        f"API cache warm-up fill: {filled} throttled answers fetched again and recorded, "
        f"{failed} given up, {left} left{f' ({reason})' if reason else ''}"
    )
    return 0


def main():
    if "--serve" in sys.argv:
        return serve()
    if "--fill" not in sys.argv:
        print("Warm-up: TW_API_CACHE_FILL=1 python3 api-cache.py --serve", file=sys.stderr)
        print("Then, with the app idle: python3 api-cache.py --fill", file=sys.stderr)
        print("Measured runs: python3 api-cache.py --serve", file=sys.stderr)
        return 2
    fill_pending(cache_dir())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

from mitmproxy import ctx
from mitmproxy import http
from mitmproxy.proxy.layers.tcp import TCPLayer


class ApiCache:
    def __init__(self):
        self.directory = None
        self.fill = False
        self.hits = 0
        self.recorded = 0
        self.throttled = 0
        self.http_errors = 0
        self.unrecorded = {}
        self.block_socket = None

    def load(self, loader):
        loader.add_option("api_cache_dir", str, str(cache_dir()), "Where recorded answers are stored.")
        # Eager CONNECT resolves the name before an addon can replace it. Lazy waits
        # until the client handshake, where the missing host is pointed at this socket.
        self.block_socket = _BlockSocket()
        self.block_socket.start()
        self.block_socket.wait_port()

    def running(self):
        self.directory = Path(ctx.options.api_cache_dir).resolve()
        self.directory.mkdir(parents=True, exist_ok=True)
        _write_proxy_marker(self.directory)
        self.fill = os.environ.get("TW_API_CACHE_FILL") == "1"
        if list(ctx.options.allow_hosts) != ALLOW_HOSTS:
            ctx.options.allow_hosts = ALLOW_HOSTS
        if ctx.options.connection_strategy != "lazy":
            ctx.options.connection_strategy = "lazy"
        ctx.log.info(f"API cache directory: {self.directory.resolve()}")
        ctx.log.info("Decrypting only wallet API hosts. Other sites keep their own certificates.")
        ctx.log.info(f"Block websocket {DEAD_BLOCK_HOST} is answered locally; that name does not resolve.")
        if self.fill:
            ctx.log.info("Warm-up fill is on. Throttled answers are fetched again by: python3 api-cache.py --fill")
        self._write_stats()

    def next_layer(self, nextlayer):
        # The iOS simulator uses the Mac proxy, so this process also sees Cursor,
        # Chrome, and other local apps. Decrypting their websockets crashes mitmdump.
        server = nextlayer.context.server.address
        if not server or server[0] in {"127.0.0.1", "::1", "localhost"} or _decrypt_host(server[0]):
            return
        if any(type(layer).__name__ in {"ClientTLSLayer", "ServerTLSLayer"} for layer in nextlayer.context.layers):
            return
        if not isinstance(nextlayer.layer, TCPLayer):
            nextlayer.layer = TCPLayer(nextlayer.context, ignore=True)

    def tls_established_client(self, data):
        # The leaf certificate is already built from the name the app dialed.
        # Rewriting earlier would also put 127.0.0.1 on that certificate.
        if data.context.client.sni != DEAD_BLOCK_HOST or self.block_socket is None or not self.block_socket.port:
            return
        data.context.server.address = ("127.0.0.1", self.block_socket.port)
        data.context.server.tls = False

    def request(self, flow: http.HTTPFlow):
        cache_file = self._cache_file(flow)
        if cache_file is None:
            return
        if not cache_file.exists():
            flow.metadata["api_cache_file"] = str(cache_file)
            return

        hit = json.loads(cache_file.read_text())
        self.hits += 1
        self._write_stats()
        flow.metadata["api_cache"] = "hit"
        flow.response = http.Response.make(hit["status"], base64.b64decode(hit["bodyBase64"]), self._replay_headers(hit["headers"]))

    def response(self, flow: http.HTTPFlow):
        cache_file = flow.metadata.get("api_cache_file")
        if not cache_file or flow.response is None:
            return

        status = flow.response.status_code
        if status == 101:
            return
        if status == 429 or status >= 500:
            if status == 429:
                self.throttled += 1
                if self.fill:
                    self._remember_throttled(flow, Path(cache_file).name)
            else:
                self.http_errors += 1
            self._write_stats()
            self._note_unrecorded(flow, status)
            return

        # Read the decoded body first. Removing content-encoding from the live
        # response leaves the compressed bytes in place, and the browser then
        # renders them as the page.
        body = flow.response.get_content(strict=False) or b""
        payload = {
            "status": status,
            "headers": self._replay_headers(flow.response.headers),
            "bodyBase64": base64.b64encode(body).decode("ascii"),
        }
        Path(cache_file).write_text(json.dumps(payload))
        self.recorded += 1
        self._write_stats()

    def done(self):
        ctx.log.info(
            f"API cache hits={self.hits} recorded={self.recorded} throttled={self.throttled} httpErrors={self.http_errors}"
        )
        top = sorted(self.unrecorded.items(), key=lambda item: item[1], reverse=True)[:5]
        if top:
            ctx.log.info(
                "API cache not recorded: " + ", ".join(f"{key} ×{count}" for key, count in top)
            )

    def _write_stats(self):
        if self.directory is None:
            return
        payload = {
            "hits": self.hits,
            "recorded": self.recorded,
            "throttled": self.throttled,
            "httpErrors": self.http_errors,
        }
        path = self.directory / "stats.json"
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(payload))
        tmp.replace(path)

    def _remember_throttled(self, flow: http.HTTPFlow, file_name: str):
        pending = _read_pending(self.directory)
        if any(item["file"] == file_name for item in pending):
            return
        headers = {}
        for name, value in flow.request.headers.items():
            if name.lower() in FILL_HEADERS:
                headers[name] = value
        body = flow.request.content or b""
        pending.append(
            {
                "file": file_name,
                "method": flow.request.method,
                "url": flow.request.url,
                "headers": headers,
                "bodyBase64": base64.b64encode(body).decode("ascii"),
                "attempts": 0,
            }
        )
        _write_pending(self.directory, pending)

    def _note_unrecorded(self, flow: http.HTTPFlow, status: int):
        parsed = urlparse(flow.request.url)
        segments = parsed.path.split("/")[:4]
        long_at = next((index for index, segment in enumerate(segments) if len(segment) > 20), -1)
        if long_at != -1:
            segments = [*segments[:long_at], "*"]
        key = f"{status} {parsed.hostname}{'/'.join(segments)}"
        self.unrecorded[key] = self.unrecorded.get(key, 0) + 1

    def _cache_file(self, flow: http.HTTPFlow):
        request = flow.request
        host = request.host.lower().split(":")[0]
        if host in WEBSITE_HOSTS or host == DEAD_BLOCK_HOST or not any(part in host for part in CACHEABLE_HOST):
            return None
        if request.method not in ("GET", "POST"):
            return None
        # A websocket upgrade has to reach the real server. Replaying the 101
        # leaves no server connection, and the next close crashes mitmdump.
        if "websocket" in request.headers.get("upgrade", "").lower() or "sec-websocket-key" in request.headers:
            return None
        path = urlparse(request.url).path
        if path == "/ws" or path.startswith("/ws/"):
            return None
        if self.directory is None:
            return None

        body = request.content or b""
        key = hashlib.sha1(f"{request.method} {request.url}\n".encode() + body).hexdigest()[:24]
        return self.directory / f"{key}.json"

    @staticmethod
    def _replay_headers(headers):
        replayed = {}
        for name, value in headers.items():
            if name.lower() not in DROP_HEADERS:
                replayed[name] = value
        return replayed


addons = [ApiCache()]
