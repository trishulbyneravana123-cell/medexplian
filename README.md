# MedExplain AI — Medical Laboratory Report Explainer

MedExplain AI is a full-stack web application that helps patients and learners understand laboratory reports in plain English using automated text extraction, OCR, and optional Google Gemini educational explanations.

> **Medical Disclaimer:** MedExplain AI provides educational information only and is not a substitute for professional medical advice, diagnosis, or treatment. Always discuss laboratory results with a qualified healthcare professional.

---

## Tech Stack

- **Frontend:** React 18, Vite 6, Tailwind CSS 3, Lucide React (`frontend/`)
- **Backend API:** Python 3.12, Flask 3.1, Flask-CORS (`backend/` & `api/index.py` for Vercel)
- **Document & Image Extraction:** PyMuPDF (`pymupdf`) for digital PDFs and scanned PDF page rendering, Pillow (`PIL`) for EXIF-aware image normalization, Tesseract OCR (`pytesseract`) when available, and Gemini Vision OCR fallback when `GEMINI_API_KEY` is configured in serverless environments
- **AI Analysis:** Google Gemini API (`google-genai`, configurable via `GEMINI_MODEL`, default `gemini-3.8-flash`) with strict numeric grounding against extracted report text
- **PDF Summary Export:** ReportLab (`reportlab`)
- **Testing:** `pytest` (backend), `vitest` + React Testing Library (frontend), Playwright + Chromium (end-to-end)

---

## Repository Structure

```text
.
├── api/
│   └── index.py                     # Vercel Python WSGI entrypoint exporting Flask `app`
├── backend/
│   ├── app.py                       # Flask app factory, CORS, security headers, JSON error handlers
│   ├── routes/
│   │   └── report_routes.py         # /api/health, /api/analyze, /api/demo, /api/chat, /api/report/download
│   ├── services/
│   │   ├── extraction_service.py    # PDF/image extraction, EXIF orientation, Tesseract & Vision OCR
│   │   └── ai_explainer.py          # Gemini structured explanation, source grounding, demo & offline chat
│   ├── utils/
│   │   └── file_validator.py        # Extension, size, and magic-byte signature validation
│   ├── tests/
│   │   ├── test_api.py              # Backend unit & API integration tests (pytest)
│   │   └── e2e_playwright.py        # End-to-end browser tests across desktop & mobile viewports
│   ├── .env.example                 # Backend environment variable placeholders
│   └── requirements.txt             # Backend Python dependencies
├── frontend/
│   ├── src/
│   │   ├── components/              # Navbar, Hero, UploadSection, FeaturesSection, HowItWorksSection, AboutSection, Footer
│   │   ├── lib/api.js               # Centralized API base URL, timeout, and safe JSON response parsing
│   │   └── test/                    # Vitest setup and component/API resilience tests
│   ├── .env.example                 # Frontend environment variable placeholders
│   ├── package.json
│   └── vite.config.js
├── requirements.txt                 # Root Python dependencies for Vercel Python serverless runtime
├── vercel.json                      # Vercel build, Python function config, and /api + SPA rewrites
└── .vercelignore
```

---

## Architecture & Data Flow

```text
User Browser
  │
  ├─► GET /                           ─► Vercel Static CDN (frontend/dist)
  │
  └─► POST /api/analyze, GET /api/demo, GET /api/health, POST /api/chat, POST /api/report/download
        │
        ▼
      Vercel Rewrite (/api/* -> /api/index.py)
        │
        ▼
      Flask Backend (backend/app.py + backend/routes/report_routes.py)
        ├─► File Validation (extension, size, magic-byte signature)
        ├─► Temporary File Storage (deleted in `finally`)
        ├─► PyMuPDF / Pillow + Tesseract OCR (or Gemini Vision OCR fallback)
        ├─► AI Explainer (Gemini with numeric grounding, or local parser if key unset)
        └─► Validated JSON Response ({ success, message, data } or { success: false, error })
```

### Privacy & Third-Party AI Processing
- Uploaded files are written to an OS temporary file only for the duration of the request and removed in a `finally` block.
- Medical report text or contents are not logged by the API.
- When `GEMINI_API_KEY` is configured, extracted report text (and image bytes when Tesseract is absent) is sent to the Google Gemini API to generate plain-language educational explanations. Users should be informed before uploading sensitive documents.

---

## Environment Variables

### Backend (`backend/.env` locally, or Vercel Project Environment Variables)

| Variable | Purpose | Required | Default / Placeholder |
|---|---|---|---|
| `GEMINI_API_KEY` | Google Gemini API key for AI explanations & serverless Vision OCR | Optional (required on serverless for image OCR) | *(empty)* |
| `GEMINI_MODEL` | Gemini model identifier | Optional | `gemini-3.8-flash` |
| `GEMINI_TIMEOUT_SECONDS` | Gemini request timeout in seconds | Optional | `30` |
| `CORS_ORIGINS` | Comma-separated allowed origins when frontend/backend are separate | Optional | `http://localhost:5173,http://127.0.0.1:5173` |
| `MAX_FILE_SIZE_MB` | Maximum upload size in MB (Flask validation) | Optional | `10` |
| `MAX_PDF_PAGES` | Maximum PDF pages processed per upload | Optional | `20` |
| `OCR_TIMEOUT_SECONDS` | Tesseract OCR timeout in seconds | Optional | `25` |
| `TESSERACT_CMD` | Explicit path to `tesseract` binary if not on `PATH` | Optional | *(auto-detected)* |
| `PORT` | Local Flask listening port | Optional | `5000` |
| `FLASK_DEBUG` | Enables Flask debugger (keep `False` in production) | Optional | `False` |

### Frontend (`frontend/.env.local` locally, or Vercel Build Environment Variables)

| Variable | Purpose | Required | Default / Placeholder |
|---|---|---|---|
| `VITE_API_BASE_URL` | External Flask origin (leave empty for same-origin `/api/*` on Vercel or Vite dev proxy) | Optional | *(empty)* |

---

## Local Development Setup

### 1. Backend Setup
```bash
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
copy backend\.env.example backend\.env   # Windows (or `cp` on macOS/Linux)
python backend/app.py
```
The Flask server runs at `http://127.0.0.1:5000`.
For local image OCR, install [Tesseract OCR](https://github.com/tesseract-ocr/tesseract) and ensure `tesseract` is on `PATH` (or set `TESSERACT_CMD`).

### 2. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`. Vite proxies `/api/*` to `http://127.0.0.1:5000` (configured in `frontend/vite.config.js`).

---

## API Endpoints

| Method & Path | Description | Response |
|---|---|---|
| `GET /api/health` | Health and capability check (no paid AI call) | `{ "success": true, "status": "healthy", "ai_configured": bool, "ocr_configured": bool }` |
| `POST /api/analyze` | Multipart upload (`field: "file"`) for PDF, JPG, JPEG, PNG, WEBP | `{ "success": true, "message": "...", "data": { ... } }` |
| `GET` / `POST /api/demo` | Returns deterministic synthetic CBC demonstration data | `{ "success": true, "message": "...", "data": { ... } }` |
| `POST /api/chat` | Report-context educational Q&A (`{ question, report }`) | `{ "success": true, "message": "...", "data": { "answer": "..." } }` |
| `POST /api/report/download` | Generates downloadable educational PDF summary | `application/pdf` stream |

All API errors return JSON `{ "success": false, "error": { "code": "...", "message": "..." } }`.

---

## Running Tests

### Backend Unit & Integration Tests (`pytest`)
```bash
.venv\Scripts\python.exe -m pytest -v backend/tests/test_api.py
```

### Frontend Component & API Resilience Tests (`vitest`)
```bash
cd frontend
npm test
```

### Production Frontend Build
```bash
cd frontend
npm run build
```

### End-to-End Browser Tests (`Playwright`)
```bash
.venv\Scripts\python.exe backend/tests/e2e_playwright.py
```

---

## Deployment on Vercel (Single Full-Stack Deployment)

`vercel.json` deploys both the Vite React frontend (`frontend/dist`) and the Flask backend (`api/index.py` + `requirements.txt`) on the same origin:

- **Root Directory:** `.`
- **Framework Preset:** `Other` (configured via `vercel.json`)
- **Install Command:** `npm --prefix frontend install`
- **Build Command:** `npm --prefix frontend run build`
- **Output Directory:** `frontend/dist`
- **Environment Variables:** Set `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`) in Vercel Project Settings → Environment Variables. Leave `VITE_API_BASE_URL` empty for same-origin `/api/*` routing.

Verify the deployed health endpoint:
```bash
curl -i https://medexplianai.vercel.app/api/health
```

### Hosting Backend Separately (Optional Alternative)
If you need native `tesseract-ocr` without Gemini Vision or uploads larger than Vercel's 4.5 MB serverless payload limit, deploy `backend/` to a Python host (e.g. Render with `gunicorn` or Docker), set `CORS_ORIGINS=https://medexplianai.vercel.app`, and set `VITE_API_BASE_URL` in Vercel to the backend HTTPS origin.

---

## Troubleshooting & Known Limitations

- **`Unexpected token 'T', "The page c"... is not valid JSON`:** Caused when `/api/*` hits a Vercel `404 NOT_FOUND` plain-text response instead of Flask. Fixed by `api/index.py`, root `requirements.txt`, `vercel.json` `/api/(.*)` rewrite, and `frontend/src/lib/api.js` checking `Content-Type` before parsing JSON.
- **Vercel serverless upload size limit:** Vercel Functions enforce a 4.5 MB request body limit at the edge. Larger scans should be compressed or hosted on a dedicated backend.
- **Image OCR on Vercel:** Vercel's standard Python runtime does not bundle the `tesseract` binary. Configure `GEMINI_API_KEY` in Vercel so image and scanned-PDF uploads use Gemini Vision extraction; otherwise, digital text PDFs and the synthetic demo report still work.
