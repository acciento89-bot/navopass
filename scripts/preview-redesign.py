"""Loopback-only GET/HEAD preview of the production build, no writes or HTTPS upgrade.
Run Next on 127.0.0.1:3133 with dummy/unreachable DB and no mail/payment keys.
Production Next settings are unchanged. Access preview via http://127.0.0.1:3113/.
"""
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST = "127.0.0.1"
PORT, UPSTREAM = 3113, 3133
HOP = {"connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailers", "transfer-encoding", "upgrade", "content-length"}

class Preview(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def do_GET(self):
        self.forward()

    def do_HEAD(self):
        self.forward()

    def do_POST(self):
        self.send_error(405, "Local preview is read-only")

    do_PUT = do_PATCH = do_DELETE = do_POST

    def forward(self):
        if not self.path.startswith("/") or self.path.startswith("//"):
            self.send_error(400)
            return
        conn = HTTPConnection(HOST, UPSTREAM, timeout=20)
        try:
            headers = {k:v for k,v in self.headers.items() if k.lower() not in HOP | {"host","accept-encoding","cookie"}}
            # Forward only language preference, never authentication/session data.
            for cookie in self.headers.get("Cookie", "").split(";"):
                if cookie.strip() in ("navopass_locale=de", "navopass_locale=en"):
                    headers["Cookie"] = cookie.strip()
            headers["Host"] = f"{HOST}:{PORT}"
            headers["X-Forwarded-Host"] = f"{HOST}:{PORT}"
            headers["X-Forwarded-Proto"] = "http"
            conn.request(self.command, self.path, headers=headers)
            response = conn.getresponse()
            body = response.read()
            self.send_response(response.status, response.reason)
            for key, value in response.getheaders():
                name = key.lower()
                if name in HOP | {"strict-transport-security", "server", "date", "cache-control"}:
                    continue
                if name == "content-security-policy":
                    value = "; ".join(part.strip() for part in value.split(";") if part.strip() != "upgrade-insecure-requests")
                if name == "set-cookie":
                    if not value.startswith("navopass_locale="):
                        continue
                    value = "; ".join(part.strip() for part in value.split(";") if part.strip().lower() != "secure")
                if name == "location":
                    value = value.replace(f"http://{HOST}:{UPSTREAM}", f"http://{HOST}:{PORT}")
                self.send_header(key, value)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)) if self.command == "GET" else (response.getheader("Content-Length") or "0"))
            self.end_headers()
            if self.command == "GET":
                self.wfile.write(body)
        except (OSError, TimeoutError) as error:
            self.send_error(502, str(error))
        finally:
            conn.close()

if __name__ == "__main__":
    ThreadingHTTPServer((HOST, PORT), Preview).serve_forever()
