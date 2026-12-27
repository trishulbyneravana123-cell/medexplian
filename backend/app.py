import os
from flask import Flask, jsonify
from flask_cors import CORS
from dotenv import load_dotenv
from routes.report_routes import report_bp
from utils.file_validator import MAX_FILE_SIZE_BYTES, MAX_FILE_SIZE_MB

load_dotenv()


def create_app() -> Flask:
    app = Flask(__name__)
    # Leave room for multipart boundaries; the uploaded file itself is checked at 10 MB.
    app.config["MAX_CONTENT_LENGTH"] = MAX_FILE_SIZE_BYTES + 256 * 1024

    origins = [origin.strip() for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",") if origin.strip()]
    CORS(app, resources={r"/api/*": {"origins": origins}})
    app.register_blueprint(report_bp)

    @app.errorhandler(413)
    def file_too_large(_error):
        return jsonify({
            "error": f"File size exceeds the {MAX_FILE_SIZE_MB} MB limit."
        }), 413

    return app


app = create_app()

if __name__ == "__main__":
    port = int(os.getenv("PORT", 5000))
    debug = os.getenv("FLASK_DEBUG", "False").lower() == "true"
    app.run(host="0.0.0.0", port=port, debug=debug)
