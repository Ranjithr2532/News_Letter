import smtplib
import calendar
import re
import os
from datetime import date, datetime, timedelta, timezone
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.mime.application import MIMEApplication
from typing import Dict, Any, Optional
import logging

from sqlalchemy import or_
from sqlalchemy.orm import Session
from apscheduler.schedulers.background import BackgroundScheduler

from app.database import SessionLocal
from app.models import User, NewsletterPeriod, NewsletterEntry, EmailNotificationLog
from app.config import SMTP_SERVER, SMTP_PORT, SENDER_EMAIL, APP_PASSWORD

logger = logging.getLogger("email_scheduler")

# ==============================================================================
# 🎯 TARGET RECIPIENTS: All users with a valid email in the database `users` table
# ==============================================================================

# ==============================================================================
# 🔒 MASTER SAFETY KILL-SWITCH
# Set to False to pause all automated outgoing emails.
# ==============================================================================
EMAIL_DISPATCH_ENABLED = False

# Pin IST (UTC+05:30) so Ubuntu/cloud servers defaulting to UTC still trigger at 10:30 AM IST
IST = timezone(timedelta(hours=5, minutes=30))

# Global Background Scheduler
scheduler = BackgroundScheduler(timezone=IST)


def is_valid_email_syntax(email: str) -> bool:
    """Checks basic email syntax (supports .cmti.res.in, .gov.in, .com, etc.)."""
    if not email:
        return False
    pattern = r"^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$"
    return bool(re.match(pattern, email.strip()))


def create_smtp_connection(timeout: int = 120):
    """Creates and authenticates an SMTP connection supporting SSL (465), STARTTLS (587), and AUTH PLAIN."""
    import base64

    if int(SMTP_PORT) == 465:
        server = smtplib.SMTP_SSL(SMTP_SERVER, SMTP_PORT, timeout=timeout)
    else:
        server = smtplib.SMTP(SMTP_SERVER, SMTP_PORT, timeout=timeout)
        server.ehlo()
        server.starttls()
        server.ehlo()

    # Prefer AUTH PLAIN when advertised (required by servers like smtp.mgovcloud.in
    # that close connections on AUTH LOGIN negotiation)
    auth_exts = (server.esmtp_features.get("auth") or "").upper().split()
    if "PLAIN" in auth_exts:
        auth_bytes = f"\0{SENDER_EMAIL}\0{APP_PASSWORD}".encode("utf-8")
        b64_token = base64.b64encode(auth_bytes).decode("ascii")
        code, resp = server.docmd("AUTH", "PLAIN " + b64_token)
        if code != 235:
            raise smtplib.SMTPAuthenticationError(code, resp)
    else:
        server.login(SENDER_EMAIL, APP_PASSWORD)

    return server


def send_html_email(
    to_email: str,
    subject: str,
    html_body: str,
    attachment_path: Optional[str] = None,
    bypass_safety_lock: bool = False,
    smtp_server: Optional[smtplib.SMTP] = None,
) -> Dict[str, Any]:
    """Sends an HTML email with optional attachment via SMTP credentials configured in .env.
    Pass an open `smtp_server` to reuse one authenticated connection across a batch.
    """
    if not EMAIL_DISPATCH_ENABLED and not bypass_safety_lock:
        block_msg = f"[SAFETY LOCK ACTIVE] Email dispatch is DISABLED. Blocked outgoing email to: '{to_email}'"
        logger.warning(block_msg)
        return {"success": False, "error": "EMAIL_DISPATCH_DISABLED_BY_SAFETY_LOCK"}

    if not SENDER_EMAIL or not APP_PASSWORD:
        err_msg = "SENDER_EMAIL or APP_PASSWORD not configured in .env"
        logger.error(err_msg)
        return {"success": False, "error": err_msg}

    if not is_valid_email_syntax(to_email):
        err_msg = f"Invalid email format: '{to_email}'"
        logger.warning(err_msg)
        return {"success": False, "error": err_msg}

    owns_connection = smtp_server is None
    server = smtp_server
    try:
        if owns_connection:
            # 120s timeout to allow large attachments to upload completely
            server = create_smtp_connection(timeout=120)

        msg = MIMEMultipart()
        msg["From"] = SENDER_EMAIL
        msg["To"] = to_email
        msg["Subject"] = subject
        msg.attach(MIMEText(html_body, "html"))

        if attachment_path:
            if os.path.exists(attachment_path):
                filename = os.path.basename(attachment_path)
                with open(attachment_path, "rb") as f:
                    part = MIMEApplication(f.read(), Name=filename)
                part['Content-Disposition'] = f'attachment; filename="{filename}"'
                msg.attach(part)
                logger.info(f"Attached file '{filename}' to email for {to_email}")
            else:
                logger.warning(f"Attachment file not found at: {attachment_path}")

        server.send_message(msg)
        if owns_connection:
            server.quit()
        logger.info(f"Notification email sent to {to_email}")
        return {"success": True, "error": None}
    except smtplib.SMTPRecipientsRefused as e:
        if not owns_connection and server is not None:
            try:
                server.rset()
            except Exception:
                pass
        err_msg = f"Recipient address rejected by mail server: {str(e)}"
        logger.error(f"Failed to send email to {to_email}: {err_msg}")
        return {"success": False, "error": err_msg}
    except (smtplib.SMTPServerDisconnected, BrokenPipeError, ConnectionResetError, TimeoutError, OSError) as e:
        logger.warning(f"SMTP connection lost while sending to {to_email}: {str(e)}")
        return {"success": False, "error": str(e), "disconnected": True}
    except smtplib.SMTPResponseException as e:
        # Transient 4xx responses (e.g., 421 too many messages on connection / 451 rate limit)
        is_transient = 400 <= getattr(e, "smtp_code", 0) < 500
        err_msg = f"SMTP error {e.smtp_code}: {e.smtp_error}"
        logger.error(f"Failed to send email to {to_email}: {err_msg}")
        return {"success": False, "error": err_msg, "disconnected": is_transient}
    except Exception as e:
        logger.error(f"Failed to send email to {to_email}: {str(e)}")
        return {"success": False, "error": str(e)}


def build_email_template(
    period_label: str,
    start_date_str: str,
    end_date_str: str,
    deadline_date_str: str,
    default_password: str = "123456 (or your existing portal password)",
    portal_url: str = "http://172.18.7.91:3055"
) -> str:
    return f"""
    <div style="font-family: Arial, sans-serif; font-size: 14px; line-height: 1.6; color: #1e293b; max-width: 640px; padding: 20px; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px;">
        <p style="margin-top: 0; font-size: 15px;"><strong>Dear Sir/Madam,</strong></p>

        <p style="margin: 12px 0;">Greetings from <strong>"The Science of Making..."</strong> Team.</p>

        <p style="margin: 12px 0;">
            We kindly request you to share the key happenings and updates from your department for the period <strong>({start_date_str} to {end_date_str})</strong>.
        </p>

        <p style="margin: 14px 0;">
            Kindly upload the relevant details and photographs on the <strong>CMTI Newsletter Portal</strong> on or before <strong style="color: #b91c1c;">{deadline_date_str}</strong>:<br/>
            🔗 <a href="{portal_url}" style="color: #2563eb; font-weight: bold; text-decoration: underline;" target="_blank">{portal_url}</a>
        </p>

        <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-left: 4px solid #2563eb; padding: 12px 16px; margin: 16px 0; border-radius: 4px;">
            <p style="margin: 0 0 6px 0; font-weight: 600; color: #0f172a;">Portal Login Credentials:</p>
            <p style="margin: 2px 0;">• <strong>Username:</strong> Your Official CMTI Email ID</p>
            <p style="margin: 2px 0;">• <strong>Password:</strong> {default_password}</p>
        </div>

        <!-- User Manual & Guidance Section -->
        <div style="background-color: #eff6ff; border: 1px solid #bfdbfe; border-left: 4px solid #3b82f6; padding: 12px 16px; margin: 18px 0; border-radius: 4px;">
            <p style="margin: 0 0 6px 0; font-weight: 600; color: #1e40af;">📖 User Manual & Portal Guide:</p>
            <p style="margin: 0; color: #1e3a8a; font-size: 13px;">
                If you need step-by-step guidance on logging in, adding entries, or uploading photos, please refer to the manual in the link below:<br/>
                👉 <a href="https://drive.google.com/drive/folders/1u33YH9eCyuV7hu1LU1N_RHs3z8TznVB5?usp=sharing" target="_blank" style="color: #2563eb; font-weight: bold; text-decoration: underline;">Open Portal & Help Guide</a>
            </p>
        </div>

        <p style="margin: 14px 0;">We also welcome your suggestions and ideas for enhancing the CMTI Newsletter Portal.</p>

        <p style="margin: 14px 0 0 0;">Thank you for your continued support and cooperation.</p>

        <div style="margin-top: 18px; padding-top: 14px; border-top: 1px solid #e2e8f0; font-size: 13px; color: #334155;">
            <p style="margin: 0 0 4px 0;"><strong>Best Regards,</strong></p>
            <p style="margin: 0; font-weight: bold; color: #0f172a;">"The Science of Making"</p>
            <p style="margin: 2px 0;">Central Manufacturing Technology Institute (CMTI)</p>
            <p style="margin: 2px 0;">Tumkur Road, Bengaluru – 560022</p>
            <p style="margin: 2px 0;">Website: <a href="http://www.cmti.res.in" target="_blank" style="color: #2563eb;">www.cmti.res.in</a></p>
        </div>
    </div>
    """


def send_timeline_reminder_emails(force_resend: bool = False) -> Dict[str, Any]:
    """
    100% Automated Reminder Dispatcher (0 parameters needed):
    1. Auto-detects 1st Half vs 2nd Half from today's calendar date.
    2. Queries target users from PostgreSQL.
    3. Checks EmailNotificationLog to guarantee zero duplicate emails.
    4. Sends emails and records audit logs with timestamps.
    """
    if not EMAIL_DISPATCH_ENABLED:
        lock_msg = "🛑 [SAFETY LOCK ACTIVE] Automated email dispatch is DISABLED (EMAIL_DISPATCH_ENABLED = False). No emails were sent."
        logger.warning(lock_msg)
        return {
            "period": "BLOCKED_BY_SAFETY_LOCK",
            "dispatched_count": 0,
            "already_sent_count": 0,
            "results": [{"status": "BLOCKED_BY_SAFETY_LOCK", "message": lock_msg}]
        }

    today = datetime.now(IST).date()

    # 1. Auto-determine target reporting half:
    # - On the 1st (days 1-15): Reminds for PREVIOUS month's 2nd Half (e.g. Nov 1 -> Oct 16 to 31)
    # - On the 16th (days 16+): Reminds for CURRENT month's 1st Half (e.g. Nov 16 -> Nov 01 to 15)
    if today.day <= 15:
        if today.month == 1:
            prev_year = today.year - 1
            prev_month = 12
        else:
            prev_year = today.year
            prev_month = today.month - 1

        last_day_prev = calendar.monthrange(prev_year, prev_month)[1]
        target_start = date(prev_year, prev_month, 16)
        target_end = date(prev_year, prev_month, last_day_prev)
        period_label = f"{target_start.strftime('%B %Y')} - 2nd Half (16-{last_day_prev})"
        deadline_date = date(today.year, today.month, 10)
    else:
        target_start = date(today.year, today.month, 1)
        target_end = date(today.year, today.month, 15)
        period_label = f"{target_start.strftime('%B %Y')} - 1st Half (01-15)"
        deadline_date = date(today.year, today.month, 25)

    deadline_date_str = deadline_date.strftime("%A, %B %d, %Y")

    db: Session = SessionLocal()
    try:
        # 2. Count submissions recorded in this window
        periods = db.query(NewsletterPeriod).filter(
            NewsletterPeriod.start_date == target_start,
            NewsletterPeriod.end_date == target_end
        ).all()
        period_ids = [p.id for p in periods]
        total_entries = 0
        if period_ids:
            total_entries = db.query(NewsletterEntry).filter(
                NewsletterEntry.period_id.in_(period_ids)
            ).count()

        # 3. Query ALL users in the database who have a non-empty email address
        users = db.query(User).filter(
            User.email.isnot(None),
            User.email != ""
        ).all()

        logger.info(f"Target recipients selected from DB: {len(users)} users found.")

        # Attachment disabled per institutional preference (send pure email content)
        attachment_pdf = None

        dispatch_results = []
        sent_emails = set()
        subject = f"Request for Department Updates ({target_start.strftime('%B %d')} - {target_end.strftime('%d, %Y')}) for the CMTI Newsletter"
        smtp_conn = None
        msgs_on_conn = 0
        BATCH_SMTP_RECONNECT_EVERY = 25

        for u in users:
            email = (u.email or "").strip().lower()
            if not email or email in sent_emails:
                continue

            # 4. Duplicate Check: Skip if already sent for this period
            if not force_resend:
                already_sent = db.query(EmailNotificationLog).filter(
                    EmailNotificationLog.period_label == period_label,
                    EmailNotificationLog.recipient_email == email,
                    EmailNotificationLog.status == "SENT"
                ).first()

                if already_sent:
                    dispatch_results.append({
                        "name": u.name.strip(),
                        "email": email,
                        "role": u.role,
                        "status": "ALREADY_SENT"
                    })
                    sent_emails.add(email)
                    continue

            try:
                # Rotate shared SMTP connection every 25 emails to avoid mail-server session caps
                if smtp_conn is not None and msgs_on_conn >= BATCH_SMTP_RECONNECT_EVERY:
                    try:
                        smtp_conn.quit()
                    except Exception:
                        pass
                    smtp_conn = None
                    msgs_on_conn = 0

                # Lazily open a shared SMTP connection for the batch
                if smtp_conn is None:
                    smtp_conn = create_smtp_connection(timeout=120)
                    msgs_on_conn = 0

                # 5. Format and dispatch email
                html_body = build_email_template(
                    period_label=period_label,
                    start_date_str=target_start.strftime("%B %d"),
                    end_date_str=target_end.strftime("%d, %Y"),
                    deadline_date_str=deadline_date_str,
                    default_password="123456 (or your existing portal password)",
                    portal_url="http://172.18.7.91:3055"
                )

                res = send_html_email(
                    to_email=email,
                    subject=subject,
                    html_body=html_body,
                    attachment_path=None,
                    smtp_server=smtp_conn
                )

                # Reconnect once if the mail server dropped the persistent connection mid-batch
                if res.get("disconnected"):
                    try:
                        smtp_conn.close()
                    except Exception:
                        pass
                    smtp_conn = None
                    smtp_conn = create_smtp_connection(timeout=120)
                    msgs_on_conn = 0
                    res = send_html_email(
                        to_email=email,
                        subject=subject,
                        html_body=html_body,
                        attachment_path=None,
                        smtp_server=smtp_conn
                    )

                if res.get("success"):
                    msgs_on_conn += 1

                # 6. Record audit log in PostgreSQL
                try:
                    log_entry = EmailNotificationLog(
                        period_label=period_label,
                        recipient_email=email,
                        recipient_name=u.name.strip(),
                        recipient_role=u.role,
                        status="SENT" if res["success"] else "FAILED",
                        error_message=res.get("error")
                    )
                    db.add(log_entry)
                    db.commit()
                except Exception as log_err:
                    db.rollback()
                    logger.error(f"Failed to record email log: {str(log_err)}")

                dispatch_results.append({
                    "name": u.name.strip(),
                    "email": email,
                    "role": u.role,
                    "status": "SENT" if res["success"] else "FAILED"
                })
                sent_emails.add(email)
            except smtplib.SMTPAuthenticationError as auth_err:
                logger.error(f"SMTP authentication failed, aborting batch: {str(auth_err)}")
                break
            except Exception as user_dispatch_err:
                logger.error(f"Error processing dispatch for {email}: {str(user_dispatch_err)}")
                continue


        sent_count = len([d for d in dispatch_results if d["status"] == "SENT"])
        already_count = len([d for d in dispatch_results if d["status"] == "ALREADY_SENT"])
        summary_msg = f"✅ Reminder check complete for {period_label}: {sent_count} sent, {already_count} already sent."
        logger.info(summary_msg)

        return {
            "period": period_label,
            "dispatched_count": sent_count,
            "already_sent_count": already_count,
            "results": dispatch_results
        }

    finally:
        if smtp_conn is not None:
            try:
                smtp_conn.quit()
            except Exception:
                pass
        db.close()


SPECIAL_TRIGGER_DATES = {date(2026, 12, 18)}


def get_effective_trigger_date(year: int, month: int, base_day: int) -> date:
    """
    Returns the actual weekday dispatch date for a scheduled day (1st or 16th).
    If the target date falls on Saturday or Sunday, shifts to the following Monday.
    """
    target = date(year, month, base_day)
    if target.weekday() == 5:  # Saturday -> Monday (+2 days)
        return target + timedelta(days=2)
    if target.weekday() == 6:  # Sunday -> Monday (+1 day)
        return target + timedelta(days=1)
    return target


def is_scheduled_dispatch_day(check_date: Optional[date] = None) -> bool:
    """
    Returns True only when today is a weekday AND matches either:
    - The effective weekday trigger date for the 1st or 16th of the month, OR
    - An explicit one-time launch date in SPECIAL_TRIGGER_DATES (e.g. Dec 18, 2026).
    """
    target = check_date or datetime.now(IST).date()
    if target.weekday() in (5, 6):  # Never send on Saturday or Sunday
        return False
    if target in SPECIAL_TRIGGER_DATES:
        return True
    eff_1 = get_effective_trigger_date(target.year, target.month, 1)
    eff_16 = get_effective_trigger_date(target.year, target.month, 16)
    return target in (eff_1, eff_16)


def automated_scheduled_reminder():
    """Triggered automatically by APScheduler cron job."""
    today = datetime.now(IST).date()
    if not is_scheduled_dispatch_day(today):
        logger.info(f"⏭️ [APScheduler] Skipping {today}: not an effective weekday trigger date.")
        return

    logger.info("⏰ [APScheduler] Waking up to process automated newsletter reminder...")
    try:
        send_timeline_reminder_emails()
    except Exception as e:
        logger.error(f"❌ [APScheduler Error]: {str(e)}")
