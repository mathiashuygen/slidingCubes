"""Serve the Reveal deck and its phone remote on loopback."""

import argparse
from collections import deque
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import secrets
from threading import Lock
from urllib.parse import parse_qs, unquote, urlsplit

ROOT = Path(__file__).resolve().parent
COMMANDS_URL = "/api/remote/commands"


class Commands:
    def __init__(self):
        self.token = secrets.token_urlsafe(24)
        self.session = secrets.token_hex(16)
        self.sequence = 0
        self.queue = deque(maxlen=128)
        self.lock = Lock()

    def add(self, action):
        with self.lock:
            self.sequence += 1
            self.queue.append({"id": self.sequence, "action": action})

    def read(self, session, after):
        with self.lock:
            commands = []
            if session == self.session:
                commands = [command for command in self.queue if command["id"] > after]
            return {"session": self.session, "cursor": self.sequence, "commands": commands}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, commands, **kwargs):
        self.commands = commands
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def send_head(self):
        path = unquote(urlsplit(self.path).path)
        if path == "/remote":
            self.path = "/remote.html"
        elif path == "/":
            self.path = "/index.html"
        elif path != "/index.html":
            asset = path.startswith(("/node_modules/reveal.js/", "/node_modules/katex/"))
            if not asset or ".." in path.split("/") or not Path(self.translate_path(self.path)).is_file():
                self.send_error(404)
                return None
        return super().send_head()

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path != COMMANDS_URL:
            super().do_GET()
            return

        query = parse_qs(url.query)
        session = query.get("session", [""])[0]
        try:
            after = int(query.get("after", ["0"])[0])
        except ValueError:
            self.send_error(400)
            return
        body = json.dumps(self.commands.read(session, after)).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        path = urlsplit(self.path).path
        if path not in ("/api/remote/next", "/api/remote/prev"):
            self.send_error(404)
            return
        authorization = self.headers.get("Authorization", "").encode()
        if not secrets.compare_digest(authorization, f"Bearer {self.commands.token}".encode()):
            self.send_error(401)
            return
        self.commands.add(path.rsplit("/", 1)[-1])
        self.send_response(204)
        self.send_header("Cache-Control", "no-store")
        self.end_headers()

    def log_request(self, code="-", size="-"):
        if code != 200 or urlsplit(self.path).path != COMMANDS_URL:
            super().log_request(code, size)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    commands = Commands()
    handler = partial(Handler, commands=commands)
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
        print(f"Laptop deck: http://127.0.0.1:{server.server_port}/?remote=1", flush=True)
        print(f"Phone path: /remote#{commands.token}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
