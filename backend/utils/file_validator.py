import os
from werkzeug.utils import secure_filename

ALLOWED_EXTENSIONS = {"pdf", "jpg", "jpeg", "png"}
MAX_FILE_SIZE_MB = 10
MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024


def get_file_extension(filename: str) -> str:
    """Return the lowercase file extension without the leading dot."""
    if "." not in filename:
        return ""
    return filename.rsplit(".", 1)[1].lower()


def validate_uploaded_file(file) -> tuple[bool, str, str]:
    """
    Validate an uploaded Werkzeug FileStorage object.

    Returns:
        (is_valid, error_message, safe_filename)
    """
    if file is None or not file.filename:
        return False, "No file was provided. Please select a PDF, JPG, or PNG file.", ""

    safe_name = secure_filename(file.filename)
    if not safe_name:
        return False, "Invalid file name.", ""

    ext = get_file_extension(safe_name)
    if ext not in ALLOWED_EXTENSIONS:
        return (
            False,
            "Unsupported file type. Allowed formats are PDF, JPG, JPEG, and PNG.",
            "",
        )

    # Check file size without loading the entire file into memory
    file.stream.seek(0, os.SEEK_END)
    size_bytes = file.stream.tell()
    file.stream.seek(0)

    if size_bytes == 0:
        return False, "The uploaded file is empty.", ""

    if size_bytes > MAX_FILE_SIZE_BYTES:
        return (
            False,
            f"File size exceeds the {MAX_FILE_SIZE_MB} MB limit.",
            "",
        )

    return True, "", safe_name
