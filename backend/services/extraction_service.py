import io
import os
import shutil
import fitz  # PyMuPDF
import pytesseract
from PIL import Image, ImageOps, UnidentifiedImageError

MAX_PDF_PAGES = max(1, int(os.getenv("MAX_PDF_PAGES", "20")))
OCR_TIMEOUT_SECONDS = max(5, int(os.getenv("OCR_TIMEOUT_SECONDS", "25")))
MAX_IMAGE_DIMENSION = 2400


class OCRUnavailableError(ValueError):
    """Raised when neither local Tesseract nor Gemini Vision OCR is available."""


def _resolve_tesseract_cmd() -> str | None:
    """Locate the Tesseract executable cross-platform if installed."""
    configured = os.getenv("TESSERACT_CMD", "").strip()
    if configured and os.path.exists(configured):
        return configured

    found = shutil.which("tesseract")
    if found:
        return found

    if os.name == "nt":
        windows_default = r"C:\Program Files\Tesseract-OCR\tesseract.exe"
        if os.path.exists(windows_default):
            return windows_default

    return None


def is_tesseract_available() -> bool:
    """Return True if a Tesseract binary can be invoked."""
    return _resolve_tesseract_cmd() is not None


def _prepare_image(image: Image.Image) -> Image.Image:
    """Fix EXIF orientation and normalize grayscale/contrast safely for OCR."""
    oriented = ImageOps.exif_transpose(image)
    if oriented.mode not in {"RGB", "L"}:
        oriented = oriented.convert("RGB")
    prepared = ImageOps.autocontrast(ImageOps.grayscale(oriented))

    longest = max(prepared.size) if prepared.size else 0
    if longest and longest < 1800:
        scale = min(2.0, 1800 / longest)
        prepared = prepared.resize(
            (max(1, round(prepared.width * scale)), max(1, round(prepared.height * scale))),
            Image.Resampling.LANCZOS,
        )
    elif longest > MAX_IMAGE_DIMENSION:
        scale = MAX_IMAGE_DIMENSION / longest
        prepared = prepared.resize(
            (max(1, round(prepared.width * scale)), max(1, round(prepared.height * scale))),
            Image.Resampling.LANCZOS,
        )
    return prepared


def _ocr_with_tesseract(prepared: Image.Image) -> str:
    cmd = _resolve_tesseract_cmd()
    if not cmd:
        raise pytesseract.TesseractNotFoundError()
    pytesseract.pytesseract.tesseract_cmd = cmd
    try:
        return pytesseract.image_to_string(
            prepared,
            config="--psm 6",
            timeout=OCR_TIMEOUT_SECONDS,
        ).strip()
    except RuntimeError as exc:
        raise ValueError("OCR timed out while reading the document. Try a smaller or clearer image.") from exc


def _ocr_with_gemini_vision(prepared: Image.Image) -> str:
    """Fallback OCR via Gemini Vision when Tesseract binary is unavailable (e.g. serverless)."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise OCRUnavailableError(
            "OCR is unavailable in this environment because Tesseract is not installed and GEMINI_API_KEY is not configured. "
            "Upload a digital PDF with selectable text or configure GEMINI_API_KEY."
        )

    from google import genai
    from google.genai import types

    buf = io.BytesIO()
    prepared.save(buf, format="PNG")
    timeout_ms = max(5, int(os.getenv("GEMINI_TIMEOUT_SECONDS", "20"))) * 1000
    client = genai.Client(api_key=api_key, http_options=types.HttpOptions(timeout=timeout_ms))
    prompt = (
        "Transcribe all legible text, test names, numeric values, units, and reference ranges visible in this medical laboratory report image verbatim. "
        "Preserve row alignment as plain text. Do not invent, guess, or alter any numbers or units. "
        "If nothing is readable, return an empty string."
    )
    contents = [
        types.Part.from_bytes(data=buf.getvalue(), mime_type="image/png"),
        prompt,
    ]
    primary_model = os.getenv("GEMINI_MODEL", "gemini-3.8-flash").strip() or "gemini-3.8-flash"
    models_to_try = [primary_model]
    if "gemini-3.5-flash-lite" not in models_to_try:
        models_to_try.append("gemini-3.5-flash-lite")

    last_exc = None
    for model_name in models_to_try:
        try:
            response = client.models.generate_content(model=model_name, contents=contents)
            return (response.text or "").strip()
        except Exception as exc:
            last_exc = exc

    raise OCRUnavailableError(
        "Server AI OCR is temporarily unavailable. Please retry or allow browser OCR fallback."
    ) from last_exc


def _ocr_text(image: Image.Image) -> str:
    """Extract text from an image using Tesseract when available, or Gemini Vision fallback."""
    prepared = _prepare_image(image)
    if is_tesseract_available():
        return _ocr_with_tesseract(prepared)
    return _ocr_with_gemini_vision(prepared)


def extract_text_from_image(file_path: str) -> str:
    """Extract text from a JPG, JPEG, PNG, or WEBP image."""
    try:
        with Image.open(file_path) as img:
            return _ocr_text(img.copy())
    except (UnidentifiedImageError, OSError) as exc:
        raise ValueError("The uploaded image file is corrupted or unreadable.") from exc


def extract_text_from_pdf(file_path: str) -> str:
    """
    Extract embedded text from a PDF using PyMuPDF, preserving page order.
    Falls back to OCR on rendered pages when a page is scanned (image-only).
    """
    try:
        doc = fitz.open(file_path)
    except Exception as exc:
        raise ValueError("The uploaded PDF file is corrupted or unreadable.") from exc

    extracted_pages = []
    try:
        if len(doc) > MAX_PDF_PAGES:
            raise ValueError(f"PDF exceeds the {MAX_PDF_PAGES}-page limit.")

        for page in doc:
            page_text = page.get_text("text").strip()
            if page_text:
                extracted_pages.append(page_text)
            else:
                pix = page.get_pixmap(dpi=200)
                img_bytes = pix.tobytes("png")
                with Image.open(io.BytesIO(img_bytes)) as img:
                    ocr_text = _ocr_text(img)
                    if ocr_text:
                        extracted_pages.append(ocr_text)
    finally:
        doc.close()

    return "\n\n".join(extracted_pages).strip()


def extract_text(file_path: str, extension: str) -> str:
    """Dispatch text extraction based on file extension and validate non-empty output."""
    try:
        if extension == "pdf":
            text = extract_text_from_pdf(file_path)
        elif extension in {"jpg", "jpeg", "png", "webp"}:
            text = extract_text_from_image(file_path)
        else:
            raise ValueError(f"Unsupported file extension: {extension}")
    except pytesseract.TesseractNotFoundError as exc:
        raise ValueError("Tesseract OCR is not installed or is not available on PATH.") from exc

    if not text:
        raise ValueError(
            "No readable text could be extracted from the document. "
            "Please ensure the file is clear and contains readable text."
        )

    return text
