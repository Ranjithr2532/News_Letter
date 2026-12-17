import pytest
from datetime import date, datetime
from freezegun import freeze_time
from app import models


def test_half_period_notifications_two_day_window(client, test_user, db_session):
    """
    Tests 1st-15th half period (Dec 1-15 -> deadline Dec 25):
    - On Dec 17 (8 days before deadline): No notification
    - On Dec 24 (1 day before deadline): Notification says "by tomorrow (25-Dec)"
    - On Dec 25 (deadline day): Same notification updates to "today (25-Dec)"
    - On Dec 26 (window ended): Unread notification is cleaned up automatically
    """
    with freeze_time("2026-12-01"):
        period = models.NewsletterPeriod(
            group_name=test_user.group_name,
            title="Dec 1 - Dec 15, 2026",
            start_date=date(2026, 12, 1),
            end_date=date(2026, 12, 15),
            created_by=test_user.id,
            created_at=datetime(2026, 12, 1, 10, 0, 0),
            edit=True,
        )
        db_session.add(period)
        db_session.commit()

    # 1. Early (Dec 17) -> 0 notifications
    with freeze_time("2026-12-17"):
        res = client.get(f"/notifications/?user_id={test_user.id}&unread_only=true")
        assert res.status_code == 200
        assert len(res.json()) == 0

    # 2. One day before deadline (Dec 24)
    with freeze_time("2026-12-24"):
        res = client.get(f"/notifications/?user_id={test_user.id}&unread_only=true")
        assert res.status_code == 200
        notifs = res.json()
        assert len(notifs) == 1
        assert notifs[0]["title"] == "Newsletter Submission Reminder"
        assert "by tomorrow (25-Dec)" in notifs[0]["message"]

    # 3. Deadline day (Dec 25) -> updates in-place, no duplicate
    with freeze_time("2026-12-25"):
        res = client.get(f"/notifications/?user_id={test_user.id}&unread_only=true")
        assert res.status_code == 200
        notifs = res.json()
        assert len(notifs) == 1
        assert "today (25-Dec)" in notifs[0]["message"]

    # 4. After window (Dec 26) -> user unread alert cleared
    with freeze_time("2026-12-26"):
        res = client.get(f"/notifications/?user_id={test_user.id}&unread_only=true")
        assert res.status_code == 200
        assert len(res.json()) == 0


def test_second_half_and_gh_notifications(client, db_session):
    """
    Tests 16th-31st period (Jan 16-31 -> deadline Feb 10) and GH window (Feb 10-11):
    - Regular user receives reminder on Feb 9 ("by tomorrow (10-Feb)") and Feb 10 ("today (10-Feb)")
    - GH receives "Review & Finalize Newsletter" on Feb 10 and Feb 11
    """
    with freeze_time("2026-01-16"):
        user = models.User(
            name="Reg User",
            email="reg@example.com",
            password="pwd",
            role="User",
            group="SMC",
            type="user",
        )
        gh_user = models.User(
            name="GH User",
            email="gh@example.com",
            password="pwd",
            role="GH",
            group="SMC",
            type="user",
        )
        db_session.add_all([user, gh_user])
        db_session.commit()

        period = models.NewsletterPeriod(
            group_name="SMC",
            title="Jan 16 - Jan 31, 2026",
            start_date=date(2026, 1, 16),
            end_date=date(2026, 1, 31),
            created_by=gh_user.id,
            created_at=datetime(2026, 1, 16, 10, 0, 0),
            edit=True,
        )
        db_session.add(period)
        db_session.commit()

    # Feb 9 -> User reminded, GH not yet reminded
    with freeze_time("2026-02-09"):
        notifs_user = client.get(f"/notifications/?user_id={user.id}&unread_only=true").json()
        assert len(notifs_user) == 1
        assert "by tomorrow (10-Feb)" in notifs_user[0]["message"]

        notifs_gh = client.get(f"/notifications/?user_id={gh_user.id}&unread_only=true").json()
        assert len(notifs_gh) == 0

    # Feb 10 -> Both User and GH notified
    with freeze_time("2026-02-10"):
        notifs_user = client.get(f"/notifications/?user_id={user.id}&unread_only=true").json()
        assert len(notifs_user) == 1
        assert "today (10-Feb)" in notifs_user[0]["message"]

        notifs_gh = client.get(f"/notifications/?user_id={gh_user.id}&unread_only=true").json()
        assert len(notifs_gh) == 1
        assert notifs_gh[0]["title"] == "Review & Finalize Newsletter"
        assert "finalize the newsletter" in notifs_gh[0]["message"]

    # Feb 11 -> GH still notified
    with freeze_time("2026-02-11"):
        notifs_gh = client.get(f"/notifications/?user_id={gh_user.id}&unread_only=true").json()
        assert len(notifs_gh) == 1
