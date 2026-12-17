from datetime import date, timedelta
from sqlalchemy import func
from sqlalchemy.orm import Session
from app import models


def _format_cycle_label(start_date: date, end_date: date) -> str:
    """Formats a concise date range label such as 'Dec 1–15' or 'Dec 16–Jan 15'."""
    if start_date.year == end_date.year and start_date.month == end_date.month:
        return f"{start_date.strftime('%b')} {start_date.day}–{end_date.day}"
    return f"{start_date.strftime('%b')} {start_date.day}–{end_date.strftime('%b')} {end_date.day}"


def calculate_period_milestones(start_date: date, end_date: date):
    """
    Calculates the 10-day submission milestones for any newsletter period:
    - Stage 1 (First Half, for full-month periods):
        - Activity range: start_date to 15th
        - Deadline: 25th of the same month (first_half_end + 10 days)
    - Stage 2 (15-day half period or month-end final):
        - Activity range: start_date to end_date
        - Deadline: end_date + 10 days (25th for 1st–15th cycles; 10th of next month for 16th–end cycles)
    """
    total_days = (end_date - start_date).days
    if total_days <= 0:
        total_days = 30

    has_first_half = (start_date.day <= 5) and (total_days >= 20)

    if has_first_half:
        if start_date.year == end_date.year and start_date.month == end_date.month:
            first_half_end = date(start_date.year, start_date.month, 15)
        else:
            mid_days = total_days // 2
            first_half_end = start_date + timedelta(days=mid_days)
        first_half_deadline = first_half_end + timedelta(days=10)
    else:
        first_half_end = None
        first_half_deadline = None

    final_deadline = end_date + timedelta(days=10)
    return has_first_half, first_half_end, first_half_deadline, final_deadline


def check_and_generate_deadline_notifications(db: Session):
    """
    Manages clean, single-cycle in-app deadline reminders aligned with the 10-day submission schedule
    (25th for 1st–15th cycles; 10th of next month for 16th–month-end cycles):

    - Regular Users: Notified only 1 day before deadline (24th / 9th) and on the deadline day (25th / 10th).
    - Group Heads (GH): Notified on the deadline day and the day after (25th–26th / 10th–11th) to review and finalize.
    - Expired notifications and notifications for finalized periods are cleaned up automatically so users
      never accumulate duplicate or outdated alerts.
    """
    today = date.today()

    # 1. Clean up notifications for finalized periods (edit == False) and obsolete GH_MIDPOINT rows
    db.query(models.Notification).filter(
        models.Notification.period_id.in_(
            db.query(models.NewsletterPeriod.id).filter(
                models.NewsletterPeriod.edit == False
            )
        )
    ).delete(synchronize_session=False)

    db.query(models.Notification).filter(
        models.Notification.notification_type == "GH_MIDPOINT"
    ).delete(synchronize_session=False)

    active_periods = (
        db.query(models.NewsletterPeriod)
        .filter(models.NewsletterPeriod.edit == True)
        .order_by(models.NewsletterPeriod.end_date.desc(), models.NewsletterPeriod.id.asc())
        .all()
    )

    desired_keys = set()

    for period in active_periods:
        if not period.start_date or not period.end_date or not period.group_name:
            continue

        # Retroactive creation safeguard (>30 days after end_date)
        if period.created_at and (period.created_at.date() - period.end_date).days > 30 and today >= period.created_at.date():
            continue

        has_first_half, first_half_end, first_half_deadline, final_deadline = calculate_period_milestones(
            period.start_date, period.end_date
        )

        # Determine active 2-day reminder windows
        user_stage_1_active = bool(
            has_first_half
            and first_half_deadline
            and today in (first_half_deadline - timedelta(days=1), first_half_deadline)
        )
        user_stage_2_active = today in (final_deadline - timedelta(days=1), final_deadline)
        gh_active = today in (final_deadline, final_deadline + timedelta(days=1))

        if not user_stage_1_active and not user_stage_2_active and not gh_active:
            continue

        users = db.query(models.User).filter(
            func.lower(func.trim(models.User.group)) == period.group_name.strip().lower()
        ).all()

        cycle_label = _format_cycle_label(period.start_date, period.end_date)

        for user in users:
            role_lower = (user.role or "").strip().lower()
            is_gh = "gh" in role_lower or "group head" in role_lower

            notification_type = None
            title = None
            msg = None

            if is_gh:
                if not gh_active:
                    continue
                notification_type = "GH_FINALIZE"
                title = "Review & Finalize Newsletter"
                msg = (
                    f"Please review the submitted department descriptions and photos "
                    f"for {cycle_label} and finalize the newsletter."
                )
            elif user_stage_2_active:
                notification_type = "USER_FINAL"
                title = "Newsletter Submission Reminder"
                deadline_fmt = final_deadline.strftime("%d-%b")
                if today == final_deadline - timedelta(days=1):
                    msg = (
                        f"Please upload any remaining activity descriptions and photos "
                        f"for {cycle_label} by tomorrow ({deadline_fmt})."
                    )
                else:
                    msg = (
                        f"Please upload any remaining activity descriptions and photos "
                        f"for {cycle_label} today ({deadline_fmt})."
                    )
            elif user_stage_1_active:
                notification_type = "USER_MIDPOINT"
                title = "Newsletter Submission Reminder"
                half_label = _format_cycle_label(period.start_date, first_half_end)
                deadline_fmt = first_half_deadline.strftime("%d-%b")
                if today == first_half_deadline - timedelta(days=1):
                    msg = (
                        f"Please upload any remaining activity descriptions and photos "
                        f"for {half_label} by tomorrow ({deadline_fmt})."
                    )
                else:
                    msg = (
                        f"Please upload any remaining activity descriptions and photos "
                        f"for {half_label} today ({deadline_fmt})."
                    )

            if not notification_type:
                continue

            # Deduplicate per (user, cycle dates, notification_type) so duplicate DB periods never spam the bell
            cycle_dedup_key = (user.id, period.start_date, period.end_date, notification_type)
            if cycle_dedup_key in desired_keys:
                continue
            desired_keys.add(cycle_dedup_key)

            existing = db.query(models.Notification).filter(
                models.Notification.user_id == user.id,
                models.Notification.period_id == period.id,
                models.Notification.notification_type == notification_type,
            ).first()

            if existing:
                if not existing.is_read:
                    if existing.title != title:
                        existing.title = title
                    if existing.message != msg:
                        existing.message = msg
            else:
                notif = models.Notification(
                    user_id=user.id,
                    period_id=period.id,
                    title=title,
                    message=msg,
                    notification_type=notification_type,
                    is_read=False,
                )
                db.add(notif)

    # 2. Remove stale unread notifications that are outside today's active reminder window
    stale_unread = db.query(models.Notification).filter(models.Notification.is_read == False).all()
    for notif in stale_unread:
        if notif.period:
            key = (notif.user_id, notif.period.start_date, notif.period.end_date, notif.notification_type)
            if key not in desired_keys:
                db.delete(notif)
        else:
            db.delete(notif)

    try:
        db.commit()
    except Exception as e:
        db.rollback()
        print(f"Error generating deadline notifications: {e}")
