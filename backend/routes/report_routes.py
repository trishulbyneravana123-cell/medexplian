import os
import tempfile
import time
from collections import defaultdict, deque
from threading import Lock
from flask import Blueprint, jsonify, request, send_file
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas
from services.ai_explainer import answer_question, explain_report, synthetic_demo
from services.extraction_service import extract_text
from utils.file_validator import get_file_extension, validate_uploaded_file

report_bp = Blueprint("report_bp", __name__, url_prefix="/api")
_chat_requests = defaultdict(deque)
_chat_lock = Lock()

def _chat_rate_limited():
    now = time.monotonic()
    key = request.remote_addr or "unknown"
    with _chat_lock:
        hits = _chat_requests[key]
        while hits and now - hits[0] > 60:
            hits.popleft()
        if len(hits) >= 20:
            return True
        hits.append(now)
    return False

@report_bp.get("/health")
def health_check():
    return jsonify({"status": "ok", "ai_configured": bool(os.getenv("GEMINI_API_KEY"))})

@report_bp.post("/analyze")
def analyze_report():
    file = request.files.get("file")
    valid, error, safe_name = validate_uploaded_file(file)
    if not valid:
        return jsonify({"error": error}), 400
    extension = get_file_extension(safe_name)
    path = None
    try:
        with tempfile.NamedTemporaryFile(prefix="medexplain_", suffix="." + extension, delete=False) as tmp:
            path = tmp.name
            file.save(tmp)
        text = extract_text(path, extension)
        if len(text.strip()) < 12:
            raise ValueError("There is not enough readable text. Try a clearer report image.")
        result, mode = explain_report(text)
        notes = result.setdefault("notes", [])
        if mode == "local" and os.getenv("GEMINI_API_KEY"):
            notes.append("Gemini could not be reached; a conservative local extraction was used.")
        notes.append("Automatically extracted fields can be incomplete or incorrect. Verify each name, value, unit, and range against the original report.")
        result.update({"filename": safe_name, "mode": mode})
        response = jsonify(result)
        response.headers["Cache-Control"] = "no-store"
        return response
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 422
    except Exception:
        return jsonify({"error": "The report could not be processed. Check that it is a valid PDF or image and try again."}), 500
    finally:
        if path and os.path.exists(path):
            os.remove(path)

@report_bp.post("/demo")
def demo_report():
    result = synthetic_demo()
    result["mode"] = "demo"
    return jsonify(result)

@report_bp.post("/chat")
def chat_about_report():
    if _chat_rate_limited():
        return jsonify({"error": "Too many questions at once. Please wait a minute and try again."}), 429
    data = request.get_json(silent=True) or {}
    question = data.get("question")
    report = data.get("report")
    if not isinstance(question, str) or not question.strip() or len(question) > 500:
        return jsonify({"error": "Enter a question of up to 500 characters."}), 400
    if (not isinstance(report, dict) or not isinstance(report.get("tests"), list)
            or len(report["tests"]) > 100 or any(not isinstance(item, dict) for item in report["tests"])):
        return jsonify({"error": "Analyze a report before asking a question."}), 400
    try:
        response = jsonify({"answer": answer_question(question.strip(), report)})
        response.headers["Cache-Control"] = "no-store"
        return response
    except Exception as exc:
        if getattr(exc, "status_code", None) == 429 or getattr(exc, "code", None) == 429:
            return jsonify({"error": "The AI service is busy. Please wait a moment and try again."}), 429
        return jsonify({"error": "The explanation service is unavailable right now. Please try again shortly."}), 503

@report_bp.post("/report/download")
def download_report():
    data = request.get_json(silent=True) or {}
    if not isinstance(data.get("tests"), list):
        return jsonify({"error": "A valid analysis is required."}), 400
    temp = tempfile.NamedTemporaryFile(prefix="medexplain_summary_", suffix=".pdf", delete=False)
    path = temp.name
    temp.close()
    try:
        pdf = canvas.Canvas(path, pagesize=letter)
        width, height = letter
        y = height - 55
        pdf.setTitle("MedExplain AI educational summary")
        pdf.setFont("Helvetica-Bold", 17)
        pdf.drawString(48, y, "MedExplain AI | Report Summary")
        y -= 28
        pdf.setFont("Helvetica", 9)
        for text in [str(data.get("report_title", "Laboratory report")), str(data.get("summary", "")), ""]:
            for line in _wrap(text, 95):
                y = _line(pdf, line, y, width)
        pdf.setFont("Helvetica-Bold", 10)
        for item in data["tests"][:100]:
            if y < 90:
                pdf.showPage(); y = height - 55
            row = f"{item.get('name','Test')}: {item.get('value','Unclear')} {item.get('unit','')} | Range: {item.get('reference_range','Not stated')} | {item.get('status','INDETERMINATE')}"
            y = _line(pdf, row, y, width)
            pdf.setFont("Helvetica", 9)
            y = _line(pdf, f"Measures: {item.get('measures', '')}", y - 2, width)
            y = _line(pdf, f"Explanation: {item.get('explanation', '')}", y - 2, width)
            pdf.setFont("Helvetica-Bold", 10)
            y -= 6
        y = _line(pdf, "Educational information only. Not a diagnosis or treatment recommendation. Discuss results with a healthcare professional. Laboratory reference ranges vary.", y - 4, width)
        pdf.save()
        response = send_file(path, as_attachment=True, download_name="medexplain-summary.pdf", mimetype="application/pdf", etag=False, conditional=False)
        response.headers["Cache-Control"] = "no-store"
        response.call_on_close(lambda: os.path.exists(path) and os.remove(path))
        return response
    except Exception:
        if os.path.exists(path):
            os.remove(path)
        return jsonify({"error": "Could not generate the PDF summary."}), 500

def _wrap(value, limit):
    words, lines, line = str(value).split(), [], ""
    for word in words:
        if len(line) + len(word) + 1 > limit:
            lines.append(line); line = word
        else:
            line = (line + " " + word).strip()
    if line: lines.append(line)
    return lines

def _line(pdf, value, y, width):
    for line in _wrap(value, 105):
        if y < 55:
            pdf.showPage(); y = 740
        pdf.setFont("Helvetica", 9)
        safe_line = line.encode("latin-1", errors="replace").decode("latin-1")
        pdf.drawString(48, y, safe_line[:110])
        y -= 13
    return y
