import io
import json
import sys
import tempfile
from pathlib import Path
from unittest.mock import MagicMock, patch
import fitz
import pytest
from PIL import Image

ROOT_DIR = Path(__file__).resolve().parents[2]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from api.index import app as vercel_app  # noqa: E402
from backend.app import create_app  # noqa: E402
from backend.services.ai_explainer import AIProviderError  # noqa: E402


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    app = create_app()
    app.config["TESTING"] = True
    return app.test_client()


def _make_png_bytes() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (400, 120), color=(255, 255, 255)).save(buf, format="PNG")
    return buf.getvalue()


def _make_pdf_bytes(text: str = "Hemoglobin 14.2 g/dL 13.0 - 17.0") -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), text)
    data = doc.tobytes()
    doc.close()
    return data


def test_vercel_entrypoint_exports_flask_app():
    assert vercel_app is not None
    assert vercel_app.import_name == "backend.app" or vercel_app.name == "backend.app"


def test_health_endpoint_returns_200_and_no_secret_leak(client):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.is_json
    body = resp.get_json()
    assert body["success"] is True
    assert body["status"] == "healthy"
    assert "GEMINI_API_KEY" not in json.dumps(body)


def test_demo_endpoint_supports_get_and_post(client):
    for method in (client.get, client.post):
        resp = method("/api/demo")
        assert resp.status_code == 200
        body = resp.get_json()
        assert body["success"] is True
        data = body["data"]
        assert data["mode"] == "demo"
        assert len(data["tests"]) >= 3
        assert "educational information only" in data["disclaimer"].lower()
        assert "diagnosis" in data["disclaimer"].lower()


def test_analyze_rejects_missing_file(client):
    resp = client.post("/api/analyze", data={})
    assert resp.status_code == 400
    body = resp.get_json()
    assert body["success"] is False
    assert body["error"]["code"] == "MISSING_FILE"


def test_analyze_rejects_invalid_extension(client):
    resp = client.post(
        "/api/analyze",
        data={"file": (io.BytesIO(b"hello"), "report.txt")},
        content_type="multipart/form-data",
    )
    assert resp.status_code == 415
    body = resp.get_json()
    assert body["success"] is False
    assert body["error"]["code"] == "UNSUPPORTED_MEDIA_TYPE"


def test_analyze_rejects_spoofed_png_signature(client):
    resp = client.post(
        "/api/analyze",
        data={"file": (io.BytesIO(b"not-a-real-png"), "fake.png")},
        content_type="multipart/form-data",
    )
    assert resp.status_code == 400
    body = resp.get_json()
    assert body["success"] is False
    assert body["error"]["code"] == "INVALID_FILE_SIGNATURE"


def test_analyze_rejects_empty_file(client):
    resp = client.post(
        "/api/analyze",
        data={"file": (io.BytesIO(b""), "empty.png")},
        content_type="multipart/form-data",
    )
    assert resp.status_code == 400
    body = resp.get_json()
    assert body["success"] is False
    assert body["error"]["code"] == "EMPTY_FILE"


def test_analyze_rejects_oversized_file(client, monkeypatch):
    monkeypatch.setattr("backend.app.MAX_FILE_SIZE_BYTES", 1024)
    app = create_app()
    app.config["TESTING"] = True
    test_client = app.test_client()
    big_payload = b"\x89PNG\r\n\x1a\n" + (b"0" * (1024 * 300))
    resp = test_client.post(
        "/api/analyze",
        data={"file": (io.BytesIO(big_payload), "huge.png")},
        content_type="multipart/form-data",
    )
    assert resp.status_code == 413
    assert resp.is_json
    assert resp.get_json()["success"] is False


def test_analyze_accepts_synthetic_image_with_mocked_ocr_and_cleans_temp_files(client):
    before_files = set(Path(tempfile.gettempdir()).glob("medexplain_*"))
    with patch("backend.routes.report_routes.extract_text", return_value="Hemoglobin 14.2 g/dL 13.0 - 17.0"):
        resp = client.post(
            "/api/analyze",
            data={"file": (io.BytesIO(_make_png_bytes()), "cbc.png")},
            content_type="multipart/form-data",
        )
    after_files = set(Path(tempfile.gettempdir()).glob("medexplain_*"))
    assert before_files == after_files
    assert resp.status_code == 200
    body = resp.get_json()
    assert body["success"] is True
    assert body["data"]["mode"] == "local"
    assert body["data"]["tests"][0]["name"] == "Hemoglobin"
    assert body["data"]["tests"][0]["status"] == "WITHIN_RANGE"


def test_analyze_accepts_webp_and_rejects_oversized_pdf_pages(client, monkeypatch):
    webp_buf = io.BytesIO()
    Image.new("RGB", (300, 120), color=(255, 255, 255)).save(webp_buf, format="WEBP")
    with patch("backend.routes.report_routes.extract_text", return_value="Platelet count 245,000 /uL 150,000 - 450,000"):
        resp = client.post(
            "/api/analyze",
            data={"file": (io.BytesIO(webp_buf.getvalue()), "cbc.webp")},
            content_type="multipart/form-data",
        )
    assert resp.status_code == 200
    assert resp.get_json()["data"]["tests"][0]["name"] == "Platelet count"

    monkeypatch.setattr("backend.services.extraction_service.MAX_PDF_PAGES", 1)
    doc = fitz.open()
    doc.new_page().insert_text((72, 72), "Page 1")
    doc.new_page().insert_text((72, 72), "Page 2")
    pdf_bytes = doc.tobytes()
    doc.close()
    resp_pages = client.post(
        "/api/analyze",
        data={"file": (io.BytesIO(pdf_bytes), "long.pdf")},
        content_type="multipart/form-data",
    )
    assert resp_pages.status_code == 422
    assert "limit" in resp_pages.get_json()["error"]["message"].lower()


def test_image_ocr_uses_gemini_vision_when_tesseract_unavailable(client, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    mock_client = MagicMock()
    mock_client.models.generate_content.side_effect = [
        MagicMock(text="Hemoglobin 14.2 g/dL 13.0 - 17.0"),
        MagicMock(
            text=json.dumps(
                {
                    "report_title": "CBC",
                    "report_type": "Blood test",
                    "tests": [
                        {
                            "name": "Hemoglobin",
                            "value": "14.2",
                            "unit": "g/dL",
                            "reference_range": "13.0 - 17.0",
                            "measures": "Oxygen carrier",
                            "explanation": "Within printed interval",
                            "confidence": "high",
                            "uncertainty": "",
                        }
                    ],
                    "summary": "Educational summary",
                    "questions_to_ask": ["Any follow-up needed?"],
                    "notes": [],
                }
            )
        ),
    ]
    with patch("backend.services.extraction_service.is_tesseract_available", return_value=False), patch(
        "google.genai.Client", return_value=mock_client
    ), patch("backend.services.ai_explainer._create_gemini_client", return_value=mock_client):
        resp = client.post(
            "/api/analyze",
            data={"file": (io.BytesIO(_make_png_bytes()), "scan.png")},
            content_type="multipart/form-data",
        )
    assert resp.status_code == 200
    body = resp.get_json()
    assert body["data"]["mode"] == "gemini"
    assert body["data"]["tests"][0]["status"] == "WITHIN_RANGE"


def test_image_ocr_returns_controlled_error_without_tesseract_or_gemini(client):
    with patch("backend.services.extraction_service.is_tesseract_available", return_value=False):
        resp = client.post(
            "/api/analyze",
            data={"file": (io.BytesIO(_make_png_bytes()), "scan.png")},
            content_type="multipart/form-data",
        )
    assert resp.status_code == 422
    assert resp.get_json()["error"]["code"] == "OCR_UNAVAILABLE"


def test_analyze_accepts_client_extracted_text_when_server_ocr_unavailable(client):
    with patch("backend.services.extraction_service.is_tesseract_available", return_value=False):
        resp = client.post(
            "/api/analyze",
            data={
                "file": (io.BytesIO(_make_png_bytes()), "letter.png"),
                "extracted_text": "Medical Report Letter\nBlood Pressure: 120/80 mmHg, Heart Rate: 72 bpm",
            },
            content_type="multipart/form-data",
        )
    assert resp.status_code == 200
    body = resp.get_json()
    assert body["success"] is True
    names = [t["name"] for t in body["data"]["tests"]]
    assert "Blood Pressure" in names
    assert "Heart Rate" in names


def test_analyze_accepts_pdf_and_extracts_text(client):
    resp = client.post(
        "/api/analyze",
        data={"file": (io.BytesIO(_make_pdf_bytes()), "lab.pdf")},
        content_type="multipart/form-data",
    )
    assert resp.status_code == 200
    body = resp.get_json()
    assert body["success"] is True
    assert any(t["name"] == "Hemoglobin" for t in body["data"]["tests"])


def test_analyze_handles_ocr_failure_cleanly(client):
    with patch(
        "backend.routes.report_routes.extract_text",
        side_effect=ValueError("No readable text could be extracted from the document."),
    ):
        resp = client.post(
            "/api/analyze",
            data={"file": (io.BytesIO(_make_png_bytes()), "blurry.png")},
            content_type="multipart/form-data",
        )
    assert resp.status_code == 422
    body = resp.get_json()
    assert body["success"] is False
    assert body["error"]["code"] == "EXTRACTION_FAILED"


def test_analyze_handles_ai_provider_failure_cleanly(client):
    with patch("backend.routes.report_routes.extract_text", return_value="Hemoglobin 14.2 g/dL 13.0 - 17.0"), patch(
        "backend.routes.report_routes.explain_report",
        side_effect=AIProviderError("The AI service is busy right now.", status_code=429, code="AI_RATE_LIMIT"),
    ):
        resp = client.post(
            "/api/analyze",
            data={"file": (io.BytesIO(_make_png_bytes()), "cbc.png")},
            content_type="multipart/form-data",
        )
    assert resp.status_code == 429
    body = resp.get_json()
    assert body["success"] is False
    assert body["error"]["code"] == "AI_RATE_LIMIT"


def test_invalid_api_route_returns_json_404(client):
    resp = client.get("/api/does-not-exist")
    assert resp.status_code == 404
    assert resp.is_json
    body = resp.get_json()
    assert body["success"] is False
    assert body["error"]["code"] == "NOT_FOUND"


def test_chat_and_pdf_download_work(client):
    demo = client.get("/api/demo").get_json()["data"]
    chat_resp = client.post(
        "/api/chat",
        json={"question": "What does hemoglobin mean?", "report": demo},
    )
    assert chat_resp.status_code == 200
    chat_body = chat_resp.get_json()
    assert chat_body["success"] is True
    assert "Hemoglobin" in chat_body["data"]["answer"]

    pdf_resp = client.post("/api/report/download", json=demo)
    assert pdf_resp.status_code == 200
    assert pdf_resp.mimetype == "application/pdf"
    assert pdf_resp.data.startswith(b"%PDF-")


def test_gemini_source_grounding_rejects_ungrounded_numbers(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-placeholder")
    fake_payload = {
        "report_title": "CBC",
        "report_type": "Blood test",
        "tests": [
            {
                "name": "Hemoglobin",
                "value": "99.9",
                "unit": "mg/dL",
                "reference_range": "13.0 - 17.0",
                "measures": "Oxygen carrier",
                "explanation": "Example",
                "confidence": "high",
                "uncertainty": "",
            }
        ],
        "summary": "Summary",
        "questions_to_ask": ["Ask doctor?"],
        "notes": [],
    }
    mock_client = MagicMock()
    mock_client.models.generate_content.return_value = MagicMock(text=json.dumps(fake_payload))
    with patch("backend.services.ai_explainer._create_gemini_client", return_value=mock_client):
        from backend.services.ai_explainer import explain_report

        result, mode = explain_report("Hemoglobin 14.2 g/dL 13.0 - 17.0")
    assert mode == "gemini"
    assert result["tests"][0]["value"] == "Unclear"
    assert result["tests"][0]["status"] == "INDETERMINATE"
