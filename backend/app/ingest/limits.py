"""Read a request body with a hard size cap, BEFORE the whole body is in memory."""

from fastapi import Request

from app.errors import ApiError


def _too_large(limit: int) -> ApiError:
    return ApiError(413, "too_large", f"The body is bigger than the {limit} byte limit.")


async def read_limited(request: Request, max_bytes: int) -> bytes:
    """Read the body, stopping as soon as it is bigger than `max_bytes`."""
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > max_bytes:
        raise _too_large(max_bytes)
    chunks: list[bytes] = []
    total = 0
    async for chunk in request.stream():
        total += len(chunk)
        if total > max_bytes:
            raise _too_large(max_bytes)
        chunks.append(chunk)
    return b"".join(chunks)