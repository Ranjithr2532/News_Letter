import smtplib
import random
import re
import string
import logging
import unicodedata
from datetime import datetime, timedelta
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import and_, func, or_
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.database import get_db
from app.config import SMTP_SERVER, SMTP_PORT, SENDER_EMAIL, APP_PASSWORD
from app.security.config import ACCESS_TOKEN_EXPIRE_MINUTES
from app.security import (
    create_access_token,
    create_password_reset_token,
    create_refresh_token,
    decode_jwt,
    get_current_user,
    get_password_hash,
    is_admin_or_editor,
    is_gh,
    password_fingerprint,
    verify_password,
)
from app import models, schemas

logger = logging.getLogger(__name__)

router = APIRouter()


@router.post("/login", response_model=schemas.LoginResponse)
def login(payload: schemas.UserLogin, db: Session = Depends(get_db)):
    user = db.query(models.User).filter(models.User.email == payload.email).first()
    if not user or not verify_password(payload.password, user.password):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    # Auto-upgrade legacy plain-text passwords to bcrypt on successful login
    if user.password and not (user.password.startswith("$2b$") or user.password.startswith("$2a$")):
        user.password = get_password_hash(payload.password)
        db.commit()
        db.refresh(user)

    access_token = create_access_token(user)
    refresh_token = create_refresh_token(user)

    user_data = schemas.UserRead.model_validate(user).model_dump()
    return schemas.LoginResponse(
        **user_data,
        access_token=access_token,
        refresh_token=refresh_token,
        token_type="bearer",
        expires_in=ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )


@router.post("/refresh", response_model=schemas.TokenRefreshResponse)
def refresh_access_token(payload: schemas.RefreshTokenRequest, db: Session = Depends(get_db)):
    token_data = decode_jwt(payload.refresh_token, expected_type="refresh")
    sub = token_data.get("sub")
    if not sub or not str(sub).isdigit():
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")

    user = db.query(models.User).filter(models.User.id == int(sub)).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")

    new_access = create_access_token(user)
    new_refresh = create_refresh_token(user)

    return schemas.TokenRefreshResponse(
        access_token=new_access,
        refresh_token=new_refresh,
        token_type="bearer",
        expires_in=ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )


@router.post("/logout")
def logout():
    return {"message": "Logged out successfully"}


@router.get("/me", response_model=schemas.UserRead)
def get_me(current_user: models.User = Depends(get_current_user)):
    return current_user


@router.post("/", response_model=schemas.UserRead)
def create_user(
    payload: schemas.UserCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    if not (is_admin_or_editor(current_user) or is_gh(current_user)):
        raise HTTPException(status_code=403, detail="Only Admins, Editors, or Group Heads can create users")

    existing = db.query(models.User).filter(models.User.email == payload.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already exists")

    data = payload.model_dump()
    group_val = data.get("group") or data.get("group_name")
    data["group"] = group_val
    if "group_name" in data:
        del data["group_name"]

    if is_gh(current_user) and not is_admin_or_editor(current_user):
        if (group_val or "").strip().lower() != (current_user.group or "").strip().lower():
            raise HTTPException(status_code=403, detail="Group Heads can only create users within their own group")

    # Hash user password
    if "password" in data and data["password"]:
        data["password"] = get_password_hash(data["password"])

    user = models.User(**data)
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.get("/", response_model=List[schemas.UserRead])
def list_users(
    group: Optional[str] = None,
    group_name: Optional[str] = None,
    role: Optional[str] = None,
    center: Optional[str] = None,
    type: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    query = db.query(models.User)
    target_group = group or group_name
    if target_group is not None:
        query = query.filter(models.User.group == target_group)
    if role is not None and role.strip() and role.strip().lower() not in ("all", "all roles"):
        r = role.strip().lower()
        if r in ("ch", "centre head", "center head"):
            query = query.filter(
                and_(
                    ~models.User.role.ilike("%tech%"),
                    or_(
                        models.User.role.ilike("%centre head%"),
                        models.User.role.ilike("%center head%"),
                        models.User.role.ilike("ch"),
                        models.User.role.ilike("ch,%"),
                        models.User.role.ilike("ch %"),
                        models.User.role.ilike("ch/%"),
                        models.User.role.ilike("ch /%"),
                        models.User.role.ilike("%, ch%"),
                        models.User.role.ilike("%,ch%"),
                        models.User.role.ilike("%/ ch%"),
                        models.User.role.ilike("%/ch%"),
                        models.User.role.ilike("%(ch)%"),
                    ),
                )
            )
        elif r in ("gh", "group head"):
            query = query.filter(
                or_(
                    models.User.role.ilike("%group head%"),
                    models.User.role.ilike("gh"),
                    models.User.role.ilike("gh,%"),
                    models.User.role.ilike("gh %"),
                    models.User.role.ilike("gh/%"),
                    models.User.role.ilike("gh /%"),
                    models.User.role.ilike("%, gh%"),
                    models.User.role.ilike("%,gh%"),
                    models.User.role.ilike("%/ gh%"),
                    models.User.role.ilike("%/gh%"),
                    models.User.role.ilike("%(gh)%"),
                )
            )

        elif r in ("joint director", "jd"):
            query = query.filter(
                or_(
                    models.User.role.ilike("%joint director%"),
                    models.User.designation.ilike("%joint director%"),
                    models.User.role.ilike("%jd%"),
                )
            )
        elif r in ("edit", "editor"):
            query = query.filter(models.User.role.ilike("%edit%"))
        elif r in ("scientist",):
            query = query.filter(models.User.role.ilike("%scientist%"))
        elif r in ("technical staff", "tech"):
            query = query.filter(models.User.role.ilike("%tech%"))
        elif r in ("admin", "administrator"):
            query = query.filter(models.User.role.ilike("%admin%"))
        else:
            query = query.filter(models.User.role.ilike(f"%{r}%"))


    if center is not None and center.strip() and center.strip().lower() not in ("all", "all centers"):
        query = query.filter(models.User.center.ilike(center.strip()))


    if type is not None:
        query = query.filter(models.User.type == type)

    return query.order_by(models.User.id.asc()).all()


@router.get("/groups/list", response_model=List[str])
def list_center_groups(
    center: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    group_set = set()
    u_query = db.query(models.User.group).filter(models.User.group.isnot(None), models.User.group != "")
    if center and center.strip().lower() not in ("all", "all centers", "", "undefined", "null"):
        u_query = u_query.filter(models.User.center == center)
    for row in u_query.distinct().all():
        if row[0] and row[0].strip():
            group_set.add(row[0].strip())

    if center and center.strip().lower() not in ("all", "all centers", "", "undefined", "null"):
        p_query = (
            db.query(models.NewsletterPeriod.group_name)
            .join(models.User, models.NewsletterPeriod.created_by == models.User.id)
            .filter(models.User.center == center)
        )
        for row in p_query.distinct().all():
            if row[0] and row[0].strip():
                group_set.add(row[0].strip())
    else:
        p_query = db.query(models.NewsletterPeriod.group_name)
        for row in p_query.distinct().all():
            if row[0] and row[0].strip():
                group_set.add(row[0].strip())

    groups = sorted(list(group_set))
    return groups


@router.get("/centers/list", response_model=List[str])
def list_centers(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    center_set = set()
    for row in db.query(models.User.center).filter(models.User.center.isnot(None), models.User.center != "").distinct().all():
        if row[0] and row[0].strip():
            center_set.add(row[0].strip())
    centers = sorted(list(center_set))
    return centers


@router.get("/chs/list", response_model=List[schemas.UserRead])
def list_centre_heads(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    chs = (
        db.query(models.User)
        .filter(
            ~models.User.role.ilike("%tech%"),
            or_(
                models.User.role.ilike("%centre head%"),
                models.User.role.ilike("%center head%"),
                models.User.role.ilike("ch"),
                models.User.role.ilike("ch,%"),
                models.User.role.ilike("ch %"),
                models.User.role.ilike("ch/%"),
                models.User.role.ilike("ch /%"),
                models.User.role.ilike("%, ch%"),
                models.User.role.ilike("%,ch%"),
                models.User.role.ilike("%/ ch%"),
                models.User.role.ilike("%/ch%"),
                models.User.role.ilike("%(ch)%"),
            )
        )
        .order_by(models.User.center.asc(), models.User.name.asc())
        .all()
    )
    return chs


@router.get("/ghs/list", response_model=List[schemas.UserRead])
def list_group_heads(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    ghs = (
        db.query(models.User)
        .filter(
            or_(
                models.User.role.ilike("%group head%"),
                models.User.role.ilike("gh"),
                models.User.role.ilike("gh,%"),
                models.User.role.ilike("gh %"),
                models.User.role.ilike("gh/%"),
                models.User.role.ilike("gh /%"),
                models.User.role.ilike("%, gh%"),
                models.User.role.ilike("%,gh%"),
                models.User.role.ilike("%/ gh%"),
                models.User.role.ilike("%/gh%"),
                models.User.role.ilike("%(gh)%"),
            )
        )
        .order_by(models.User.center.asc(), models.User.group.asc(), models.User.name.asc())
        .all()
    )
    return ghs


def _normalize_category_key(name: str) -> str:
    s = unicodedata.normalize("NFKC", name or "").lower().replace("&", " and ")
    s = re.sub(r"[^\w\s]|_", " ", s)
    return re.sub(r"\s+", " ", s).strip()


# IMPORTANT: Registered BEFORE /{user_id} so FastAPI does not parse "me" as an integer user_id.
@router.get("/me/analytics-kpis", response_model=schemas.AnalyticsKpiPrefsResponse)
def get_my_analytics_kpis(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    row = (
        db.query(models.UserAnalyticsSetting)
        .filter(
            models.UserAnalyticsSetting.user_id == current_user.id,
            models.UserAnalyticsSetting.setting_key == "analytics_kpis",
        )
        .first()
    )
    if not row or not isinstance(row.value, dict):
        return schemas.AnalyticsKpiPrefsResponse(mode="default", categories=[])
    mode = row.value.get("mode", "default")
    cats = row.value.get("categories", [])
    if mode != "custom" or not isinstance(cats, list):
        return schemas.AnalyticsKpiPrefsResponse(mode="default", categories=[])
    return schemas.AnalyticsKpiPrefsResponse(
        mode="custom",
        categories=[str(c) for c in cats if str(c).strip()],
    )


@router.put("/me/analytics-kpis", response_model=schemas.AnalyticsKpiPrefsResponse)
def save_my_analytics_kpis(
    payload: schemas.AnalyticsKpiPrefsUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    # Deduplicate while preserving user order, normalized with category_key
    keys = list(
        dict.fromkeys(
            k for k in (_normalize_category_key(c) for c in (payload.categories or [])) if k
        )
    )[:100]
    new_value = {"mode": "custom", "categories": keys}

    stmt = pg_insert(models.UserAnalyticsSetting).values(
        user_id=current_user.id,
        setting_key="analytics_kpis",
        value=new_value,
    )
    stmt = stmt.on_conflict_do_update(
        index_elements=["user_id", "setting_key"],
        set_={"value": stmt.excluded.value, "updated_at": func.now()},
    )
    db.execute(stmt)
    db.commit()
    return schemas.AnalyticsKpiPrefsResponse(mode="custom", categories=keys)


@router.delete("/me/analytics-kpis", response_model=schemas.AnalyticsKpiPrefsResponse)
def reset_my_analytics_kpis(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    db.query(models.UserAnalyticsSetting).filter(
        models.UserAnalyticsSetting.user_id == current_user.id,
        models.UserAnalyticsSetting.setting_key == "analytics_kpis",
    ).delete(synchronize_session=False)
    db.commit()
    return schemas.AnalyticsKpiPrefsResponse(mode="default", categories=[])


@router.get("/{user_id}", response_model=schemas.UserRead)
def get_user(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    user = db.query(models.User).filter(models.User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user


@router.put("/{user_id}", response_model=schemas.UserRead)
def update_user(
    user_id: int,
    payload: schemas.UserUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    user = db.query(models.User).filter(models.User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    is_self = current_user.id == user_id
    is_same_group_gh = is_gh(current_user) and (
        (user.group or "").strip().lower() == (current_user.group or "").strip().lower()
    )
    if not (is_admin_or_editor(current_user) or is_same_group_gh or is_self):
        raise HTTPException(status_code=403, detail="You do not have permission to update this user")

    update_data = payload.model_dump(exclude_unset=True)
    if "email" in update_data and update_data["email"] != user.email:
        conflict = db.query(models.User).filter(models.User.email == update_data["email"]).first()
        if conflict:
            raise HTTPException(status_code=400, detail="Email already in use by another account")

    # Handle group_name alias if provided
    if "password" in update_data:
        if update_data["password"] and str(update_data["password"]).strip():
            update_data["password"] = get_password_hash(str(update_data["password"]).strip())
        else:
            del update_data["password"]
    if "group_name" in update_data:
        if "group" not in update_data or not update_data["group"]:
            update_data["group"] = update_data.pop("group_name")
        else:
            update_data.pop("group_name")

    for key, value in update_data.items():
        setattr(user, key, value)

    db.commit()
    db.refresh(user)
    return user


@router.delete("/{user_id}")
def delete_user(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    user = db.query(models.User).filter(models.User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if current_user.id == user_id:
        raise HTTPException(status_code=400, detail="You cannot delete your own active account")

    is_same_group_gh = is_gh(current_user) and (
        (user.group or "").strip().lower() == (current_user.group or "").strip().lower()
    )
    if not (is_admin_or_editor(current_user) or is_same_group_gh):
        raise HTTPException(status_code=403, detail="You do not have permission to delete this user")

    # Clean up user's notifications and OTPs
    db.query(models.Notification).filter(models.Notification.user_id == user_id).delete(synchronize_session=False)
    if user.email:
        db.query(models.OTP).filter(models.OTP.email == user.email).delete(synchronize_session=False)

    db.delete(user)
    db.commit()
    return {"detail": "User deleted successfully"}


# Helper: Send Email via configured SMTP (supports both SSL 465 and STARTTLS 587)
def send_otp_email(email: str, otp: str):
    try:
        from app.email_scheduler import create_smtp_connection
        server = create_smtp_connection(timeout=60)

        msg = MIMEMultipart()
        msg["From"] = SENDER_EMAIL
        msg["To"] = email
        msg["Subject"] = "Your OTP for Password Reset - The Science of Making"

        body = f"""
Dear User,

Your OTP for password reset is: {otp}

This OTP will expire in 5 minutes.
Please do not share this OTP with anyone.

"""
        msg.attach(MIMEText(body, "plain"))
        server.send_message(msg)
        server.quit()
        logger.info(f"OTP sent successfully to {email}")
        return True
    except Exception as e:
        logger.error(f"Failed to send OTP email: {str(e)}")
        return False


def generate_otp():
    return ''.join(random.choices(string.digits, k=6))


# ============================================================================
# 1. REQUEST OTP (Sends 6-digit OTP to Email with 60s Cooldown)
# ============================================================================
@router.post("/request-otp")
def request_otp(request: schemas.EmailRequest, db: Session = Depends(get_db)):
    try:
        user = db.query(models.User).filter(models.User.email == request.email).first()
        if not user:
            raise HTTPException(status_code=404, detail="No user found with this email address")

        # 60-Second Cooldown Check (Spam protection)
        cooldown_threshold = datetime.now() - timedelta(seconds=60)
        recent_otp = (
            db.query(models.OTP)
            .filter(
                models.OTP.email == request.email,
                models.OTP.created_at >= cooldown_threshold
            )
            .order_by(models.OTP.id.desc())
            .first()
        )
        if recent_otp:
            raise HTTPException(
                status_code=429,
                detail="Please wait 60 seconds before requesting a new OTP."
            )

        otp = generate_otp()
        expires_at = datetime.now() + timedelta(minutes=5)

        # Save OTP to database
        new_otp = models.OTP(
            email=request.email,
            otp_code=otp,
            expires_at=expires_at,
            is_used=False
        )
        db.add(new_otp)
        db.commit()

        # Send email
        if not send_otp_email(request.email, otp):
            raise HTTPException(status_code=500, detail="Failed to send OTP email. Please check internet or SMTP credentials.")

        return {"message": "OTP sent successfully to your email"}

    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"Error in request_otp: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


# ============================================================================
# 2. VERIFY OTP
# ============================================================================
@router.post("/verify-otp")
def verify_otp(verification: schemas.OTPVerification, db: Session = Depends(get_db)):
    try:
        otp_record = (
            db.query(models.OTP)
            .filter(
                and_(
                    models.OTP.email == verification.email,
                    models.OTP.is_used == False,
                    models.OTP.expires_at > datetime.now()
                )
            )
            .order_by(models.OTP.id.desc())
            .first()
        )

        if not otp_record:
            raise HTTPException(status_code=400, detail="No valid OTP found or OTP has expired")

        if otp_record.otp_code != verification.otp:
            raise HTTPException(status_code=400, detail="Invalid OTP entered")

        # Mark OTP as used
        otp_record.is_used = True
        db.commit()

        user = db.query(models.User).filter(models.User.email == verification.email).first()
        if not user:
            raise HTTPException(status_code=404, detail="No user found with this email address")

        reset_token = create_password_reset_token(user.email, user.password)
        return {"message": "OTP verified successfully", "reset_token": reset_token}

    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"Error in verify_otp: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


# ============================================================================
# 3. UPDATE PASSWORD (Bcrypt password hash update — requires verified reset_token)
# ============================================================================
@router.post("/update-password")
def update_password(request: schemas.PasswordUpdateRequest, db: Session = Depends(get_db)):
    token_payload = decode_jwt(request.reset_token, expected_type="password_reset")
    token_email = (token_payload.get("email") or "").strip().lower()
    if token_email != request.email.strip().lower():
        raise HTTPException(status_code=403, detail="Reset token does not match this email address")

    user = db.query(models.User).filter(models.User.email == request.email).first()
    if not user:
        raise HTTPException(status_code=404, detail="No user found with this email address")

    if token_payload.get("pwd_fp") != password_fingerprint(user.password):
        raise HTTPException(status_code=401, detail="Reset token has already been used. Please request a new OTP.")

    if len(request.new_password.strip()) < 4:
        raise HTTPException(status_code=400, detail="Password must be at least 4 characters long")

    # Hash new password with bcrypt
    user.password = get_password_hash(request.new_password.strip())
    db.commit()

    return {
        "message": "Password updated successfully",
        "email": user.email
    }