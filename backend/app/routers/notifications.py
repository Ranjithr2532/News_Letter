from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.database import get_db
from app.security import get_current_user, is_admin_or_editor
from app import models, schemas
from app.services.scheduler import check_and_generate_deadline_notifications

router = APIRouter()


@router.get("/", response_model=List[schemas.NotificationRead])
def list_user_notifications(
    user_id: Optional[int] = None,
    unread_only: bool = Query(True),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    # Run dynamic deadline check to ensure notifications are up to date
    check_and_generate_deadline_notifications(db)

    target_user_id = current_user.id
    query = db.query(models.Notification).filter(models.Notification.user_id == target_user_id)
    if unread_only:
        query = query.filter(models.Notification.is_read == False)
    return query.order_by(models.Notification.created_at.desc()).all()


@router.get("/unread-count")
def get_unread_count(
    user_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    check_and_generate_deadline_notifications(db)
    count = db.query(models.Notification).filter(
        models.Notification.user_id == current_user.id,
        models.Notification.is_read == False,
    ).count()
    return {"unread_count": count}


@router.put("/{notification_id}/read", response_model=schemas.NotificationRead)
def mark_notification_read(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    notif = db.query(models.Notification).filter(models.Notification.id == notification_id).first()
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")
    if notif.user_id != current_user.id and not is_admin_or_editor(current_user):
        raise HTTPException(status_code=403, detail="Cannot modify another user's notification")
    notif.is_read = True
    db.commit()
    db.refresh(notif)
    return notif


@router.put("/read-all")
def mark_all_read(
    user_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    db.query(models.Notification).filter(
        models.Notification.user_id == current_user.id,
        models.Notification.is_read == False,
    ).update({"is_read": True}, synchronize_session=False)
    db.commit()
    return {"message": "All notifications marked as read"}


@router.post("/send-test-pdf")
def send_test_pdf_notification(
    recipient_email: str = Query(..., description="Target email to receive test PDF attachment"),
    pdf_path: Optional[str] = Query(None, description="Optional path to custom PDF file"),
    current_user: models.User = Depends(get_current_user),
):
    if not is_admin_or_editor(current_user):
        raise HTTPException(status_code=403, detail="Only Admins or Editors can send test emails.")
    import os
    from app.email_scheduler import send_html_email

    # Default to User_Manual.pdf in frontend/public if not specified
    target_pdf = pdf_path or os.path.abspath("frontend/public/User_Manual.pdf")
    if not os.path.exists(target_pdf):
        raise HTTPException(status_code=404, detail=f"Attachment PDF not found at: {target_pdf}")

    subject = "TEST EMAIL: Attachment Delivery Verification - The Science of Making"
    html_body = f"""
    <div style="font-family: Arial, sans-serif; padding: 20px; color: #1e293b; max-width: 600px; border: 1px solid #e2e8f0; border-radius: 8px;">
        <h2 style="color: #1e40af; margin-top: 0;">CMTI Newsletter Portal — Attachment Test</h2>
        <p>Dear User,</p>
        <p>This is a test notification from <strong>"The Science of Making"</strong> newsletter platform.</p>
        <p>The attached PDF document (<strong>{os.path.basename(target_pdf)}</strong>) has been included to verify email attachment delivery.</p>
        <div style="background-color: #eff6ff; border-left: 4px solid #2563eb; padding: 10px 14px; margin: 15px 0;">
            <p style="margin: 0; font-size: 13px; color: #1e3a8a;">
                ✓ <strong>Delivery Status:</strong> SMTP Dispatch verified.<br/>
                ✓ <strong>Attachment:</strong> {os.path.basename(target_pdf)} ({round(os.path.getsize(target_pdf)/1024, 1)} KB)
            </p>
        </div>
        <p style="font-size: 13px; color: #64748b; margin-top: 20px;">
            Best Regards,<br/>
            <strong>CMTI Newsletter Technical Team</strong>
        </p>
    </div>
    """

    res = send_html_email(
        to_email=recipient_email,
        subject=subject,
        html_body=html_body,
        attachment_path=target_pdf,
        bypass_safety_lock=True  # Allow explicit test dispatch
    )

    if not res.get("success"):
        raise HTTPException(status_code=500, detail=res.get("error", "Failed to send email"))

    return {
        "success": True,
        "message": f"Test PDF successfully delivered to {recipient_email}",
        "attachment": os.path.basename(target_pdf)
    }


@router.post("/trigger-reminders")
def trigger_reminders_now(
    force_resend: bool = Query(False, description="Resend even if already logged as SENT"),
    current_user: models.User = Depends(get_current_user),
):
    if not is_admin_or_editor(current_user):
        raise HTTPException(status_code=403, detail="Only Admins or Editors can trigger reminder emails.")
    from app.email_scheduler import send_timeline_reminder_emails
    result = send_timeline_reminder_emails(force_resend=force_resend)
    return result
