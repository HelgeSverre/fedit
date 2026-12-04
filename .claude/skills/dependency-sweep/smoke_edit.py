"""Drive a fedit binary through a PTY: open a file, type, save, quit.

Usage: python3 -I smoke_edit.py <path-to-fedit>
Runs with a throwaway HOME so the user's ~/.config/fedit is untouched.
Exit 0 when the saved file contains the typed text and fedit exits.
"""

import os
import pty
import select
import sys
import tempfile
import time

binary = os.path.abspath(sys.argv[1])
home = tempfile.mkdtemp(prefix="fedit-smoke-home-")
work = tempfile.mkdtemp(prefix="fedit-smoke-work-")
target = os.path.join(work, "note.txt")
with open(target, "w") as f:
    f.write("first line\n")

env = dict(os.environ, HOME=home, TERM="xterm-256color", COLUMNS="100", LINES="30")
pid, fd = pty.fork()
if pid == 0:
    os.chdir(work)
    os.execve(binary, [binary, target], env)

def pump(seconds):
    end = time.time() + seconds
    out = b""
    while time.time() < end:
        r, _, _ = select.select([fd], [], [], 0.05)
        if r:
            try:
                out += os.read(fd, 65536)
            except OSError:
                break
    return out

pump(1.5)                      # first paint
os.write(fd, b"smoke ok ")     # type at the cursor
pump(0.5)
os.write(fd, b"\x13")          # Ctrl+S
pump(0.8)
os.write(fd, b"\x11")          # Ctrl+Q
pump(1.0)

exited, status = os.waitpid(pid, os.WNOHANG)
if not exited:
    os.kill(pid, 9)
    os.waitpid(pid, 0)
content = open(target).read()
print(f"exited={bool(exited)} status={status} content={content!r}")
sys.exit(0 if exited and "smoke ok" in content else 1)
