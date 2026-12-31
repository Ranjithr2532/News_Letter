import os
import io
import re
import html
import unicodedata
import calendar
from datetime import date, datetime, timedelta, timezone
from typing import List, Optional, Tuple

from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, Form
from fastapi.responses import Response

from sqlalchemy import case, extract, func, or_
from sqlalchemy.orm import Session, aliased
from PIL import Image
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor

from app.database import get_db
from app.security import can_finalize_or_reopen, get_current_user, is_admin_or_editor, is_ch
from app import models, schemas
from app.services import minio_service

router = APIRouter()


def sanitize_header_filename(name: str) -> str:
    """Sanitizes text so it is safe to use in HTTP Content-Disposition headers (Latin-1 / ASCII safe)."""
    if not name:
        return "newsletter"
    name = (
        str(name)
        .replace('\u2014', '-')
        .replace('\u2013', '-')
        .replace('\u2015', '-')
        .replace('\u2018', "'")
        .replace('\u2019', "'")
        .replace('\u201c', '"')
        .replace('\u201d', '"')
        .replace(' ', '_')
    )
    name = unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode('ascii')
    name = re.sub(r'[^\w\-.]', '_', name)
    return re.sub(r'_+', '_', name).strip('_') or "newsletter"


@router.post("/", response_model=schemas.PeriodRead)
def create_period(
    payload: schemas.PeriodCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    existing = (
        db.query(models.NewsletterPeriod)
        .filter(
            models.NewsletterPeriod.group_name == payload.group_name,
            models.NewsletterPeriod.start_date == payload.start_date,
            models.NewsletterPeriod.end_date == payload.end_date,
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=400,
            detail="A newsletter period for this date range already exists in your group.",
        )

    period = models.NewsletterPeriod(**payload.model_dump())
    db.add(period)
    db.commit()
    db.refresh(period)
    return period


@router.get("/", response_model=List[schemas.PeriodRead])
def list_periods(
    group_name: Optional[str] = None,
    center: Optional[str] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    year: Optional[int] = None,
    month: Optional[int] = None,
    months: Optional[float] = None,
    from_year: Optional[int] = None,
    to_year: Optional[int] = None,
    all_years: Optional[bool] = False,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    query = db.query(models.NewsletterPeriod)

    # Filter by center if provided (for CH role)
    if center is not None and center.strip() != "":
        query = query.join(models.User, models.NewsletterPeriod.created_by == models.User.id).filter(
            models.User.center == center
        )
        # If CH also selected a specific group
        if group_name and group_name.strip().lower() not in ("all", "all groups", "", "undefined", "null"):
            query = query.filter(models.NewsletterPeriod.group_name == group_name)
    elif group_name and group_name.strip().lower() not in ("all", "all groups", "", "undefined", "null"):
        query = query.filter(models.NewsletterPeriod.group_name == group_name)

    if start_date and end_date:
        query = query.filter(
            models.NewsletterPeriod.start_date >= start_date,
            models.NewsletterPeriod.end_date <= end_date,
        )
    elif from_year is not None or to_year is not None:
        if from_year is not None and to_year is not None:
            min_y = min(from_year, to_year)
            max_y = max(from_year, to_year)
            query = query.filter(
                extract('year', models.NewsletterPeriod.start_date) >= min_y,
                extract('year', models.NewsletterPeriod.start_date) <= max_y,
            )
        elif from_year is not None:
            query = query.filter(extract('year', models.NewsletterPeriod.start_date) >= from_year)
        elif to_year is not None:
            query = query.filter(extract('year', models.NewsletterPeriod.start_date) <= to_year)

        if month is not None:
            query = query.filter(extract('month', models.NewsletterPeriod.start_date) == month)
    elif year is not None:
        query = query.filter(extract('year', models.NewsletterPeriod.start_date) == year)
        if month is not None:
            query = query.filter(extract('month', models.NewsletterPeriod.start_date) == month)
    elif month is not None:
        query = query.filter(extract('month', models.NewsletterPeriod.start_date) == month)

    if months is not None and months > 0:
        cutoff = date.today() - timedelta(days=int(months * 30))
        query = query.filter(models.NewsletterPeriod.start_date >= cutoff)

    # Default to current year ONLY if no filter was provided
    if year is None and month is None and months is None and from_year is None and to_year is None and start_date is None and end_date is None and not all_years:
        query = query.filter(extract('year', models.NewsletterPeriod.start_date) == date.today().year)

    return query.order_by(models.NewsletterPeriod.start_date.asc()).all()


@router.get("/years/", response_model=List[int])
def list_period_years(
    group_name: Optional[str] = None,
    center: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    query = db.query(extract('year', models.NewsletterPeriod.start_date))

    if center is not None and center.strip() != "":
        query = query.join(models.User, models.NewsletterPeriod.created_by == models.User.id).filter(
            models.User.center == center
        )
        if group_name and group_name.strip().lower() not in ("all", "all groups", "", "undefined", "null"):
            query = query.filter(models.NewsletterPeriod.group_name == group_name)
    elif group_name and group_name.strip().lower() not in ("all", "all groups", "", "undefined", "null"):
        query = query.filter(models.NewsletterPeriod.group_name == group_name)

    results = query.distinct().all()
    years = sorted([int(r[0]) for r in results if r[0] is not None], reverse=True)
    return years


def _resolve_analytics_scope(current_user: models.User):
    """Returns (scope_role, forced_center, forced_group) strictly enforcing JWT user scope."""
    if is_admin_or_editor(current_user):
        return "editor", None, None
    user_center = (current_user.center or "").strip() or None
    if is_ch(current_user):
        return "ch", user_center or "", None
    user_group = (getattr(current_user, "group_name", None) or current_user.group or "").strip()
    return "department", user_center, user_group


@router.get("/analytics/summary")
def get_analytics_summary(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """Returns aggregated year/centre/department/category/month counts strictly scoped to the logged-in user's role."""
    scope_role, forced_center, forced_group = _resolve_analytics_scope(current_user)

    if scope_role == "ch" and not forced_center:
        return {"scope_role": scope_role, "scope_center": None, "scope_group": None, "records": []}
    if scope_role == "department" and not forced_group:
        return {"scope_role": scope_role, "scope_center": forced_center, "scope_group": None, "records": []}

    photo_counts_sq = (
        db.query(
            models.EntryPhoto.entry_id.label("entry_id"),
            func.count(models.EntryPhoto.id).label("photo_count"),
        )
        .group_by(models.EntryPhoto.entry_id)
        .subquery()
    )

    EntryCreator = aliased(models.User)
    PeriodCreator = aliased(models.User)

    center_expr = func.coalesce(
        func.nullif(func.trim(EntryCreator.center), ""),
        func.nullif(func.trim(PeriodCreator.center), ""),
        "Main",
    )
    dept_expr = func.coalesce(
        func.nullif(func.trim(models.NewsletterEntry.group_name), ""),
        func.nullif(func.trim(models.NewsletterPeriod.group_name), ""),
        "General",
    )
    cat_expr = func.coalesce(
        func.nullif(func.trim(models.CategoryStage.name), ""),
        "Other Activities",
    )
    year_expr = extract("year", models.NewsletterPeriod.start_date)
    month_expr = extract("month", models.NewsletterPeriod.start_date)
    half_expr = case((extract("day", models.NewsletterPeriod.start_date) <= 15, 1), else_=2)

    query = (
        db.query(
            year_expr.label("year"),
            month_expr.label("month_num"),
            half_expr.label("half"),
            center_expr.label("center"),
            dept_expr.label("group_name"),
            cat_expr.label("category"),
            func.count(models.NewsletterEntry.id).label("entries"),
            func.coalesce(func.sum(func.coalesce(photo_counts_sq.c.photo_count, 0)), 0).label("photos"),
        )
        .join(models.NewsletterPeriod, models.NewsletterEntry.period_id == models.NewsletterPeriod.id)
        .outerjoin(models.CategoryStage, models.NewsletterEntry.category_id == models.CategoryStage.id)
        .outerjoin(EntryCreator, models.NewsletterEntry.created_by == EntryCreator.id)
        .outerjoin(PeriodCreator, models.NewsletterPeriod.created_by == PeriodCreator.id)
        .outerjoin(photo_counts_sq, photo_counts_sq.c.entry_id == models.NewsletterEntry.id)
    )

    if scope_role == "ch":
        query = query.filter(func.lower(center_expr) == forced_center.lower())
    elif scope_role == "department":
        query = query.filter(func.lower(dept_expr) == forced_group.lower())

    rows = (
        query.group_by(year_expr, month_expr, half_expr, center_expr, dept_expr, cat_expr)
        .order_by(year_expr.asc(), month_expr.asc(), half_expr.asc())
        .all()
    )

    records = []
    for row in rows:
        if row.year is None or row.month_num is None:
            continue
        yr_int = int(row.year)
        mo_int = int(row.month_num)
        records.append({
            "year": str(yr_int),
            "month_num": mo_int,
            "month": calendar.month_abbr[mo_int] if 1 <= mo_int <= 12 else str(mo_int),
            "half": int(row.half or 1),
            "center": row.center or "Main",
            "dept": row.group_name or "General",
            "category": row.category or "Other Activities",
            "entries": int(row.entries or 0),
            "photos": int(row.photos or 0),
        })

    # Standard active categories (for coverage KPI and spotting 0-entry categories)
    std_cats_rows = (
        db.query(models.CategoryStage.name)
        .filter(models.CategoryStage.is_active == True, models.CategoryStage.period_id == None)
        .order_by(models.CategoryStage.stage_number.asc(), models.CategoryStage.id.asc())
        .all()
    )
    all_categories = []
    seen_cats = set()
    for c_row in std_cats_rows:
        c_name = (c_row[0] or "").strip()
        if c_name and c_name.upper() not in seen_cats:
            seen_cats.add(c_name.upper())
            all_categories.append(c_name)

    # Active departments within the user's scope (for spotting missing / 0-entry departments)
    dept_query = db.query(func.trim(models.User.group)).filter(
        models.User.group.isnot(None),
        func.trim(models.User.group) != "",
    )
    if scope_role == "ch":
        dept_query = dept_query.filter(func.lower(func.trim(models.User.center)) == forced_center.lower())
    elif scope_role == "department":
        dept_query = dept_query.filter(func.lower(func.trim(models.User.group)) == forced_group.lower())
    scope_departments = sorted({d[0].strip() for d in dept_query.distinct().all() if d[0] and d[0].strip()})

    return {
        "scope_role": scope_role,
        "scope_center": forced_center,
        "scope_group": forced_group,
        "all_categories": all_categories,
        "scope_departments": scope_departments,
        "records": records,
    }


@router.get("/{period_id}", response_model=schemas.PeriodRead)
def get_period(
    period_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    period = db.query(models.NewsletterPeriod).filter(models.NewsletterPeriod.id == period_id).first()
    if not period:
        raise HTTPException(status_code=404, detail="Period not found")
    return period


@router.put("/{period_id}", response_model=schemas.PeriodRead)
def update_period(
    period_id: int,
    payload: schemas.PeriodUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    if not can_finalize_or_reopen(current_user):
        raise HTTPException(status_code=403, detail="You do not have permission to update newsletter periods.")

    period = db.query(models.NewsletterPeriod).filter(models.NewsletterPeriod.id == period_id).first()
    if not period:
        raise HTTPException(status_code=404, detail="Period not found")

    update_data = payload.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(period, key, value)

    db.commit()
    db.refresh(period)
    return period


@router.post("/{period_id}/finalize", response_model=schemas.PeriodRead)
def finalize_period(
    period_id: int,
    user_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    period = db.query(models.NewsletterPeriod).filter(models.NewsletterPeriod.id == period_id).first()
    if not period:
        raise HTTPException(status_code=404, detail="Period not found")

    if not can_finalize_or_reopen(current_user):
        raise HTTPException(status_code=403, detail="Only Group Heads, Centre Heads, and Editors have permission to finalize newsletter periods.")

    entry_count = (
        db.query(models.NewsletterEntry)
        .filter(models.NewsletterEntry.period_id == period_id)
        .count()
    )
    if entry_count == 0:
        raise HTTPException(
            status_code=400,
            detail="You have not filled any data in any category for this period, so it cannot be finalized. Please add at least 1 entry first.",
        )

    period.edit = False
    db.commit()
    db.refresh(period)
    return period


@router.post("/{period_id}/reopen", response_model=schemas.PeriodRead)
def reopen_period(
    period_id: int,
    user_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    period = db.query(models.NewsletterPeriod).filter(models.NewsletterPeriod.id == period_id).first()
    if not period:
        raise HTTPException(status_code=404, detail="Period not found")

    if not can_finalize_or_reopen(current_user):
        raise HTTPException(status_code=403, detail="Only Group Heads, Centre Heads, and Editors have permission to re-open newsletter periods.")

    period.edit = True
    db.commit()
    db.refresh(period)
    return period


@router.delete("/{period_id}")
def delete_period(
    period_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    if not is_admin_or_editor(current_user):
        raise HTTPException(status_code=403, detail="Only Admins or Editors can delete newsletter periods.")

    period = db.query(models.NewsletterPeriod).filter(models.NewsletterPeriod.id == period_id).first()
    if not period:
        raise HTTPException(status_code=404, detail="Period not found")
    db.delete(period)
    db.commit()
    return {"detail": "Period deleted"}


DOC_FONT_NAME = "Times New Roman"
DOC_TEXT_COLOR = RGBColor(0, 0, 0)


def _set_run_font(run, size_pt: float = 12, bold: Optional[bool] = None, italic: Optional[bool] = None):
    """Applies Times New Roman font and uniform black color across all Word font slots."""
    run.font.name = DOC_FONT_NAME
    run.font.size = Pt(size_pt)
    run.font.color.rgb = DOC_TEXT_COLOR
    if bold is not None:
        run.bold = bold
    if italic is not None:
        run.italic = italic
    r_pr = run._element.get_or_add_rPr()
    r_fonts = r_pr.get_or_add_rFonts()
    for attr in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
        r_fonts.set(qn(attr), DOC_FONT_NAME)


def _init_newsletter_doc(header_title: str) -> Document:
    """Creates a clean Word document using Times New Roman, single black color, and uniform margins."""
    doc = Document()

    for style_name in ("Normal", "Header"):
        if style_name in doc.styles:
            st = doc.styles[style_name]
            st.font.name = DOC_FONT_NAME
            st.font.size = Pt(12 if style_name == "Normal" else 10)
            st.font.color.rgb = DOC_TEXT_COLOR
            r_pr = st.element.get_or_add_rPr()
            r_fonts = r_pr.get_or_add_rFonts()
            for attr in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
                r_fonts.set(qn(attr), DOC_FONT_NAME)

    section = doc.sections[0]
    section.top_margin = Inches(0.8)
    section.bottom_margin = Inches(0.8)
    section.left_margin = Inches(0.85)
    section.right_margin = Inches(0.85)

    header = section.header
    header_p = header.paragraphs[0]
    header_p.clear()
    header_p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    header_run = header_p.add_run(header_title)
    _set_run_font(header_run, size_pt=10)

    return doc


def _append_entry_to_doc(doc: Document, entry, number_str: str):
    clean_title = re.sub(r"[ \t]+", " ", (entry.title or "").strip())
    entry_p = doc.add_paragraph()
    entry_p.paragraph_format.left_indent = Inches(0.25)
    entry_p.paragraph_format.space_before = Pt(6)
    entry_p.paragraph_format.space_after = Pt(4)
    entry_p.paragraph_format.keep_with_next = True
    entry_run = entry_p.add_run(f"{number_str} {clean_title}")
    _set_run_font(entry_run, size_pt=12, bold=True)

    if entry.description:
        desc_lines = [
            re.sub(r"[ \t]+", " ", line).strip()
            for line in entry.description.splitlines()
        ]
        desc_lines = [line for line in desc_lines if line]
        for idx, line in enumerate(desc_lines):
            desc_p = doc.add_paragraph()
            desc_p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
            desc_p.paragraph_format.left_indent = Inches(0.45)
            desc_p.paragraph_format.line_spacing = 1.15
            desc_p.paragraph_format.space_before = Pt(0)
            desc_p.paragraph_format.space_after = Pt(6 if idx == len(desc_lines) - 1 else 4)
            desc_run = desc_p.add_run(line)
            _set_run_font(desc_run, size_pt=12)

    for photo in getattr(entry, "photos", []):
        if not photo.file_path:
            continue

        img_bytes = minio_service.get_file_bytes(photo.file_path)

        if img_bytes:
            try:
                has_caption = bool(getattr(photo, "caption", None) and photo.caption.strip())
                img_p = doc.add_paragraph()
                img_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                img_p.paragraph_format.space_before = Pt(4)
                img_p.paragraph_format.space_after = Pt(2 if has_caption else 8)
                if has_caption:
                    img_p.paragraph_format.keep_with_next = True

                # Preserve 100% of original image without any cropping
                max_w_in, max_h_in = 5.0, 4.0

                with Image.open(io.BytesIO(img_bytes)) as img:
                    if img.mode in ("RGBA", "P"):
                        img = img.convert("RGB")
                    w, h = img.size
                    if w > 0 and h > 0:
                        aspect = w / h
                        if aspect >= (max_w_in / max_h_in):
                            final_w_in = max_w_in
                            final_h_in = round(max_w_in / aspect, 2)
                        else:
                            final_h_in = max_h_in
                            final_w_in = round(max_h_in * aspect, 2)

                        img_buf = io.BytesIO()
                        img.save(img_buf, format="JPEG", quality=95)
                        img_buf.seek(0)
                        img_p.add_run().add_picture(img_buf, width=Inches(final_w_in), height=Inches(final_h_in))
                        if has_caption:
                            caption_p = doc.add_paragraph()
                            caption_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                            caption_p.paragraph_format.space_before = Pt(2)
                            caption_p.paragraph_format.space_after = Pt(8)
                            cap_run = caption_p.add_run(f"Figure: {photo.caption.strip()}")
                            _set_run_font(cap_run, size_pt=10, italic=True)
            except Exception as e:
                print(f"Error inserting picture {photo.file_path}: {e}")


def _populate_categories_into_doc(doc: Document, cat_items: list, empty_message: str):
    """Renders numbered categories and entries cleanly into the initialized Word document."""
    cat_counter = 1
    total_entries_count = 0

    for cat_item in cat_items:
        cat_name = cat_item.get("category_name", "General Activities")
        entries = cat_item.get("entries", [])
        if not entries:
            continue

        cat_p = doc.add_paragraph()
        cat_p.paragraph_format.left_indent = Inches(0)
        cat_p.paragraph_format.space_before = Pt(4 if cat_counter == 1 else 14)
        cat_p.paragraph_format.space_after = Pt(6)
        cat_p.paragraph_format.keep_with_next = True
        cat_run = cat_p.add_run(f"{cat_counter}. {cat_name.strip().upper()}")
        _set_run_font(cat_run, size_pt=13, bold=True)

        entry_sub_counter = 1
        for entry in entries:
            _append_entry_to_doc(doc, entry, f"{cat_counter}.{entry_sub_counter}")
            entry_sub_counter += 1
            total_entries_count += 1

        cat_counter += 1

    if total_entries_count == 0:
        empty_p = doc.add_paragraph()
        empty_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        empty_run = empty_p.add_run(empty_message)
        _set_run_font(empty_run, size_pt=12, italic=True)


def build_newsletter_docx(period_title: str, categories_data_or_entries: list) -> Document:
    doc = _init_newsletter_doc(period_title)

    # Determine input format
    if categories_data_or_entries and isinstance(categories_data_or_entries[0], dict):
        cat_items = categories_data_or_entries
    elif categories_data_or_entries and isinstance(categories_data_or_entries[0], tuple):
        cat_items = [
            {"category_name": t[0].name if hasattr(t[0], "name") else str(t[0]), "entries": t[1]}
            for t in categories_data_or_entries
        ]
    else:
        # Group flat entries by category
        grouped = {}
        for entry in categories_data_or_entries:
            c_name = entry.category.name if (hasattr(entry, "category") and entry.category) else "General Activities"
            if c_name not in grouped:
                grouped[c_name] = []
            grouped[c_name].append(entry)
        cat_items = [{"category_name": k, "entries": v} for k, v in grouped.items()]

    _populate_categories_into_doc(
        doc,
        cat_items,
        "No newsletter activity entries recorded for this period.",
    )
    return doc


def build_combined_center_docx(
    center_name: str,
    period_label: str,
    categories_data: list,
    is_all_centers: bool = False,
    group_name: Optional[str] = None,
    category_name: Optional[str] = None,
) -> Document:
    # Determine header & main title text
    cat_suffix = f" - {category_name.upper()}" if category_name and category_name.strip().lower() not in ("all", "all categories", "undefined", "null", "") else ""
    if group_name and not is_all_centers:
        title_text = f"The Science of Making - {center_name} ({group_name}){cat_suffix} - Event Details from {period_label}"
    elif group_name:
        title_text = f"The Science of Making - {group_name}{cat_suffix} - Event Details from {period_label}"
    elif is_all_centers:
        title_text = f"The Science of Making{cat_suffix} - Event Details from {period_label}"
    else:
        title_text = f"The Science of Making - {center_name}{cat_suffix} - Event Details from {period_label}"

    doc = _init_newsletter_doc(title_text)

    # Backward compatibility if dict passed
    if isinstance(categories_data, dict):
        cat_items = []
        for k, v in categories_data.items():
            if isinstance(v, dict) and "entries" in v:
                cat_items.append({"category_name": k, "entries": v["entries"]})
            elif isinstance(v, list):
                cat_items.append({"category_name": k, "entries": v})
        categories_data = cat_items

    _populate_categories_into_doc(
        doc,
        categories_data,
        "No newsletter activity entries recorded for this selection.",
    )
    return doc


def _pdf_safe_text(text: str) -> str:
    """Normalizes common Unicode punctuation and XML-escapes text for ReportLab Paragraphs."""
    if not text:
        return ""
    s = unicodedata.normalize("NFKC", str(text))
    replacements = {
        "\u2013": "-", "\u2014": "-", "\u2212": "-",
        "\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"',
        "\u2022": "-", "\u00a0": " ", "\u2026": "...",
    }
    for bad, good in replacements.items():
        s = s.replace(bad, good)
    # Strip control characters that break XML parsing
    s = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", s)
    return html.escape(s)


def build_combined_newsletter_pdf(
    center_name: str,
    period_label: str,
    categories_data: list,
    is_all_centers: bool = False,
    group_name: Optional[str] = None,
    category_name: Optional[str] = None,
) -> bytes:
    """Builds a clean A4 PDF report mirroring build_combined_center_docx using ReportLab."""
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.units import inch
    from reportlab.lib import colors
    from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.platypus import (
        SimpleDocTemplate,
        Paragraph,
        Spacer,
        Image as RLImage,
        HRFlowable,
        KeepTogether,
    )

    cat_suffix = (
        f" - {category_name.upper()}"
        if category_name and category_name.strip().lower() not in ("all", "all categories", "undefined", "null", "")
        else ""
    )
    if group_name and not is_all_centers:
        title_text = f"The Science of Making - {center_name} ({group_name}){cat_suffix} - Event Details from {period_label}"
    elif group_name:
        title_text = f"The Science of Making - {group_name}{cat_suffix} - Event Details from {period_label}"
    elif is_all_centers:
        title_text = f"The Science of Making{cat_suffix} - Event Details from {period_label}"
    else:
        title_text = f"The Science of Making - {center_name}{cat_suffix} - Event Details from {period_label}"

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=0.65 * inch,
        rightMargin=0.65 * inch,
        topMargin=0.65 * inch,
        bottomMargin=0.65 * inch,
        title=title_text,
        author="CMTI Newsletter Portal",
    )

    def _draw_footer(canvas, doc_obj):
        canvas.saveState()
        canvas.setFont("Helvetica", 9)
        canvas.setFillColor(colors.HexColor("#64748b"))
        canvas.drawString(0.65 * inch, 0.35 * inch, "The Science of Making - CMTI Newsletter")
        canvas.drawRightString(A4[0] - 0.65 * inch, 0.35 * inch, f"Page {doc_obj.page}")
        canvas.restoreState()

    title_style = ParagraphStyle(
        "NewsletterTitle",
        fontName="Helvetica-Bold",
        fontSize=15,
        leading=20,
        alignment=TA_CENTER,
        textColor=colors.HexColor("#0f172a"),
        spaceAfter=6,
    )
    cat_style = ParagraphStyle(
        "CategoryHeading",
        fontName="Helvetica-Bold",
        fontSize=12.5,
        leading=16,
        alignment=TA_LEFT,
        textColor=colors.HexColor("#1e3a8a"),
        spaceBefore=12,
        spaceAfter=5,
        keepWithNext=True,
    )
    entry_title_style = ParagraphStyle(
        "EntryTitle",
        fontName="Helvetica-Bold",
        fontSize=11,
        leading=15,
        leftIndent=14,
        alignment=TA_LEFT,
        textColor=colors.HexColor("#0f172a"),
        spaceBefore=6,
        spaceAfter=3,
        keepWithNext=True,
    )
    desc_style = ParagraphStyle(
        "EntryDesc",
        fontName="Helvetica",
        fontSize=10.5,
        leading=14.5,
        leftIndent=26,
        alignment=TA_JUSTIFY,
        textColor=colors.HexColor("#1e293b"),
        spaceAfter=4,
    )
    caption_style = ParagraphStyle(
        "PhotoCaption",
        fontName="Helvetica-Oblique",
        fontSize=9,
        leading=12,
        alignment=TA_CENTER,
        textColor=colors.HexColor("#475569"),
        spaceBefore=3,
        spaceAfter=8,
    )
    empty_style = ParagraphStyle(
        "EmptyText",
        fontName="Helvetica-Oblique",
        fontSize=11,
        alignment=TA_CENTER,
        textColor=colors.HexColor("#64748b"),
        spaceBefore=24,
    )

    story = [
        Paragraph(_pdf_safe_text(title_text), title_style),
        HRFlowable(width="100%", thickness=1.2, color=colors.HexColor("#1d4ed8"), spaceBefore=2, spaceAfter=12),
    ]

    cat_counter = 1
    total_entries_count = 0

    for cat_item in categories_data:
        cat_name = cat_item.get("category_name", "General Activities")
        entries = cat_item.get("entries", [])
        if not entries:
            continue

        story.append(Paragraph(_pdf_safe_text(f"{cat_counter}. {cat_name.strip().upper()}"), cat_style))

        entry_sub_counter = 1
        for entry in entries:
            clean_title = (entry.title or "").strip()
            story.append(Paragraph(_pdf_safe_text(f"{cat_counter}.{entry_sub_counter} {clean_title}"), entry_title_style))

            if entry.description:
                desc_lines = [
                    re.sub(r"[ \t]+", " ", line).strip()
                    for line in entry.description.splitlines()
                ]
                for line in desc_lines:
                    if line:
                        story.append(Paragraph(_pdf_safe_text(line), desc_style))

            for photo in getattr(entry, "photos", []):
                if not photo.file_path:
                    continue
                img_bytes = minio_service.get_file_bytes(photo.file_path)
                if not img_bytes:
                    continue
                try:
                    max_w_in, max_h_in = 5.0, 3.8
                    with Image.open(io.BytesIO(img_bytes)) as img:
                        if img.mode in ("RGBA", "P"):
                            img = img.convert("RGB")
                        w, h = img.size
                        if w <= 0 or h <= 0:
                            continue
                        aspect = w / h
                        if aspect >= (max_w_in / max_h_in):
                            final_w_in = max_w_in
                            final_h_in = max_w_in / aspect
                        else:
                            final_h_in = max_h_in
                            final_w_in = max_h_in * aspect

                        img_buf = io.BytesIO()
                        img.save(img_buf, format="JPEG", quality=90)
                        img_buf.seek(0)

                        rl_img = RLImage(img_buf, width=final_w_in * inch, height=final_h_in * inch)
                        rl_img.hAlign = "CENTER"
                        has_caption = bool(getattr(photo, "caption", None) and photo.caption.strip())
                        if has_caption:
                            cap_p = Paragraph(_pdf_safe_text(f"Figure: {photo.caption.strip()}"), caption_style)
                            story.append(KeepTogether([Spacer(1, 4), rl_img, cap_p]))
                        else:
                            story.append(Spacer(1, 4))
                            story.append(rl_img)
                            story.append(Spacer(1, 6))
                except Exception as e:
                    print(f"Error inserting PDF picture {photo.file_path}: {e}")

            entry_sub_counter += 1
            total_entries_count += 1

        cat_counter += 1

    if total_entries_count == 0:
        story.append(Paragraph("No newsletter activity entries recorded for this selection.", empty_style))

    doc.build(story, onFirstPage=_draw_footer, onLaterPages=_draw_footer)
    buffer.seek(0)
    return buffer.getvalue()


def _collect_combined_export_data(
    center: Optional[str],
    group_name: Optional[str],
    start_date: Optional[date],
    end_date: Optional[date],
    year: Optional[int],
    month: Optional[int],
    years: Optional[str],
    months: Optional[str],
    from_year: Optional[int],
    to_year: Optional[int],
    all_years: Optional[bool],
    half: Optional[int],
    category: Optional[str],
    category_in: Optional[List[str]],
    category_id: Optional[int],
    db: Session,
    current_user: models.User,
):
    """Shared role-scoped query & grouping helper for both DOCX and PDF combined exports."""
    scope_role, forced_center, forced_group = _resolve_analytics_scope(current_user)

    req_center = None if (center is None or center.strip().lower() in ("all", "all centers", "", "undefined", "null")) else center.strip()
    req_group = None if (group_name is None or group_name.strip().lower() in ("all", "all departments", "all groups", "", "undefined", "null")) else group_name.strip()

    if scope_role == "ch":
        if not forced_center:
            raise HTTPException(status_code=403, detail="Your account is missing a Centre assignment.")
        if req_center and req_center.lower() != forced_center.lower():
            raise HTTPException(status_code=403, detail="Access denied for another Centre's data.")
        req_center = forced_center
    elif scope_role == "department":
        if not forced_group:
            raise HTTPException(status_code=403, detail="Your account is missing a Department assignment.")
        if req_center and forced_center and req_center.lower() != forced_center.lower():
            raise HTTPException(status_code=403, detail="Access denied for another Centre's data.")
        if req_group and req_group.lower() != forced_group.lower():
            raise HTTPException(status_code=403, detail="Access denied for another Department's data.")
        req_group = forced_group
        req_center = None

    is_all = req_center is None
    is_all_groups = req_group is None
    center = req_center
    group_name = req_group

    query = (
        db.query(models.NewsletterPeriod)
        .join(models.User, models.NewsletterPeriod.created_by == models.User.id)
    )
    if not is_all:
        query = query.filter(func.lower(func.trim(models.User.center)) == center.strip().lower())
    if not is_all_groups:
        query = query.filter(func.lower(func.trim(models.NewsletterPeriod.group_name)) == group_name.strip().lower())

    year_ints = []
    if years:
        for part in years.split(","):
            part = part.strip()
            if part.isdigit():
                year_ints.append(int(part))

    month_ints = []
    if months:
        for part in months.split(","):
            part = part.strip()
            if part.isdigit():
                mo_val = int(part)
                if 1 <= mo_val <= 12:
                    month_ints.append(mo_val)

    if start_date and end_date:
        query = query.filter(
            models.NewsletterPeriod.start_date >= start_date,
            models.NewsletterPeriod.end_date <= end_date,
        )
    elif year_ints:
        query = query.filter(extract('year', models.NewsletterPeriod.start_date).in_(year_ints))
        if month_ints:
            query = query.filter(extract('month', models.NewsletterPeriod.start_date).in_(month_ints))
        elif month:
            query = query.filter(extract('month', models.NewsletterPeriod.start_date) == month)
    elif from_year is not None or to_year is not None:
        if from_year is not None and to_year is not None:
            min_y = min(from_year, to_year)
            max_y = max(from_year, to_year)
            query = query.filter(
                extract('year', models.NewsletterPeriod.start_date) >= min_y,
                extract('year', models.NewsletterPeriod.start_date) <= max_y,
            )
        elif from_year is not None:
            query = query.filter(extract('year', models.NewsletterPeriod.start_date) >= from_year)
        elif to_year is not None:
            query = query.filter(extract('year', models.NewsletterPeriod.start_date) <= to_year)

        if month_ints:
            query = query.filter(extract('month', models.NewsletterPeriod.start_date).in_(month_ints))
        elif month:
            query = query.filter(extract('month', models.NewsletterPeriod.start_date) == month)
    elif year:
        query = query.filter(extract('year', models.NewsletterPeriod.start_date) == year)
        if month_ints:
            query = query.filter(extract('month', models.NewsletterPeriod.start_date).in_(month_ints))
        elif month:
            query = query.filter(extract('month', models.NewsletterPeriod.start_date) == month)
    elif all_years:
        if month_ints:
            query = query.filter(extract('month', models.NewsletterPeriod.start_date).in_(month_ints))
        elif month:
            query = query.filter(extract('month', models.NewsletterPeriod.start_date) == month)
    elif month_ints:
        query = query.filter(extract('month', models.NewsletterPeriod.start_date).in_(month_ints))
    elif month:
        query = query.filter(extract('month', models.NewsletterPeriod.start_date) == month)

    if half in (1, 2):
        if half == 1:
            query = query.filter(extract('day', models.NewsletterPeriod.start_date) <= 15)
        else:
            query = query.filter(extract('day', models.NewsletterPeriod.start_date) > 15)

    periods = query.order_by(models.User.center.asc(), models.NewsletterPeriod.group_name.asc(), models.NewsletterPeriod.start_date.asc()).all()
    if not periods:
        raise HTTPException(status_code=404, detail="No data found for this selection.")

    period_ids = [p.id for p in periods]

    req_cat = category.strip() if category else None
    if req_cat and req_cat.lower() in ("all", "all categories", "undefined", "null", ""):
        req_cat = None

    req_cats_norm = set()
    if category_in:
        for raw_c in category_in:
            cleaned = (raw_c or "").strip()
            if cleaned and cleaned.lower() not in ("all", "all categories", "undefined", "null", ""):
                low = cleaned.lower()
                req_cats_norm.add(low)
                req_cats_norm.add(low.replace('&', 'and'))
                req_cats_norm.add(low.replace('and', '&'))

    if category_id:
        cat_query = db.query(models.CategoryStage).filter(
            models.CategoryStage.is_active == True,
            models.CategoryStage.id == category_id,
        )
    elif req_cats_norm:
        cat_query = db.query(models.CategoryStage).filter(
            models.CategoryStage.is_active == True,
            func.lower(func.trim(models.CategoryStage.name)).in_(list(req_cats_norm)),
        )
    elif req_cat:
        cat_query = db.query(models.CategoryStage).filter(
            models.CategoryStage.is_active == True,
            (
                (func.lower(models.CategoryStage.name) == req_cat.lower()) |
                (func.lower(models.CategoryStage.name) == req_cat.lower().replace('&', 'and')) |
                (func.lower(models.CategoryStage.name) == req_cat.lower().replace('and', '&'))
            ),
        )
    else:
        cat_query = db.query(models.CategoryStage).filter(
            models.CategoryStage.is_active == True,
            (models.CategoryStage.period_id == None) | (models.CategoryStage.period_id.in_(period_ids)),
        )

    categories = (
        cat_query
        .order_by(models.CategoryStage.stage_number.asc(), models.CategoryStage.id.asc())
        .all()
    )

    seen_cat_names = set()
    categories_data = []
    total_entries_count = 0

    for cat in categories:
        cat_norm = cat.name.strip().upper()
        if cat_norm in seen_cat_names:
            continue

        same_name_cat_ids = [c.id for c in categories if c.name.strip().upper() == cat_norm]

        cat_entries = (
            db.query(models.NewsletterEntry)
            .join(models.NewsletterPeriod, models.NewsletterEntry.period_id == models.NewsletterPeriod.id)
            .filter(
                models.NewsletterEntry.period_id.in_(period_ids),
                models.NewsletterEntry.category_id.in_(same_name_cat_ids),
            )
            .order_by(
                models.NewsletterPeriod.start_date.asc(),
                models.NewsletterEntry.group_name.asc(),
                models.NewsletterEntry.display_order.asc(),
                models.NewsletterEntry.id.asc(),
            )
            .all()
        )

        if cat_entries:
            seen_cat_names.add(cat_norm)
            categories_data.append({
                "category_name": cat.name,
                "stage_number": cat.stage_number,
                "entries": cat_entries,
            })
            total_entries_count += len(cat_entries)

    if not req_cat and not req_cats_norm and not category_id:
        handled_entry_ids = {e.id for c in categories_data for e in c["entries"]}
        all_period_entries = (
            db.query(models.NewsletterEntry)
            .join(models.NewsletterPeriod, models.NewsletterEntry.period_id == models.NewsletterPeriod.id)
            .filter(models.NewsletterEntry.period_id.in_(period_ids))
            .order_by(
                models.NewsletterPeriod.start_date.asc(),
                models.NewsletterEntry.group_name.asc(),
                models.NewsletterEntry.display_order.asc(),
                models.NewsletterEntry.id.asc(),
            )
            .all()
        )
        unhandled_entries = [e for e in all_period_entries if e.id not in handled_entry_ids]
        if unhandled_entries:
            other_cat_groups = {}
            for e in unhandled_entries:
                c_name = e.category.name if (e.category and e.category.name) else "Other Activities"
                if c_name not in other_cat_groups:
                    other_cat_groups[c_name] = []
                other_cat_groups[c_name].append(e)
            for c_name, entries_list in other_cat_groups.items():
                categories_data.append({
                    "category_name": c_name,
                    "entries": entries_list,
                })
                total_entries_count += len(entries_list)

    if total_entries_count == 0:
        cat_suffix = f" for category '{req_cat}'" if req_cat else ""
        if not is_all_groups and group_name:
            raise HTTPException(
                status_code=404,
                detail=f"No entries found for {group_name}{cat_suffix} in the selected period.",
            )
        elif not is_all and center:
            raise HTTPException(
                status_code=404,
                detail=f"No entries found for {center}{cat_suffix} in the selected period.",
            )
        else:
            raise HTTPException(
                status_code=404,
                detail=f"No entries found{cat_suffix} in the specified period.",
            )

    if start_date and end_date:
        period_label = f"{start_date.strftime('%b %d, %Y')} to {end_date.strftime('%b %d, %Y')}"
    elif year_ints:
        yr_str = ", ".join(str(y) for y in sorted(set(year_ints)))
        if month_ints:
            mo_str = ", ".join(calendar.month_abbr[m] for m in sorted(set(month_ints)))
            period_label = f"{mo_str} ({yr_str})"
        elif month:
            period_label = f"{calendar.month_name[month]} ({yr_str})"
        else:
            period_label = f"Years {yr_str}"
    elif from_year is not None and to_year is not None:
        min_y = min(from_year, to_year)
        max_y = max(from_year, to_year)
        if min_y == max_y:
            period_label = f"{calendar.month_name[month]} {min_y}" if month else f"Full Year {min_y}"
        else:
            period_label = f"{calendar.month_name[month]} ({min_y} to {max_y})" if month else f"{min_y} to {max_y}"
    elif from_year is not None:
        period_label = f"From {from_year} Onwards" if not month else f"{calendar.month_name[month]} (From {from_year})"
    elif to_year is not None:
        period_label = f"Up to {to_year}" if not month else f"{calendar.month_name[month]} (Up to {to_year})"
    elif year and month_ints:
        mo_str = ", ".join(calendar.month_abbr[m] for m in sorted(set(month_ints)))
        period_label = f"{mo_str} {year}"
    elif year and month:
        period_label = f"{calendar.month_name[month]} {year}"
    elif year:
        period_label = f"Full Year {year}"
    elif month_ints:
        mo_str = ", ".join(calendar.month_abbr[m] for m in sorted(set(month_ints)))
        period_label = f"{mo_str} (All Years)"
    else:
        period_label = "All Years Consolidated" if not month else f"{calendar.month_name[month]} (All Years)"

    center_display = "" if (is_all and not is_all_groups) else ("All_Centers" if is_all else center.replace(' ', '_'))
    group_display = f"_{group_name.replace(' ', '_')}" if not is_all_groups else ""
    clean_label = sanitize_header_filename(period_label)
    clean_center = sanitize_header_filename(center_display)
    clean_group = sanitize_header_filename(group_display)
    clean_cat = f"_{sanitize_header_filename(req_cat)}" if req_cat else ""
    base_filename = re.sub(r'_+', '_', f"The_Science_of_Making_{clean_center}_{clean_group}{clean_cat}_{clean_label}")

    return {
        "center_name": center if not is_all else "CMTI",
        "period_label": period_label,
        "categories_data": categories_data,
        "is_all_centers": is_all,
        "group_name": group_name if not is_all_groups else None,
        "category_name": req_cat,
        "base_filename": base_filename,
    }


@router.get("/center/generate-combined-docx")
def generate_center_combined_docx(
    center: Optional[str] = None,
    group_name: Optional[str] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    year: Optional[int] = None,
    month: Optional[int] = None,
    years: Optional[str] = None,
    months: Optional[str] = None,
    from_year: Optional[int] = None,
    to_year: Optional[int] = None,
    all_years: Optional[bool] = False,
    half: Optional[int] = None,
    category: Optional[str] = None,
    category_in: Optional[List[str]] = Query(default=None),
    category_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    export = _collect_combined_export_data(
        center=center, group_name=group_name, start_date=start_date, end_date=end_date,
        year=year, month=month, years=years, months=months,
        from_year=from_year, to_year=to_year, all_years=all_years, half=half,
        category=category, category_in=category_in, category_id=category_id,
        db=db, current_user=current_user,
    )
    doc = build_combined_center_docx(
        export["center_name"],
        export["period_label"],
        export["categories_data"],
        is_all_centers=export["is_all_centers"],
        group_name=export["group_name"],
        category_name=export["category_name"],
    )
    filename = f"{export['base_filename']}.docx"
    buffer = io.BytesIO()
    doc.save(buffer)
    buffer.seek(0)
    return Response(
        content=buffer.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/center/generate-combined-pdf")
def generate_center_combined_pdf(
    center: Optional[str] = None,
    group_name: Optional[str] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    year: Optional[int] = None,
    month: Optional[int] = None,
    years: Optional[str] = None,
    months: Optional[str] = None,
    from_year: Optional[int] = None,
    to_year: Optional[int] = None,
    all_years: Optional[bool] = False,
    half: Optional[int] = None,
    category: Optional[str] = None,
    category_in: Optional[List[str]] = Query(default=None),
    category_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    export = _collect_combined_export_data(
        center=center, group_name=group_name, start_date=start_date, end_date=end_date,
        year=year, month=month, years=years, months=months,
        from_year=from_year, to_year=to_year, all_years=all_years, half=half,
        category=category, category_in=category_in, category_id=category_id,
        db=db, current_user=current_user,
    )
    pdf_bytes = build_combined_newsletter_pdf(
        export["center_name"],
        export["period_label"],
        export["categories_data"],
        is_all_centers=export["is_all_centers"],
        group_name=export["group_name"],
        category_name=export["category_name"],
    )
    filename = f"{export['base_filename']}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{period_id}/generate-docx")
def generate_docx(
    period_id: int,
    created_by: Optional[int] = None,
    category: Optional[str] = None,
    category_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    period = db.query(models.NewsletterPeriod).filter(models.NewsletterPeriod.id == period_id).first()
    if not period:
        raise HTTPException(status_code=404, detail="Period not found")

    req_cat = category.strip() if category else None
    if req_cat and req_cat.lower() in ("all", "all categories", "undefined", "null", ""):
        req_cat = None

    cat_query = db.query(models.CategoryStage).filter(
        models.CategoryStage.is_active == True,
        (models.CategoryStage.period_id == None) | (models.CategoryStage.period_id == period_id),
    )
    if category_id:
        cat_query = cat_query.filter(models.CategoryStage.id == category_id)
    elif req_cat:
        cat_query = cat_query.filter(
            (func.lower(models.CategoryStage.name) == req_cat.lower()) |
            (func.lower(models.CategoryStage.name) == req_cat.lower().replace('&', 'and')) |
            (func.lower(models.CategoryStage.name) == req_cat.lower().replace('and', '&'))
        )

    categories = (
        cat_query
        .order_by(models.CategoryStage.stage_number.asc(), models.CategoryStage.id.asc())
        .all()
    )

    seen_cat_names = set()
    categories_data = []
    total_entries_count = 0

    for category in categories:
        cat_norm = category.name.strip().upper()
        if cat_norm in seen_cat_names:
            continue

        same_name_cat_ids = [c.id for c in categories if c.name.strip().upper() == cat_norm]

        query = (
            db.query(models.NewsletterEntry)
            .filter(
                models.NewsletterEntry.period_id == period_id,
                models.NewsletterEntry.category_id.in_(same_name_cat_ids),
            )
        )
        if created_by is not None:
            query = query.filter(models.NewsletterEntry.created_by == created_by)
        entries = query.order_by(models.NewsletterEntry.display_order.asc(), models.NewsletterEntry.id.asc()).all()

        if entries:
            seen_cat_names.add(cat_norm)
            categories_data.append({
                "category_name": category.name,
                "stage_number": category.stage_number,
                "entries": entries,
            })
            total_entries_count += len(entries)

    # Check for any unhandled entries (only if no specific category was requested)
    if not req_cat and not category_id:
        handled_entry_ids = {e.id for c in categories_data for e in c["entries"]}
        orphan_query = (
            db.query(models.NewsletterEntry)
            .filter(
                models.NewsletterEntry.period_id == period_id,
                ~models.NewsletterEntry.id.in_(handled_entry_ids) if handled_entry_ids else True,
            )
        )
        if created_by is not None:
            orphan_query = orphan_query.filter(models.NewsletterEntry.created_by == created_by)
        orphan_entries = orphan_query.order_by(models.NewsletterEntry.display_order.asc(), models.NewsletterEntry.id.asc()).all()
        if orphan_entries:
            other_cat_groups = {}
            for e in orphan_entries:
                c_name = e.category.name if (e.category and e.category.name) else "Other Activities"
                if c_name not in other_cat_groups:
                    other_cat_groups[c_name] = []
                other_cat_groups[c_name].append(e)
            for c_name, entries_list in other_cat_groups.items():
                categories_data.append({
                    "category_name": c_name,
                    "entries": entries_list,
                })
                total_entries_count += len(entries_list)

    if total_entries_count == 0:
        cat_suffix = f" for category '{req_cat}'" if req_cat else ""
        if created_by is not None:
            raise HTTPException(
                status_code=404,
                detail=f"You have not submitted any entries{cat_suffix} for this period yet.",
            )
        dept_name = period.group_name or "this department"
        raise HTTPException(
            status_code=404,
            detail=f"No entries found for {dept_name}{cat_suffix} in this period.",
        )

    doc_title = f"{period.title} - {req_cat.upper()}" if req_cat else period.title
    doc = build_newsletter_docx(doc_title, categories_data)

    clean_title = sanitize_header_filename(period.title)
    clean_cat = f"_{sanitize_header_filename(req_cat)}" if req_cat else ""
    if created_by is not None:
        user_obj = db.query(models.User).filter(models.User.id == created_by).first()
        if user_obj and (user_obj.name or user_obj.email):
            user_name_clean = sanitize_header_filename(user_obj.name or user_obj.email)
            clean_filename = f"{clean_title}{clean_cat}_{user_name_clean}.docx"
        else:
            clean_filename = f"{clean_title}{clean_cat}_user_{created_by}.docx"
    else:
        clean_filename = f"{clean_title}{clean_cat}.docx"
    clean_filename = re.sub(r'_+', '_', clean_filename)

    buffer = io.BytesIO()
    doc.save(buffer)
    buffer.seek(0)

    return Response(
        content=buffer.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": f'attachment; filename="{clean_filename}"'},
    )


@router.get("/{period_id}/categories/{category_id}/generate-docx")
def generate_category_docx(
    period_id: int,
    category_id: int,
    created_by: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    period = db.query(models.NewsletterPeriod).filter(models.NewsletterPeriod.id == period_id).first()
    if not period:
        raise HTTPException(status_code=404, detail="Period not found")

    category = db.query(models.CategoryStage).filter(models.CategoryStage.id == category_id).first()
    if not category:
        raise HTTPException(status_code=404, detail="Category not found")

    query = (
        db.query(models.NewsletterEntry)
        .filter(
            models.NewsletterEntry.period_id == period_id,
            models.NewsletterEntry.category_id == category_id,
        )
    )
    if created_by is not None:
        query = query.filter(models.NewsletterEntry.created_by == created_by)
    entries = query.order_by(models.NewsletterEntry.display_order.asc(), models.NewsletterEntry.id.asc()).all()

    if not entries:
        raise HTTPException(status_code=404, detail="No entries found for this category.")

    categories_data = [{
        "category_name": category.name,
        "stage_number": category.stage_number,
        "entries": entries,
    }]
    doc = build_newsletter_docx(period.title, categories_data)

    clean_category_name = sanitize_header_filename(category.name)
    clean_filename = f"{clean_category_name}_event.docx"

    buffer = io.BytesIO()
    doc.save(buffer)
    buffer.seek(0)

    return Response(
        content=buffer.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": f'attachment; filename="{clean_filename}"'},
    )

def get_current_period_bounds() -> Tuple[date, date]:
    """Returns (start_date, end_date) for whichever half of the current 
    month today's real date falls into."""
    today = date.today()
    year, month, day = today.year, today.month, today.day

    if day <= 15:
        start = date(year, month, 1)
        end = date(year, month, 15)
    else:
        start = date(year, month, 16)
        last_day = calendar.monthrange(year, month)[1]
        end = date(year, month, last_day)

    return start, end


def get_half_month_bounds(year: int, month: int, half: int) -> Tuple[date, date]:
    """Returns (start_date, end_date) for a specific year, month, and half (1 or 2)."""
    if half == 1:
        return date(year, month, 1), date(year, month, 15)
    else:
        last_day = calendar.monthrange(year, month)[1]
        return date(year, month, 16), date(year, month, last_day)


def get_all_period_bounds_up_to_today(start_from: Optional[date] = None) -> List[Tuple[date, date]]:
    """
    Returns a chronological list of (start_date, end_date) tuples for every half-month
    from start_from (or Jan 1st of current year if None / past year) up to today's current half-month.
    """
    today = date.today()
    curr_year = today.year
    curr_month = today.month
    curr_half = 1 if today.day <= 15 else 2

    if start_from is None or start_from.year < curr_year:
        start_year = curr_year
        start_month = curr_month
        start_half = 1
    else:
        start_year = start_from.year
        start_month = start_from.month
        start_half = 1 if start_from.day <= 15 else 2

    bounds = []
    y = start_year
    m = start_month
    h = start_half

    while (y < curr_year) or (y == curr_year and m < curr_month) or (y == curr_year and m == curr_month and h <= curr_half):
        s_date, e_date = get_half_month_bounds(y, m, h)
        bounds.append((s_date, e_date))
        if h == 1:
            h = 2
        else:
            h = 1
            m += 1
            if m > 12:
                m = 1
                y += 1

    return bounds


def ensure_all_periods_for_group(group_name: str, created_by: int, db: Session) -> models.NewsletterPeriod:
    """
    Backfills and auto-creates all missing half-month periods for this group from either
    the earliest existing period in the current year (or Jan 1st of current year) up to and
    including today's current half-month period.
    Returns today's current period.
    """
    today = date.today()
    curr_start, curr_end = get_current_period_bounds()

    # Find earliest existing period in current year for this group
    earliest_period = (
        db.query(models.NewsletterPeriod)
        .filter(
            models.NewsletterPeriod.group_name == group_name,
            extract('year', models.NewsletterPeriod.start_date) == today.year
        )
        .order_by(models.NewsletterPeriod.start_date.asc())
        .first()
    )

    start_anchor = earliest_period.start_date if earliest_period else None
    all_bounds = get_all_period_bounds_up_to_today(start_anchor)

    current_period = None

    for s_date, e_date in all_bounds:
        existing = (
            db.query(models.NewsletterPeriod)
            .filter(
                models.NewsletterPeriod.group_name == group_name,
                models.NewsletterPeriod.start_date == s_date,
                models.NewsletterPeriod.end_date == e_date,
            )
            .first()
        )
        if existing:
            if s_date == curr_start and e_date == curr_end:
                current_period = existing
            continue

        month_name = s_date.strftime("%b")
        title = f"{group_name} Event Details — {month_name} {s_date.day}-{e_date.day}, {s_date.year}"
        new_period = models.NewsletterPeriod(
            group_name=group_name,
            title=title,
            start_date=s_date,
            end_date=e_date,
            created_by=created_by,
        )
        db.add(new_period)
        if s_date == curr_start and e_date == curr_end:
            current_period = new_period

    db.commit()

    if current_period:
        db.refresh(current_period)
    else:
        current_period = (
            db.query(models.NewsletterPeriod)
            .filter(
                models.NewsletterPeriod.group_name == group_name,
                models.NewsletterPeriod.start_date == curr_start,
                models.NewsletterPeriod.end_date == curr_end,
            )
            .first()
        )
    return current_period


@router.post("/ensure-current", response_model=schemas.PeriodRead)
def ensure_current_period(
    group_name: str,
    created_by: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """Auto-creates all missing half-month periods for this group up to today's current
    half-month period, ensuring continuous history across months without gaps."""
    today = date.today()
    start, end = get_current_period_bounds()

    if not group_name or group_name.strip().lower() in ("", "undefined", "null", "none"):
        raise HTTPException(status_code=400, detail="Invalid group name provided")

    # Safety guard — never create a period outside the current year
    if start.year != today.year or end.year != today.year:
        raise HTTPException(status_code=400, detail="Cannot create period outside current year")

    return ensure_all_periods_for_group(group_name, current_user.id, db)


@router.post("/ensure-current-center", response_model=List[schemas.PeriodRead])
def ensure_current_periods_for_center(
    center: str,
    created_by: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """Auto-creates all missing half-month periods up to today for all departments/groups 
    under the given center, ensuring synchronized and gapless periods across all departments."""
    today = date.today()
    start, end = get_current_period_bounds()

    if not center or center.strip().lower() in ("", "undefined", "null", "none"):
        raise HTTPException(status_code=400, detail="Invalid center provided")

    # Safety guard — never create a period outside the current year
    if start.year != today.year or end.year != today.year:
        raise HTTPException(status_code=400, detail="Cannot create period outside current year")

    # Get all distinct groups belonging to this center from users table
    groups_query = (
        db.query(models.User.group)
        .filter(
            models.User.center == center,
            models.User.group.isnot(None),
            models.User.group != ""
        )
        .distinct()
        .all()
    )
    center_groups = sorted(list({g[0].strip() for g in groups_query if g[0] and g[0].strip()}))

    ensured_periods = []

    for group_name in center_groups:
        # Find the GH for this group (if any) or fallback to current_user.id (e.g. CH)
        gh_user = (
            db.query(models.User)
            .filter(
                models.User.center == center,
                models.User.group == group_name,
                or_(
                    models.User.role.ilike("%gh%"),
                    models.User.role.ilike("%group head%")
                )
            )
            .first()
        )
        creator_id = gh_user.id if gh_user else current_user.id

        current_p = ensure_all_periods_for_group(group_name, creator_id, db)
        if current_p:
            ensured_periods.append(current_p)

    return ensured_periods


def _ensure_specific_half_internal(
    group_name: str,
    start_date: date,
    end_date: date,
    created_by: int,
    db: Session,
):
    if not group_name or group_name.strip().lower() in ("", "undefined", "null", "none"):
        raise HTTPException(status_code=400, detail="Invalid group name provided")

    existing = (
        db.query(models.NewsletterPeriod)
        .filter(
            models.NewsletterPeriod.group_name == group_name,
            models.NewsletterPeriod.start_date == start_date,
            models.NewsletterPeriod.end_date == end_date,
        )
        .first()
    )
    if existing:
        return existing

    month_name = start_date.strftime("%b")
    title = f"{group_name} Event Details — {month_name} {start_date.day}-{end_date.day}, {start_date.year}"
    new_period = models.NewsletterPeriod(
        group_name=group_name,
        title=title,
        start_date=start_date,
        end_date=end_date,
        created_by=created_by,
    )
    db.add(new_period)
    db.commit()
    db.refresh(new_period)
    return new_period


@router.post("/ensure-half", response_model=schemas.PeriodRead)
def ensure_specific_half(
    group_name: str,
    start_date: date,
    end_date: date,
    created_by: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """Auto-creates or retrieves a specific half-month period on demand."""
    return _ensure_specific_half_internal(group_name, start_date, end_date, current_user.id, db)


@router.post("/ensure-half-center", response_model=List[schemas.PeriodRead])
def ensure_specific_half_center(
    center: str,
    start_date: date,
    end_date: date,
    created_by: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """Auto-creates or retrieves specific half-month periods for all departments under a center."""
    if not center or center.strip().lower() in ("", "undefined", "null", "none"):
        raise HTTPException(status_code=400, detail="Invalid center provided")

    groups_query = (
        db.query(models.User.group)
        .filter(
            models.User.center == center,
            models.User.group.isnot(None),
            models.User.group != ""
        )
        .distinct()
        .all()
    )
    center_groups = sorted(list({g[0].strip() for g in groups_query if g[0] and g[0].strip()}))
    ensured = []
    for g_name in center_groups:
        gh_user = (
            db.query(models.User)
            .filter(
                models.User.center == center,
                models.User.group == g_name,
                or_(
                    models.User.role.ilike("%gh%"),
                    models.User.role.ilike("%group head%")
                )
            )
            .first()
        )
        creator_id = gh_user.id if gh_user else current_user.id
        p = _ensure_specific_half_internal(g_name, start_date, end_date, creator_id, db)
        ensured.append(p)
    return ensured


@router.get("/{period_id}/contributors")
def get_period_contributors(
    period_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """Returns the list of members who actually contributed/created entries in this period."""
    p_ids = [int(p.strip()) for p in str(period_id).split(",") if p.strip().isdigit()]
    if not p_ids:
        return []
    entries = db.query(models.NewsletterEntry).filter(models.NewsletterEntry.period_id.in_(p_ids)).all()
    user_ids = set()
    entry_counts = {}
    for entry in entries:
        if entry.created_by:
            user_ids.add(entry.created_by)
            entry_counts[entry.created_by] = entry_counts.get(entry.created_by, 0) + 1

    if not user_ids:
        return []

    users = db.query(models.User).filter(models.User.id.in_(user_ids)).all()
    contributors = []
    for u in users:
        contributors.append({
            "id": u.id,
            "name": u.name,
            "email": u.email,
            "designation": u.designation,
            "role": u.role,
            "group": getattr(u, "group_name", None) or u.group,
            "center": (u.center or "").strip(),
            "entry_count": entry_counts.get(u.id, 0),
        })

    # Sort descending by number of entries, then alphabetically by name
    contributors.sort(key=lambda item: (-item["entry_count"], item["name"] or ""))
    return contributors


