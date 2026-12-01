import smtplib
import calendar
import re
import os
from datetime import date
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
# 🎯 TARGET RECIPIENTS: Only users whose role is TEST_ROLE, PA, or Test_Role
# ==============================================================================
DEFAULT_TARGET_ROLES = ["TEST_ROLE", "PA", "Test_Role"]

# ==============================================================================
# 🔒 MASTER SAFETY KILL-SWITCH (HARD LOCK)
# When False: All automated email dispatch is blocked.
# ==============================================================================
EMAIL_DISPATCH_ENABLED = False

# Global Background Scheduler
scheduler = BackgroundScheduler()


def is_valid_email_syntax(email: str) -> bool:
    """Checks basic email syntax (supports .cmti.res.in, .gov.in, .com, etc.)."""
    if not email:
        return False
    pattern = r"^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$"
    return bool(re.match(pattern, email.strip()))


def send_html_email(
    to_email: str,
    subject: str,
    html_body: str,
    attachment_path: Optional[str] = None,
    bypass_safety_lock: bool = False
) -> Dict[str, Any]:
    """Sends an HTML email with optional attachment via SMTP credentials configured in .env."""
    if not EMAIL_DISPATCH_ENABLED and not bypass_safety_lock:
        block_msg = f"[SAFETY LOCK ACTIVE] Email dispatch is DISABLED. Blocked outgoing email to: '{to_email}'"
        logger.warning(block_msg)
        print(f"🛑 {block_msg}")
        return {"success": False, "error": "EMAIL_DISPATCH_DISABLED_BY_SAFETY_LOCK"}

    if not SENDER_EMAIL or not APP_PASSWORD:
        err_msg = "SENDER_EMAIL or APP_PASSWORD not configured in .env"
        logger.error(err_msg)
        return {"success": False, "error": err_msg}

    if not is_valid_email_syntax(to_email):
        err_msg = f"Invalid email format: '{to_email}'"
        logger.warning(err_msg)
        return {"success": False, "error": err_msg}

    try:
        # 120s timeout to allow large PDF attachments (4.8 MB) to upload completely
        server = smtplib.SMTP(SMTP_SERVER, SMTP_PORT, timeout=120)
        server.starttls()
        server.login(SENDER_EMAIL, APP_PASSWORD)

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
        server.quit()
        logger.info(f"Notification email sent to {to_email}")
        return {"success": True, "error": None}
        server.quit()
        logger.info(f"Notification email sent to {to_email}")
        return {"success": True, "error": None}
    except smtplib.SMTPRecipientsRefused as e:
        err_msg = f"Recipient address rejected by mail server: {str(e)}"
        logger.error(f"Failed to send email to {to_email}: {err_msg}")
        return {"success": False, "error": err_msg}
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
            We kindly request that each Department Group Head (GH), under the supervision of the respective Centre Head (CH), share the key happenings and updates from their department for the period <strong>({start_date_str} to {end_date_str})</strong>.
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
        
        <p style="margin: 12px 0;">
            To ensure the best print quality, please upload photographs separately in JPG/JPEG format.
        </p>
        
        <p style="margin: 12px 0;">
            Your valuable contributions will help us compile and publish the CMTI Newsletter successfully.
        </p>
        
        <p style="margin: 12px 0; color: #64748b; font-style: italic; font-size: 13px;">
            Please ignore this email if you have already submitted the required details.
        </p>
        
        <div style="margin: 18px 0; padding: 12px 16px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px;">
            <p style="margin: 0 0 8px 0; font-weight: 600; color: #1e293b;">For your reference, the suggested categories are:</p>
            <ol style="margin: 0; padding-left: 20px; color: #334155; font-size: 13px; line-height: 1.6;">
                <li style="margin-bottom: 4px;">TRAINING INITIATIVES</li>
                <li style="margin-bottom: 4px;">EVENTS / CELEBRATION</li>
                <li style="margin-bottom: 4px;">RESEARCH PAPER PRESENTATION / CONTRIIBUTORY TALKS</li>
                <li style="margin-bottom: 4px;">DEMONSTRATION / VISIT AT CMTI</li>
                <li style="margin-bottom: 4px;">EVENTS / WORKSHOPS ATTENDED</li>
                <li style="margin-bottom: 4px;">PUBLICATION</li>
                <li style="margin-bottom: 4px;">BUSINESS INITIATIVES / MoU</li>
                <li style="margin-bottom: 4px;">NEW INITIATIVES</li>
                <li style="margin-bottom: 4px;">TECHNICAL ACHIEVEMENTS</li>
                <li style="margin-bottom: 4px;">PROJECT INITIATIVES</li>
                <li style="margin-bottom: 4px;">PROJECT REVIEWS</li>
                <li style="margin-bottom: 4px;">SKILL DEVELOPMENT PROGRAM</li>
                <li style="margin-bottom: 4px;">EVENTS / WORKSHOPS</li>
                <li style="margin-bottom: 4px;">ADVERTISEMENT</li>
                <li style="margin-bottom: 4px;">SUPERANNUATION</li>
                <li style="margin-bottom: 4px;">WELCOME TO NEW ENTRANTS</li>
            </ol>
        </div>
        
        <!-- User Manual & Guidance Section -->
        <div style="background-color: #eff6ff; border: 1px solid #bfdbfe; border-left: 4px solid #3b82f6; padding: 12px 16px; margin: 18px 0; border-radius: 4px;">
            <p style="margin: 0 0 6px 0; font-weight: 600; color: #1e40af;">📖 User Manual & Portal Guide:</p>
            <p style="margin: 0; color: #1e3a8a; font-size: 13px;">
                If you need step-by-step guidance on logging in, adding entries, or uploading photos, please refer to the official User Manual:<br/>
                👉 <a href="{portal_url}" target="_blank" style="color: #2563eb; font-weight: bold; text-decoration: underline;">Open Portal & Help Guide</a>
            </p>
        </div>
        
        <p style="margin: 14px 0;">We also welcome your suggestions and ideas for enhancing the CMTI Newsletter.</p>
        
        <p style="margin: 14px 0 0 0;">Thank you for your continued support and cooperation.</p>
        
        <div style="margin-top: 18px; padding-top: 14px; border-top: 1px solid #e2e8f0; font-size: 13px; color: #334155;">
            <p style="margin: 0 0 4px 0;"><strong>Best Regards,</strong></p>
            <p style="margin: 0; font-weight: bold; color: #0f172a;">"The Science of Making"</p>
            <p style="margin: 2px 0;">Central Manufacturing Technology Institute (CMTI)</p>
            <p style="margin: 2px 0;">Tumkur Road, Bengaluru – 560022</p>
            <p style="margin: 2px 0;">Mobile: 9686346106 | Office Extn.: 335</p>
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
        print(lock_msg)
        return {
            "period": "BLOCKED_BY_SAFETY_LOCK",
            "dispatched_count": 0,
            "already_sent_count": 0,
            "results": [{"status": "BLOCKED_BY_SAFETY_LOCK", "message": lock_msg}]
        }

    today = date.today()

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

        # 3. Query target users: Match TEST_ROLE, Test_Role, or PA across Role OR Designation
        all_db_users = db.query(User).filter(
            User.email.isnot(None),
            User.email != ""
        ).all()

        target_role_set = {"test_role", "test role", "test-role", "pa", "project associate"}
        users = []
        for u in all_db_users:
            r = (u.role or "").strip().lower()
            d = (u.designation or "").strip().lower()
            t = (getattr(u, 'type', '') or '').strip().lower()
            if r in target_role_set or d in target_role_set or t in target_role_set:
                users.append(u)

        matched_emails = [f"{u.name} <{u.email}> (Role: '{u.role}', Desig: '{u.designation}')" for u in users]
        print(f"\n🎯 Target recipients found ({len(users)} users):")
        for m in matched_emails:
            print(f"   • {m}")
        logger.info(f"🎯 Target recipients filtered by role/designation: {len(users)} users found.")

        # Attachment disabled per institutional preference (send pure email content)
        attachment_pdf = None

        dispatch_results = []
        sent_emails = set()
        subject = f"Request for Department Updates ({target_start.strftime('%B %d')} - {target_end.strftime('%d, %Y')}) for the CMTI Newsletter"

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
                    print(f"   ⏩ Skipping {email}: Already sent previously for {period_label}.")
                    dispatch_results.append({
                        "name": u.name.strip(),
                        "email": email,
                        "role": u.role,
                        "status": "ALREADY_SENT"
                    })
                    sent_emails.add(email)
                    continue

            try:
                # 5. Format and dispatch email
                html_body = build_email_template(
                    period_label=period_label,
                    start_date_str=target_start.strftime("%B %d"),
                    end_date_str=target_end.strftime("%d, %Y"),
                    deadline_date_str=deadline_date_str,
                    default_password="123456 (or your existing portal password)",
                    portal_url="http://172.18.7.91:3055"
                )

                print(f"   ✉️ Sending email to {email}...")
                res = send_html_email(
                    to_email=email,
                    subject=subject,
                    html_body=html_body,
                    attachment_path=None,
                    bypass_safety_lock=True
                )
                print(f"      -> Result for {email}: {'SUCCESS' if res['success'] else 'FAILED: ' + str(res.get('error'))}")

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
            except Exception as user_dispatch_err:
                logger.error(f"Error processing dispatch for {email}: {str(user_dispatch_err)}")
                print(f"      -> ❌ Error for {email}: {str(user_dispatch_err)}")
                continue


        sent_count = len([d for d in dispatch_results if d["status"] == "SENT"])
        already_count = len([d for d in dispatch_results if d["status"] == "ALREADY_SENT"])
        logger.info(f"✅ Reminder check complete for {period_label}: {sent_count} sent, {already_count} already sent.")

        return {
            "period": period_label,
            "dispatched_count": sent_count,
            "already_sent_count": already_count,
            "results": dispatch_results
        }

    finally:
        db.close()


def automated_scheduled_reminder():
    """Triggered automatically by APScheduler cron job."""
    logger.info("⏰ [APScheduler] Waking up to process automated newsletter reminder...")
    try:
        send_timeline_reminder_emails()
    except Exception as e:
        logger.error(f"❌ [APScheduler Error]: {str(e)}")
