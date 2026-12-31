from sqlalchemy import Column, Integer, String, Text, Date, DateTime, ForeignKey, Boolean, Float
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import relationship, backref
from sqlalchemy.sql import func
from app.database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    name = Column(String, nullable=False)
    email = Column(String, unique=True, nullable=False, index=True)
    designation = Column(String, nullable=True)
    role = Column(String, nullable=True)
    center = Column(String, nullable=True)
    group = Column(String, nullable=True)
    password = Column(String, nullable=False)
    type = Column(String, nullable=True)

    @property
    def group_name(self) -> str:
        return self.group or ""

    @group_name.setter
    def group_name(self, value: str) -> None:
        self.group = value


class CategoryStage(Base):
    __tablename__ = "category_stage"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    stage_number = Column(Integer, nullable=False, default=0)
    is_active = Column(Boolean, default=True)
    period_id = Column(Integer, ForeignKey("newsletter_periods.id", ondelete="CASCADE"), nullable=True)

    entries = relationship("NewsletterEntry", back_populates="category")
    period = relationship("NewsletterPeriod", backref="custom_categories")

    @property
    def is_custom(self) -> bool:
        return self.period_id is not None

    @property
    def group_name(self) -> str:
        return self.period.group_name if self.period else ""

    @property
    def center(self) -> str:
        return self.period.center if self.period else ""


class NewsletterPeriod(Base):
    __tablename__ = "newsletter_periods"

    id = Column(Integer, primary_key=True, index=True)
    group_name = Column(String(100), nullable=False, index=True)
    title = Column(Text, nullable=False)
    start_date = Column(Date, nullable=False)
    end_date = Column(Date, nullable=False)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    edit = Column(Boolean, default=True)

    entries = relationship("NewsletterEntry", back_populates="period", cascade="all, delete-orphan")
    creator = relationship("User", foreign_keys=[created_by])

    @property
    def creator_name(self) -> str:
        return self.creator.name if self.creator else f"User #{self.created_by}"

    @property
    def center(self) -> str:
        return self.creator.center if self.creator else ""

    @property
    def newsletter_upload(self):
        from sqlalchemy.orm import object_session
        sess = object_session(self)
        if not sess:
            from app.database import SessionLocal
            sess = SessionLocal()
            try:
                return sess.query(NewsletterUpload).filter(
                    NewsletterUpload.start_date == self.start_date,
                    NewsletterUpload.end_date == self.end_date,
                ).first()
            finally:
                sess.close()
        return sess.query(NewsletterUpload).filter(
            NewsletterUpload.start_date == self.start_date,
            NewsletterUpload.end_date == self.end_date,
        ).first()



class NewsletterEntry(Base):
    __tablename__ = "newsletter_entries"

    id = Column(Integer, primary_key=True, index=True)
    period_id = Column(Integer, ForeignKey("newsletter_periods.id"), nullable=False)
    group_name = Column(String(100), nullable=False, index=True)
    category_id = Column(Integer, ForeignKey("category_stage.id"), nullable=False)
    title = Column(Text, nullable=False)
    description = Column(Text)
    display_order = Column(Integer, default=0)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    updated_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    period = relationship("NewsletterPeriod", back_populates="entries")
    category = relationship("CategoryStage", back_populates="entries")
    photos = relationship("EntryPhoto", back_populates="entry", cascade="all, delete-orphan")
    history = relationship("EntryEditHistory", back_populates="entry", cascade="all, delete-orphan")
    creator = relationship("User", foreign_keys=[created_by])
    updater = relationship("User", foreign_keys=[updated_by])

    @property
    def created_by_name(self) -> str:
        return self.creator.name if self.creator else f"User #{self.created_by}"

    @property
    def updated_by_name(self) -> str:
        return self.updater.name if self.updater else f"User #{self.updated_by}"

    @property
    def center(self) -> str:
        c = (self.creator.center if self.creator and self.creator.center else None) or (self.period.center if self.period and self.period.center else None)
        return c.strip() if c else "Main"


class EntryPhoto(Base):
    __tablename__ = "entry_photos"

    id = Column(Integer, primary_key=True, index=True)
    entry_id = Column(Integer, ForeignKey("newsletter_entries.id", ondelete="CASCADE"), nullable=False)
    file_path = Column(String(500), nullable=False)
    original_filename = Column(String(255))
    caption = Column(String(500), nullable=True)
    uploaded_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    display_order = Column(Integer, default=0)
    uploaded_at = Column(DateTime(timezone=True), server_default=func.now())

    entry = relationship("NewsletterEntry", back_populates="photos")


class EntryEditHistory(Base):
    __tablename__ = "entry_edit_history"

    id = Column(Integer, primary_key=True, index=True)
    entry_id = Column(Integer, ForeignKey("newsletter_entries.id", ondelete="CASCADE"), nullable=False)
    edited_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    old_title = Column(Text)
    old_description = Column(Text)
    edited_at = Column(DateTime(timezone=True), server_default=func.now())

    entry = relationship("NewsletterEntry", back_populates="history")


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    period_id = Column(Integer, ForeignKey("newsletter_periods.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(255), nullable=False)
    message = Column(Text, nullable=False)
    notification_type = Column(String(50), nullable=False)  # "USER_DEADLINE", "GH_FINALIZE", "GH_URGENT"
    is_read = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", backref=backref("notifications", cascade="all, delete-orphan", passive_deletes=True))
    period = relationship("NewsletterPeriod")

    @property
    def period_start_date(self):
        return self.period.start_date if self.period else None

    @property
    def period_end_date(self):
        return self.period.end_date if self.period else None


class OTP(Base):
    __tablename__ = "otps"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    email = Column(String(255), nullable=False, index=True)
    otp_code = Column(String(10), nullable=False)
    expires_at = Column(DateTime, nullable=False)
    is_used = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class NewsletterUpload(Base):
    __tablename__ = "newsletter_upload"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    title = Column(String(255), nullable=True)
    start_date = Column(Date, nullable=False, index=True)
    end_date = Column(Date, nullable=False, index=True)
    file_url = Column(String(500), nullable=False)
    file_name = Column(String(255), nullable=False)
    uploaded_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    uploaded_at = Column(DateTime(timezone=True), server_default=func.now())

    uploader = relationship("User", foreign_keys=[uploaded_by])

    @property
    def uploader_name(self) -> str:
        return self.uploader.name if self.uploader else f"User #{self.uploaded_by}"


class EmailNotificationLog(Base):
    __tablename__ = "email_notification_logs"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    period_label = Column(String(150), nullable=False, index=True)
    recipient_email = Column(String(255), nullable=False, index=True)
    recipient_name = Column(String(255), nullable=True)
    recipient_role = Column(String(50), nullable=True)
    status = Column(String(20), nullable=False)  # "SENT" or "FAILED"
    error_message = Column(Text, nullable=True)
    sent_at = Column(DateTime(timezone=True), server_default=func.now())


class EntryPdfMatch(Base):
    __tablename__ = "entry_pdf_matches"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    upload_id = Column(Integer, ForeignKey("newsletter_upload.id", ondelete="CASCADE"), nullable=False, index=True)
    entry_id = Column(Integer, ForeignKey("newsletter_entries.id", ondelete="CASCADE"), nullable=False, index=True)
    status = Column(String(20), nullable=False, default="not_found")  # "included", "possible", "not_found"
    page_no = Column(Integer, nullable=True)
    score = Column(Float, nullable=True)
    matched_at = Column(DateTime(timezone=True), server_default=func.now())


    upload = relationship("NewsletterUpload", backref=backref("matches", cascade="all, delete-orphan", passive_deletes=True))
    entry = relationship("NewsletterEntry", backref=backref("pdf_matches", cascade="all, delete-orphan", passive_deletes=True))


class UserAnalyticsSetting(Base):
    __tablename__ = "user_kpi_cards"

    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, nullable=False)
    setting_key = Column(String(50), primary_key=True, nullable=False)
    value = Column(JSONB, nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)




