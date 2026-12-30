from typing import Any

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel

from app.auth import auth_service, settings

router = APIRouter(prefix="/auth/session", tags=["auth-session"])
COOKIE_NAME = "arcoenergy_refresh"
# The gateway exposes API routes below /api; the proxy strips that prefix upstream.
COOKIE_PATH = "/api/auth/session"
PERSISTENT_COOKIE_MAX_AGE = 400 * 24 * 60 * 60


class LoginInput(BaseModel):
    email: str
    password: str
    remember: bool = True


class RefreshInput(BaseModel):
    remember: bool = True


class UpgradeInput(BaseModel):
    refresh_token: str
    remember: bool = True


def _secure_cookie(request: Request) -> bool:
    forwarded_proto = request.headers.get("x-forwarded-proto", "").split(",", 1)[0].strip().lower()
    if forwarded_proto:
        return forwarded_proto == "https"
    if settings.app_env.lower() in {"local", "development", "test"}:
        return request.url.scheme == "https"
    return True


def _set_refresh_cookie(response: Response, request: Request, refresh_token: str, remember: bool) -> None:
    response.set_cookie(
        COOKIE_NAME,
        refresh_token,
        max_age=PERSISTENT_COOKIE_MAX_AGE if remember else None,
        path=COOKIE_PATH,
        secure=_secure_cookie(request),
        httponly=True,
        samesite="lax",
    )


def _session_payload(tokens: Any) -> dict[str, Any]:
    return {
        "access_token": tokens.access_token,
        "expires_in": tokens.expires_in,
        "identity": tokens.identity.as_dict(),
    }


def _issue_response(tokens: Any, response: Response, request: Request, remember: bool) -> dict[str, Any]:
    _set_refresh_cookie(response, request, tokens.refresh_token, remember)
    return _session_payload(tokens)


@router.post("/login")
def login(payload: LoginInput, request: Request, response: Response) -> dict[str, Any]:
    tokens = auth_service.login(email=payload.email, password=payload.password)
    if tokens is None:
        raise HTTPException(status_code=401, detail="Invalid credentials or organization.")
    return _issue_response(tokens, response, request, payload.remember)


@router.post("/refresh")
def refresh(request: Request, response: Response, payload: RefreshInput | None = None) -> dict[str, Any]:
    refresh_token = request.cookies.get(COOKIE_NAME)
    if not refresh_token:
        raise HTTPException(status_code=401, detail="Invalid refresh session.")
    tokens = auth_service.refresh(refresh_token)
    if tokens is None:
        response.delete_cookie(COOKIE_NAME, path=COOKIE_PATH, secure=_secure_cookie(request), httponly=True, samesite="lax")
        response.status_code = 401
        return {"detail": "Invalid refresh session."}
    return _issue_response(tokens, response, request, payload.remember if payload else True)


@router.post("/upgrade")
def upgrade_legacy_session(payload: UpgradeInput, request: Request, response: Response) -> dict[str, Any]:
    """Rotate a pre-cookie refresh token into the HttpOnly cookie once."""
    tokens = auth_service.refresh(payload.refresh_token)
    if tokens is None:
        raise HTTPException(status_code=401, detail="Invalid refresh session.")
    return _issue_response(tokens, response, request, payload.remember)


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response) -> Response:
    refresh_token = request.cookies.get(COOKIE_NAME)
    if refresh_token:
        auth_service.logout(refresh_token)
    response.delete_cookie(COOKIE_NAME, path=COOKIE_PATH, secure=_secure_cookie(request), httponly=True, samesite="lax")
    response.status_code = 204
    return response
