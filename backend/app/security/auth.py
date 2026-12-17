from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app import models
from app.database import get_db
from app.security.jwt import decode_jwt

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> models.User:
    """FastAPI dependency that verifies Bearer access token and returns the User."""
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decode_jwt(credentials.credentials, expected_type="access")
    sub = payload.get("sub")
    if not sub or not str(sub).isdigit():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token subject",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = db.query(models.User).filter(models.User.id == int(sub)).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


# ---------- Shared Role & Ownership Helpers ----------

def is_admin(user: models.User) -> bool:
    return "admin" in (user.role or "").lower()


def is_admin_or_editor(user: models.User) -> bool:
    role_lower = (user.role or "").lower()
    return any(r in role_lower for r in ("admin", "edit", "editor"))


def is_gh(user: models.User) -> bool:
    role_lower = (user.role or "").lower()
    return "gh" in role_lower or "group head" in role_lower


def is_ch(user: models.User) -> bool:
    role_lower = (user.role or "").lower()
    return "ch" in role_lower or "centre head" in role_lower or "center head" in role_lower


def can_finalize_or_reopen(user: models.User) -> bool:
    return is_admin_or_editor(user) or is_gh(user) or is_ch(user)


def can_modify_entry(user: models.User, entry: models.NewsletterEntry) -> bool:
    if entry.created_by == user.id or is_admin_or_editor(user) or is_ch(user):
        return True
    if is_gh(user) and (
        (user.group or "").strip().lower() == (entry.group_name or "").strip().lower()
    ):
        return True
    return False
