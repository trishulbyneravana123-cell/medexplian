import io
import fitz  # PyMuPDF
import pytesseract
from PIL import Image, ImageOps, UnidentifiedImageError


def _ocr_text(image):
    """Normalize scans for OCR without changing numeric content intentionally."""
    prepared = ImageOps.autocontrast(ImageOps.grayscale(image))
    longest = max(prepared.size)
    if longest and longest < 1800:
        scale = min(2, 1800 / longest)
        prepared = prepared.resize((round(prepared.width * scale), round(prepared.height * scale)))
    return pytesseract.image_to_string(prepared, config="--psm 6").strip()


def extract_text_from_image(file_path: str) -> str:
    """Extract text from a JPG or PNG image using Tesseract OCR."""
    try:
        with Image.open(file_path) as img:
            # Copy before closing the source; OCR uses grayscale/autocontrast normalization.
            return _ocr_text(img.copy())
    except UnidentifiedImageError as exc:
        raise ValueError("The uploaded image file is corrupted or unreadable.") from exc


def extract_text_from_pdf(file_path: str) -> str:
    """
    Extract text from a PDF using PyMuPDF.
    Falls back to Tesseract OCR on rendered pages if the PDF is scanned (image-only).
    """
    try:
        doc = fitz.open(file_path)
    except Exception as exc:
        raise ValueError("The uploaded PDF file is corrupted or unreadable.") from exc

    extracted_pages = []
    try:
        for page in doc:
            page_text = page.get_text("text").strip()
            if page_text:
                extracted_pages.append(page_text)
            else:
                # Fallback to OCR for scanned/image-based PDF pages
                pix = page.get_pixmap(dpi=220)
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
        elif extension in {"jpg", "jpeg", "png"}:
            text = extract_text_from_image(file_path)
        else:
            raise ValueError(f"Unsupported file extension: {extension}")
    except pytesseract.TesseractNotFoundError as exc:
        raise ValueError("Tesseract OCR is not installed or is not available on PATH.") from exc

    if not text:
        raise ValueError(
            "No readable text could be extracted from the document. "
            "Please ensure the file is clear and contains text."
        )

    return text
