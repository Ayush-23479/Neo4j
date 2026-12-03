"""Task 18: rate limits, strict CORS, security headers and a request size cap."""
from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded

from app.config import get_settings

_API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
# The built-in API docs load Swagger UI from a CDN, so they get a looser policy.
_DOCS_CSP = (
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; img-src 'self' data: "
    "https://fastapi.tiangolo.com; frame-ancestors 'none'"
)
_DOC_PATHS = ("/docs", "/redoc", "/openapi.json")


def client_key(request: Request) -> str:
    """The caller's address. nginx sets X-Real-IP itself, and the backend is not published."""
    return request.headers.get("X-Real-IP") or (request.client.host if request.client else "?")


limiter = Limiter(key_func=client_key)


def login_limit() -> str:
    return get_settings().login_rate


def screen_limit() -> str:
    return get_settings().screen_rate


async def _too_many(_: Request, __: Exception) -> JSONResponse:
    return JSONResponse(
        status_code=429,
        content={"error": "rate_limited", "message": "Too many requests. Try again later."},
        headers={"Retry-After": "60"},
    )


def install_security(app: FastAPI) -> None:
    settings = get_settings()
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _too_many)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type", "Idempotency-Key"],
        allow_credentials=False,
        max_age=600,
    )

    @app.middleware("http")
    async def secure(request: Request, call_next) -> Response:
        declared = request.headers.get("content-length")
        if declared and declared.isdigit() and int(declared) > get_settings().max_body_bytes:
            return JSONResponse(
                status_code=413,
                content={"error": "too_large", "message": "The request body is too large."},
            )
        response = await call_next(request)
        docs = request.url.path in _DOC_PATHS
        response.headers["Content-Security-Policy"] = _DOCS_CSP if docs else _API_CSP
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Permissions-Policy"] = "geolocation=(), camera=(), microphone=()"
        response.headers["Cross-Origin-Resource-Policy"] = "same-origin"
        response.headers["Cache-Control"] = "no-store"
        return response
