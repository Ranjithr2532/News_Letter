import base64
import hashlib
import hmac
import json
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

import bcrypt
from fastapi import HTTPException, status

from app import models
from app.security.config import (
    ACCESS_TOKEN_EXPIRE_MINUTES,
    JWT_ALGORITHM,
    JWT_AUDIENCE,
    JWT_ISSUER,
    JWT_REFRESH_SECRET_KEY,
    JWT_SECRET_KEY,
    REFRESH_TOKEN_EXPIRE_DAYS,
)


def verify_password(plain_password: str, stored_password: str) -> bool:
    """Verifies password supporting bcrypt hashes and legacy plain-text passwords."""
    if not stored_password or not plain_password:
        return False
    if stored_password.startswith("$2b$") or stored_password.startswith("$2a$"):
        try:
            return bcrypt.checkpw(
                plain_password.encode("utf-8")[:72],
                stored_password.encode("utf-8"),
            )
        except Exception:
            return False
    return plain_password == stored_password


def get_password_hash(password: str) -> str:
    """Hashes password with bcrypt (safely truncated to bcrypt's 72-byte limit)."""
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode("utf-8")[:72], salt).decode("utf-8")


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    padding = "=" * ((4 - len(segment) % 4) % 4)
    return base64.urlsafe_b64decode(segment + padding)


def _sign_hs256(signing_input: bytes, secret_key: str) -> str:
    sig = hmac.new(secret_key.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return _b64url_encode(sig)


def encode_jwt(payload: Dict[str, Any], secret_key: str) -> str:
    """Encodes a payload dictionary as an RFC 7519 HS256 JWT string."""
    header = {"alg": JWT_ALGORITHM, "typ": "JWT"}
    header_b64 = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    signature_b64 = _sign_hs256(signing_input, secret_key)
    return f"{header_b64}.{payload_b64}.{signature_b64}"


def decode_jwt(token: str, expected_type: str = "access") -> Dict[str, Any]:
    """
    Verifies HS256 signature (using access or refresh secret), expiration, issuer,
    audience, and token type cleanly without database lookups.
    """
    auth_err = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired authentication token",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if not token or token.count(".") != 2:
        raise auth_err

    secret_key = JWT_REFRESH_SECRET_KEY if expected_type == "refresh" else JWT_SECRET_KEY

    try:
        header_b64, payload_b64, signature_b64 = token.split(".")
        signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
        expected_sig = _sign_hs256(signing_input, secret_key)
        if not hmac.compare_digest(signature_b64, expected_sig):
            raise auth_err

        header = json.loads(_b64url_decode(header_b64))
        if header.get("alg") != JWT_ALGORITHM:
            raise auth_err

        payload = json.loads(_b64url_decode(payload_b64))
    except HTTPException:
        raise
    except Exception:
        raise auth_err

    exp = payload.get("exp")
    now_ts = int(datetime.now(timezone.utc).timestamp())
    if not isinstance(exp, (int, float)) or exp <= now_ts:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has expired",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if payload.get("iss") != JWT_ISSUER or payload.get("aud") != JWT_AUDIENCE:
        raise auth_err

    if expected_type and payload.get("type") != expected_type:
        raise auth_err

    return payload


def create_access_token(user: models.User) -> str:
    """Creates a short-lived stateless JWT access token."""
    now = datetime.now(timezone.utc)
    exp = now + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    payload = {
        "sub": str(user.id),
        "email": user.email,
        "role": user.role or "",
        "group": user.group or "",
        "center": user.center or "",
        "type": "access",
        "iss": JWT_ISSUER,
        "aud": JWT_AUDIENCE,
        "jti": secrets.token_hex(16),
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    return encode_jwt(payload, JWT_SECRET_KEY)


def create_refresh_token(user: models.User) -> str:
    """Creates a long-lived stateless JWT refresh token signed with JWT_REFRESH_SECRET_KEY."""
    now = datetime.now(timezone.utc)
    exp = now + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS)
    payload = {
        "sub": str(user.id),
        "type": "refresh",
        "iss": JWT_ISSUER,
        "aud": JWT_AUDIENCE,
        "jti": secrets.token_hex(16),
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    return encode_jwt(payload, JWT_REFRESH_SECRET_KEY)


def password_fingerprint(stored_password: str) -> str:
    """Short fingerprint of the current password hash so reset tokens become single-use."""
    return hashlib.sha256((stored_password or "").encode("utf-8")).hexdigest()[:12]


def create_password_reset_token(email: str, stored_password: str, expire_minutes: int = 10) -> str:
    """Creates a short-lived, single-use JWT reset token after OTP verification."""
    now = datetime.now(timezone.utc)
    exp = now + timedelta(minutes=expire_minutes)
    payload = {
        "sub": email.strip().lower(),
        "email": email.strip().lower(),
        "pwd_fp": password_fingerprint(stored_password),
        "type": "password_reset",
        "iss": JWT_ISSUER,
        "aud": JWT_AUDIENCE,
        "jti": secrets.token_hex(16),
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    return encode_jwt(payload, JWT_SECRET_KEY)
