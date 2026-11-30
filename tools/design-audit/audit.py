#!/usr/bin/env python3
"""Design-audit runner for this site.

Serves the repo over HTTP (file:// blocks CSSOM reads), injects the measurement
harness into a throwaway copy of index.html, then drives headless Chrome.

    python3 tools/design-audit/audit.py            # measurements -> report.json
    python3 tools/design-audit/audit.py --shots    # screenshots only -> shots/

Why a local server and why iframes: computed-style/CSSOM access needs a real
origin, and desktop Chrome cannot open a window narrower than ~500px, so phone
widths are measured inside a same-origin iframe sized to the device viewport.

Every measured state runs inside that iframe -- desktop ones included -- because
`--window-size` sets the OUTER window: in --dump-dom mode Chrome reserves ~87px
of it for window chrome, so 1440x900 laid out at 1440x813 while `--screenshot`
laid the same state out at the full 900. Framing every state makes the report
and the shots share one layout viewport (and one set of height-derived numbers).

So `env.vw`/`env.vh` in the report are the iframe (layout viewport) size, not the
browser window.

Env overrides: CHROME_BIN, AUDIT_PORT, AUDIT_OUT.
Throwaway pages are written to a per-run temp directory OUTSIDE the repo and
served from it under /__audit/, so a file-watching preview server never sees
the harness write (that used to trigger a reload loop for the whole run).
"""
import glob
import html as htmlmod
import http.server
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.environ.get("AUDIT_OUT", os.path.join(tempfile.gettempdir(), "design-audit-out"))
CHROME = os.environ.get("CHROME_BIN", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
PORT = int(os.environ.get("AUDIT_PORT", "8765"))
BASE = "http://127.0.0.1:%d" % PORT

# Nothing the harness writes may live inside REPO: a preview server watching the
# repo (VS Code Live Server on this machine) rebroadcasts a reload for every
# write, and the injected client then reloads the page being measured.
TMP = tempfile.mkdtemp(prefix="design-audit-")
AUDIT_PREFIX = "/__audit/"
PAGE_URL = AUDIT_PREFIX + "index.html"
FRAME_URL = AUDIT_PREFIX + "frame.html"

# The Start menu's "About Me" row, put into the site's own :hover declarations.
# Desktop Chrome cannot be given a pointer position over CSS :hover, so the
# harness re-applies the matched rule text inline (see inject-helpers.js).
HOVER_HASH = "#open=start&hover=" + urllib.parse.quote('#startMenu a[data-window="about"]', safe="")

DESKTOP = [
    ("desktop-1440", 1440, 900, ""),
    ("desktop-1280", 1280, 800, ""),
    ("laptop-1024", 1024, 768, ""),
    ("tablet-768", 768, 1024, ""),
    ("desktop-1440-start", 1440, 900, "#open=start"),
    ("desktop-1440-start-hover", 1440, 900, HOVER_HASH),
    ("desktop-1440-about", 1440, 900, "#open=about"),
    ("desktop-1440-contact", 1440, 900, "#open=contact"),
    ("desktop-1440-ready", 1440, 900, "#open=readyProjects"),
    # Copy-bearing panels: each tab is clicked so its own height is measured
    # (a hidden tabpanel is never laid out, so it cannot be checked otherwise).
    ("desktop-1440-about-languages", 1440, 900, "#open=about&tab=languages"),
    ("desktop-1440-about-skills", 1440, 900, "#open=about&tab=skills"),
    ("desktop-1440-about-projects", 1440, 900, "#open=about&tab=projects"),
    ("desktop-1440-services", 1440, 900, "#open=services"),
    ("desktop-1024-contact", 1024, 768, "#open=contact"),
    ("desktop-1024-about", 1024, 768, "#open=about"),
]

PHONES = [
    ("mobile-390", 390, 844, ""),
    ("mobile-390-start", 390, 844, "#open=start"),
    ("mobile-390-about", 390, 844, "#open=about"),
    ("mobile-390-contact", 390, 844, "#open=contact"),
    ("mobile-390-ready", 390, 844, "#open=readyProjects"),
    ("mobile-390-about-skills", 390, 844, "#open=about&tab=skills"),
    ("mobile-390-about-projects", 390, 844, "#open=about&tab=projects"),
    ("mobile-390-services", 390, 844, "#open=services"),
    ("mobile-320", 320, 568, ""),
    ("landscape-844x390", 844, 390, ""),
    ("landscape-844x390-start", 844, 390, "#open=start"),
]

FRAME = """<!DOCTYPE html><html><head><meta charset="utf-8"><style>
html,body{margin:0;padding:0;overflow:hidden}iframe{border:0;display:block}
</style></head><body>
<iframe id="f" src="%s" width="%d" height="%d"></iframe>
<script>
var f = document.getElementById('f'), done = false;
function grab() {
  if (done) return;
  try {
    var pre = f.contentDocument && f.contentDocument.getElementById('__AUDIT__');
    if (!pre) { setTimeout(grab, 250); return; }
    done = true;
    var out = document.createElement('pre');
    out.id = '__AUDIT__';
    out.textContent = pre.textContent;
    document.body.appendChild(out);
    document.title = '__AUDIT_DONE__';
  } catch (e) {
    var err = document.createElement('pre');
    err.id = '__AUDIT__';
    err.textContent = JSON.stringify({ error: 'frame access: ' + e.message });
    document.body.appendChild(err);
  }
}
f.addEventListener('load', function () { setTimeout(grab, 1500); });
</script></body></html>
"""


SHOTS = [
    # name, viewport w, h, hash, device scale, use iframe
    ("desktop-1440", 1440, 900, "", 1, False),
    ("desktop-1440-start", 1440, 900, "#open=start", 1, False),
    ("desktop-1440-start-hover", 1440, 900, HOVER_HASH, 1, False),
    ("desktop-1440-contact", 1440, 900, "#open=contact", 1, False),
    ("desktop-1440-ready", 1440, 900, "#open=readyProjects", 1, False),
    ("desktop-1440-about-languages", 1440, 900, "#open=about&tab=languages", 1, False),
    ("desktop-1440-about-skills", 1440, 900, "#open=about&tab=skills", 1, False),
    ("desktop-1440-about-projects", 1440, 900, "#open=about&tab=projects", 1, False),
    ("desktop-1440-services", 1440, 900, "#open=services", 1, False),
    ("desktop-1024", 1024, 768, "", 1, False),
    ("tablet-768", 768, 1024, "", 1, False),
    ("mobile-390", 390, 844, "", 2, True),
    ("mobile-390-start", 390, 844, "#open=start", 2, True),
    ("mobile-390-contact", 390, 844, "#open=contact", 2, True),
    ("mobile-390-services", 390, 844, "#open=services", 2, True),
    ("mobile-320", 320, 568, "", 2, True),
    ("landscape-844x390", 844, 390, "", 2, True),
]


def purge_legacy():
    """Delete _audit*.html left in the repo root by earlier versions of this script."""
    for stale in glob.glob(os.path.join(REPO, "_audit*.html")):
        os.remove(stale)


def build_page(with_report=True):
    src = open(os.path.join(REPO, "index.html"), encoding="utf-8").read()
    h1 = open(os.path.join(HERE, "inject-helpers.js"), encoding="utf-8").read()
    inject = "<script>%s</script>\n" % h1
    if with_report:
        h2 = open(os.path.join(HERE, "inject-report.js"), encoding="utf-8").read()
        inject += "<script>%s</script>\n" % h2
    # The copy is served from /__audit/, so <base> keeps the site's relative
    # styles.css / icons / scripts.js URLs resolving against the repo root.
    page = src.replace("<head>", '<head>\n<base href="/">', 1)
    path = os.path.join(TMP, "index.html")
    open(path, "w", encoding="utf-8").write(page.replace("</body>", inject + "</body>"))
    return path


def chrome(url, w, h, out_path):
    with open(out_path, "w") as fh:
        subprocess.run(
            [CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars",
             "--window-size=%d,%d" % (w, h), "--virtual-time-budget=9000",
             "--dump-dom", url],
            stdout=fh, stderr=subprocess.DEVNULL, timeout=120,
        )
    raw = open(out_path, encoding="utf-8", errors="replace").read()
    m = re.search(r'<pre id="__AUDIT__">(.*?)</pre>', raw, re.S)
    if not m:
        return {"error": "report not found (%d bytes)" % len(raw)}
    return json.loads(htmlmod.unescape(m.group(1)))


class Handler(http.server.SimpleHTTPRequestHandler):
    """Serve the repo, plus the throwaway audit pages from TMP.

    One origin is the whole point: the framed states reach into the iframe's
    document, which a second origin would block.
    """

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=REPO, **kwargs)

    def translate_path(self, path):
        clean = urllib.parse.urlparse(path).path
        if clean.startswith(AUDIT_PREFIX):
            return os.path.join(TMP, os.path.basename(clean))
        return super().translate_path(clean)

    def log_message(self, *args):
        pass


def start_server():
    try:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    except OSError as exc:
        sys.exit("port %d is unavailable (%s) -- set AUDIT_PORT to a free port" % (PORT, exc))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    for _ in range(50):
        try:
            urllib.request.urlopen(BASE + "/index.html", timeout=1)
            break
        except Exception:  # noqa: BLE001
            time.sleep(0.2)
    return server


def measure():
    """Collect measurements for every viewport/state into OUT/report.json."""
    os.makedirs(OUT, exist_ok=True)
    purge_legacy()
    build_page()
    server = start_server()
    results = []
    frame = os.path.join(TMP, "frame.html")
    try:
        for name, w, h, frag in DESKTOP + PHONES:
            # Outer window only has to be big enough not to clip the frame; the
            # iframe's own width/height is what the page inside actually lays out in.
            open(frame, "w", encoding="utf-8").write(FRAME % (PAGE_URL + frag, w, h))
            res = chrome(BASE + FRAME_URL, w + 40, h + 120,
                         os.path.join(OUT, name + ".html"))
            res["name"] = name
            results.append(res)
            env = res.get("env", {})
            print("%-30s %s vw=%s vh=%s" % (name, "ok" if "error" not in res else res["error"],
                                            env.get("vw"), env.get("vh")))
    finally:
        server.shutdown()
        server.server_close()
        shutil.rmtree(TMP, ignore_errors=True)
    json.dump(results, open(os.path.join(OUT, "report.json"), "w"), indent=1)
    print("\nwrote", os.path.join(OUT, "report.json"))


def shoot():
    """Screenshot every viewport/state into OUT/shots/."""
    shots_dir = os.path.join(OUT, "shots")
    os.makedirs(shots_dir, exist_ok=True)
    purge_legacy()
    build_page(with_report=False)  # the report harness appends a <pre>; keep shots clean
    server = start_server()
    frame = os.path.join(TMP, "frame.html")
    try:
        for name, w, h, frag, scale, framed in SHOTS:
            if framed:
                open(frame, "w", encoding="utf-8").write(FRAME % (PAGE_URL + frag, w, h))
                url = BASE + FRAME_URL
            else:
                url = BASE + PAGE_URL + frag
            png = os.path.join(shots_dir, name + ".png")
            subprocess.run(
                [CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars",
                 "--window-size=%d,%d" % (w, h), "--force-device-scale-factor=%d" % scale,
                 "--virtual-time-budget=4000", "--screenshot=" + png, url],
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=120,
            )
            size = os.path.getsize(png) if os.path.exists(png) else 0
            print("%-30s %s (%d bytes)" % (name, "ok" if size else "FAILED", size))
    finally:
        server.shutdown()
        server.server_close()
        shutil.rmtree(TMP, ignore_errors=True)
    print("\nwrote", shots_dir)


def main():
    if "--shots" in sys.argv[1:]:
        shoot()
    else:
        measure()


if __name__ == "__main__":
    main()

