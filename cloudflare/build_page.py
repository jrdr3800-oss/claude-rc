"""Embed dashboard.html into worker.js so the Worker stays one paste-able file.
Usage: python3 build_page.py   (run after editing dashboard.html)"""
from pathlib import Path

here = Path(__file__).parent
page = (here / "dashboard.html").read_text()
assert "`" not in page and "${" not in page, "dashboard.html must not contain backticks or ${ (it is embedded in String.raw)"
worker = (here / "worker.js").read_text()
marker = "// ------------------------------------------------------------------ phone dashboard"
head = worker[: worker.index(marker)]
worker = head + marker + "\n// Generated from dashboard.html by build_page.py. Edit dashboard.html, then rebuild.\nconst PAGE = String.raw`" + page + "`;\n"
(here / "worker.js").write_text(worker)
print(f"embedded dashboard.html ({len(page):,} chars) into worker.js")
