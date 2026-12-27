import io
import os
import socket
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
from werkzeug.serving import make_server

ROOT_DIR = Path(__file__).resolve().parents[2]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.app import create_app  # noqa: E402

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _make_synthetic_report_png(path: Path) -> None:
    img = Image.new("RGB", (900, 320), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    lines = [
        "LABORATORY REPORT (SYNTHETIC TEST)",
        "Hemoglobin  14.2  g/dL  13.0 - 17.0",
        "White blood cells  11400  /uL  4000 - 11000",
        "Platelet count  245000  /uL  150000 - 450000",
    ]
    y = 30
    for line in lines:
        draw.text((30, y), line, fill=(10, 10, 10))
        y += 55
    img.save(path, format="PNG")


def run_e2e():
    os.environ.pop("GEMINI_API_KEY", None)
    backend_port = _free_port()
    frontend_port = _free_port()

    os.environ["CORS_ORIGINS"] = f"http://127.0.0.1:{frontend_port},http://localhost:{frontend_port}"
    flask_app = create_app()
    server = make_server("127.0.0.1", backend_port, flask_app)
    backend_thread = threading.Thread(target=server.serve_forever, daemon=True)
    backend_thread.start()

    vite_env = os.environ.copy()
    vite_env["VITE_API_BASE_URL"] = f"http://127.0.0.1:{backend_port}"
    frontend_dir = ROOT_DIR / "frontend"

    subprocess.run(
        ["npm.cmd", "run", "build"],
        cwd=str(frontend_dir),
        env=vite_env,
        check=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    preview_proc = subprocess.Popen(
        ["npm.cmd", "run", "preview", "--", "--host", "127.0.0.1", "--port", str(frontend_port)],
        cwd=str(frontend_dir),
        env=vite_env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )

    with tempfile.TemporaryDirectory() as tmpdir:
        report_png = Path(tmpdir) / "synthetic_lab.png"
        _make_synthetic_report_png(report_png)
        base_url = f"http://127.0.0.1:{frontend_port}"

        try:
            time.sleep(2.0)
            with sync_playwright() as p:
                browser = p.chromium.launch(executable_path=CHROME_PATH, headless=True)
                try:
                    # Test A: Successful report analysis (real Flask + Tesseract OCR)
                    context = browser.new_context(viewport={"width": 1366, "height": 768})
                    page = context.new_page()
                    page_errors = []
                    page.on("pageerror", lambda err: page_errors.append(str(err)))

                    page.goto(base_url, wait_until="networkidle")
                    page.locator('input[type="file"]').set_input_files(str(report_png))
                    page.get_by_role("button", name="Analyze Report").click()
                    page.get_by_text("Educational overview").wait_for(timeout=20000)
                    assert page.get_by_text("Hemoglobin").first.is_visible()
                    assert not page_errors, f"Uncaught page errors: {page_errors}"
                    context.close()
                    print("PASS Test A: Successful report analysis")

                    # Test B: Backend unavailable + Retry button
                    context = browser.new_context(viewport={"width": 1366, "height": 768})
                    page = context.new_page()
                    page_errors = []
                    page.on("pageerror", lambda err: page_errors.append(str(err)))
                    page.route("**/api/analyze", lambda route: route.abort())
                    page.goto(base_url, wait_until="networkidle")
                    page.locator('input[type="file"]').set_input_files(str(report_png))
                    page.get_by_role("button", name="Analyze Report").click()
                    alert = page.get_by_role("alert")
                    alert.wait_for(timeout=10000)
                    assert "Unable to reach the analysis service" in alert.inner_text()
                    assert page.get_by_role("button", name="Retry").is_visible()
                    assert not page_errors
                    context.close()
                    print("PASS Test B: Backend unavailable + Retry")

                    # Test C: Non-JSON API response
                    context = browser.new_context(viewport={"width": 1366, "height": 768})
                    page = context.new_page()
                    page_errors = []
                    page.on("pageerror", lambda err: page_errors.append(str(err)))
                    page.route(
                        "**/api/analyze",
                        lambda route: route.fulfill(
                            status=404,
                            content_type="text/plain; charset=utf-8",
                            body="The page could not be found\n\nNOT_FOUND",
                        ),
                    )
                    page.goto(base_url, wait_until="networkidle")
                    page.locator('input[type="file"]').set_input_files(str(report_png))
                    page.get_by_role("button", name="Analyze Report").click()
                    alert = page.get_by_role("alert")
                    alert.wait_for(timeout=10000)
                    text = alert.inner_text()
                    assert "Unexpected token" not in text
                    assert "endpoint could not be found" in text.lower()
                    assert not page_errors
                    context.close()
                    print("PASS Test C: Non-JSON API response")

                    # Test D: Demo report
                    context = browser.new_context(viewport={"width": 1366, "height": 768})
                    page = context.new_page()
                    page.goto(base_url, wait_until="networkidle")
                    page.get_by_role("button", name="Try Demo Report").click()
                    page.get_by_text("Sample Complete Blood Count (synthetic)").wait_for(timeout=10000)
                    assert page.get_by_text("Fictional sample information for demonstration").is_visible()
                    context.close()
                    print("PASS Test D: Demo report")

                    # Test E: Responsive viewports (no horizontal overflow + mobile nav)
                    viewports = [
                        (360, 800, True),
                        (390, 844, True),
                        (768, 1024, False),
                        (1366, 768, False),
                        (1920, 1080, False),
                    ]
                    for w, h, is_mobile in viewports:
                        context = browser.new_context(viewport={"width": w, "height": h})
                        page = context.new_page()
                        page.goto(base_url, wait_until="networkidle")
                        overflow = page.evaluate(
                            "document.documentElement.scrollWidth > window.innerWidth"
                        )
                        assert not overflow, f"Horizontal overflow at {w}x{h}"
                        if is_mobile:
                            toggle = page.get_by_role("button", name="Toggle navigation menu")
                            assert toggle.is_visible()
                            toggle.click()
                            assert page.get_by_role("navigation", name="Mobile navigation").is_visible()
                        context.close()
                    print("PASS Test E: All 5 responsive viewports")
                finally:
                    browser.close()
        finally:
            preview_proc.terminate()
            preview_proc.wait(timeout=5)
            server.shutdown()


if __name__ == "__main__":
    run_e2e()

