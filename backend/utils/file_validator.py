import os
from werkzeug.utils import secure_filename

ALLOWED_EXTENSIONS = {"pdf", "jpg", "jpeg", "png", "webp"}
MAX_FILE_SIZE_MB = max(1, int(os.getenv("MAX_FILE_SIZE_MB", "10")))
MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024


def get_file_extension(filename: str) -> str:
    """Return the lowercase file extension without the leading dot."""
    if "." not in filename:
        return ""
    return filename.rsplit(".", 1)[1].lower()


def _matches_signature(header: bytes, extension: str) -> bool:
    """Verify that the file's leading magic bytes match its declared extension."""
    if extension == "pdf":
        return header.lstrip(b"\xef\xbb\xbf \t\r\n").startswith(b"%PDF-")
    if extension in {"jpg", "jpeg"}:
        return header.startswith(b"\xff\xd8\xff")
    if extension == "png":
        return header.startswith(b"\x89PNG\r\n\x1a\n")
    if extension == "webp":
        return len(header) >= 12 and header[:4] == b"RIFF" and header[8:12] == b"WEBP"
    return False


def validate_uploaded_file(file) -> tuple[bool, str, str, str]:
    """
    Validate an uploaded Werkzeug FileStorage object.

    Returns:
        (is_valid, error_code, error_message, safe_filename)
    """
    if file is None or not getattr(file, "filename", ""):
        return (
            False,
            "MISSING_FILE",
            "No file was provided. Please select a PDF, JPG, PNG, or WEBP file.",
            "",
        )

    safe_name = secure_filename(file.filename)
    if not safe_name:
        return False, "INVALID_FILENAME", "Invalid file name.", ""

    ext = get_file_extension(safe_name)
    if ext not in ALLOWED_EXTENSIONS:
        return (
            False,
            "UNSUPPORTED_MEDIA_TYPE",
            "Unsupported file type. Allowed formats are PDF, JPG, JPEG, PNG, and WEBP.",
            "",
        )

    file.stream.seek(0, os.SEEK_END)
    size_bytes = file.stream.tell()
    file.stream.seek(0)

    if size_bytes == 0:
        return False, "EMPTY_FILE", "The uploaded file is empty.", ""

    if size_bytes > MAX_FILE_SIZE_BYTES:
        return (
            False,
            "FILE_TOO_LARGE",
            f"File size exceeds the {MAX_FILE_SIZE_MB} MB limit.",
            "",
        )

    header = file.stream.read(32)
    file.stream.seek(0)
    if not _matches_signature(header, ext):
        return (
            False,
            "INVALID_FILE_SIGNATURE",
            "The uploaded file content does not match its declared PDF or image format.",
            "",
        )

    return True, "", "", safe_name
