import os
import sys
from pathlib import Path
from flask import Flask, jsonify, request
from flask_cors import CORS
from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent
ROOT_DIR = BACKEND_DIR.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.routes.report_routes import report_bp
from backend.utils.file_validator import MAX_FILE_SIZE_BYTES, MAX_FILE_SIZE_MB

load_dotenv(BACKEND_DIR / ".env")
load_dotenv()


def _json_error(code: str, message: str, status: int):
    response = jsonify({"success": False, "error": {"code": code, "message": message}})
    response.headers["Cache-Control"] = "no-store"
    return response, status


def create_app() -> Flask:
    app = Flask(__name__)
    # Leave room for multipart boundaries; the uploaded file itself is checked against MAX_FILE_SIZE_MB.
    app.config["MAX_CONTENT_LENGTH"] = MAX_FILE_SIZE_BYTES + 256 * 1024

    default_origins = "http://localhost:5173,http://127.0.0.1:5173"
    origins = [
        origin.strip()
        for origin in os.getenv("CORS_ORIGINS", default_origins).split(",")
        if origin.strip()
    ]
    CORS(
        app,
        resources={
            r"/api/*": {
                "origins": origins,
                "methods": ["GET", "POST", "OPTIONS"],
                "allow_headers": ["Content-Type"],
            }
        },
    )
    app.register_blueprint(report_bp)

    @app.after_request
    def add_security_headers(response):
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        if request.path.startswith("/api/"):
            response.headers.setdefault("Cache-Control", "no-store")
        return response

    @app.errorhandler(400)
    def bad_request(_error):
        return _json_error("BAD_REQUEST", "Invalid request.", 400)

    @app.errorhandler(404)
    def not_found(_error):
        return _json_error("NOT_FOUND", "API endpoint not found.", 404)

    @app.errorhandler(405)
    def method_not_allowed(_error):
        return _json_error("METHOD_NOT_ALLOWED", "HTTP method not allowed for this endpoint.", 405)

    @app.errorhandler(413)
    def file_too_large(_error):
        return _json_error(
            "FILE_TOO_LARGE",
            f"File size exceeds the {MAX_FILE_SIZE_MB} MB limit.",
            413,
        )

    @app.errorhandler(415)
    def unsupported_media(_error):
        return _json_error(
            "UNSUPPORTED_MEDIA_TYPE",
            "Unsupported media type. Upload a PDF, JPG, PNG, or WEBP file.",
            415,
        )

    @app.errorhandler(500)
    def internal_error(_error):
        return _json_error(
            "INTERNAL_ERROR",
            "An unexpected server error occurred. Please try again.",
            500,
        )

    return app


app = create_app()

if __name__ == "__main__":
    port = int(os.getenv("PORT", 5000))
    debug = os.getenv("FLASK_DEBUG", "False").lower() == "true"
    app.run(host="0.0.0.0", port=port, debug=debug)
