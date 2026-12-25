"""Loopback-only acceptance fixture, rejects non-example.invalid recipients."""
import json, os, socketserver, sys
from pathlib import Path
base=Path(sys.argv[1])
class SMTP(socketserver.StreamRequestHandler):
    def send(self,s): self.wfile.write((s+"\r\n").encode())
    def handle(self):
        recipients=[]
        self.send("220 local fixture")
        for raw in self.rfile:
            line=raw.decode(errors="replace").strip()
            upper=line.upper()
            if upper.startswith(("EHLO","HELO")): self.send("250-local fixture"); self.send("250-AUTH PLAIN"); self.send("250 OK")
            elif upper.startswith("AUTH PLAIN"): self.send("235 authentication accepted")
            elif upper.startswith("MAIL FROM"): recipients=[];self.send("250 OK")
            elif upper.startswith("RCPT TO"):
                recipient=line.split(":",1)[1].strip().strip("<>")
                if not recipient.endswith("@example.invalid"): self.send("550 fixture recipient only")
                elif recipient.startswith("retry-") and (base/"fail-consumer").exists(): self.send("451 fixture temporary failure")
                else: recipients.append(recipient);self.send("250 OK")
            elif upper=="DATA":
                self.send("354 End with dot")
                data=[]
                for body in self.rfile:
                    if body in (b".\r\n",b".\n"): break
                    data.append(body.decode(errors="replace"))
                with (base/"mail.jsonl").open("a") as out: out.write(json.dumps({"recipients":recipients,"data":"".join(data)})+"\n")
                self.send("250 accepted")
            elif upper=="QUIT": self.send("221 Bye");return
            elif upper in ("RSET","NOOP"):self.send("250 OK")
            else:self.send("250 OK")
class Server(socketserver.ThreadingTCPServer): allow_reuse_address=True
port=int(sys.argv[2])
assert 1024 <= port <= 65535
Server(("127.0.0.1",port),SMTP).serve_forever()
