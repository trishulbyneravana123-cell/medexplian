# AI Medical Report Explainer

A full-stack web application that helps users understand medical laboratory reports in simple English using AI.

## Tech Stack
- **Frontend:** React.js (Vite) + Tailwind CSS
- **Backend:** Python Flask
- **AI:** Google Gemini API (`google-genai`)
- **PDF Extraction:** PyMuPDF (`pymupdf`)
- **OCR:** Tesseract OCR (`pytesseract` + `Pillow`)

## Project Structure
- `frontend/` — React + Vite + Tailwind CSS client
- `backend/` — Python Flask API server

## How to Run

### 1. Backend Setup
```bash
cd backend
python -m venv venv
# On Windows:
venv\Scripts\activate
# On macOS/Linux:
# source venv/bin/activate

pip install -r requirements.txt
copy .env.example .env
# Add your GEMINI_API_KEY to backend/.env. Without a key, uploaded reports use conservative local extraction; the synthetic demo and report-context chat still work.
python app.py
```
The Flask server runs on `http://localhost:5000`.

The API exposes `GET /api/health`, `POST /api/analyze`, `POST /api/demo`, `POST /api/chat`, and `POST /api/report/download`. For a deployed frontend, set `CORS_ORIGINS` in `backend/.env` to its exact origin (comma-separated for multiple origins).

For scanned documents, install Tesseract OCR and make sure `tesseract.exe` is available on PATH. Images are normalized for OCR; extracted values should still be verified against the original report. Uploads are processed in a temporary file and removed after analysis. The optional Gemini service receives extracted report text when `GEMINI_API_KEY` is configured.

### 2. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Use **Try synthetic demo** to explore the result view without uploading a real report.
The Vite dev server runs on `http://localhost:5173`.

For separate frontend/backend hosting, copy `frontend/.env.example` to `frontend/.env.local`, set `VITE_API_BASE_URL` to the Flask origin, and include the frontend's exact origin in backend `CORS_ORIGINS`.
