import os
import shutil
from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from sqlalchemy.orm import Session
from app.database import get_db
from app.security import can_modify_entry, get_current_user
from app import models, schemas
from app.services import minio_service

router = APIRouter()

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff"}
MAX_FILE_SIZE = 15 * 1024 * 1024  # 15 MB


def validate_image_file(file: UploadFile):
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext == ".pdf":
        raise HTTPException(
            status_code=400,
            detail="PDF upload is not supported. Please upload an image file (JPG, PNG, WebP)."
        )
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format '{ext}'. Allowed formats are JPG, PNG, and WebP."
        )


def process_and_create_photos(
    file: UploadFile,
    entry_id: int,
    uploaded_by: int,
    timestamp_prefix: int,
    file_idx: int = 0,
    current_display_order: int = 0,
    caption: Optional[str] = None,
) -> List[models.EntryPhoto]:
    """
    Uploads image directly to MinIO object storage in-memory without saving to local disk.
    """
    file_bytes = file.file.read()
    file_size = len(file_bytes)

    if file_size > MAX_FILE_SIZE:
        size_mb = round(file_size / (1024 * 1024), 1)
        raise HTTPException(
            status_code=400,
            detail=f"File '{file.filename}' is {size_mb} MB. Maximum allowed image size is 15 MB."
        )

    filename_clean = (file.filename or "photo.png").replace(" ", "_")
    idx_str = f"_{file_idx}"
    unique_filename = f"{entry_id}_{timestamp_prefix}{idx_str}_{filename_clean}"

    # Upload directly to MinIO object storage
    uploaded = minio_service.upload_file_bytes(f"photos/{unique_filename}", file_bytes, file.content_type)
    if not uploaded:
        raise HTTPException(status_code=500, detail="Failed to upload photo to MinIO storage. Please verify MinIO connection.")

    # Generate full MinIO URL for database record
    web_file_path = minio_service.get_minio_url(f"photos/{unique_filename}")

    photo = models.EntryPhoto(
        entry_id=entry_id,
        file_path=web_file_path,
        original_filename=file.filename,
        caption=caption,
        uploaded_by=uploaded_by,
        display_order=current_display_order,
    )
    return [photo]


@router.post("/", response_model=schemas.PhotoRead)
def upload_photo(
    entry_id: int = Form(...),
    uploaded_by: Optional[int] = Form(None),
    display_order: int = Form(0),
    caption: Optional[str] = Form(None),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    validate_image_file(file)

    entry = db.query(models.NewsletterEntry).filter(models.NewsletterEntry.id == entry_id).first()
    if not entry:
        raise HTTPException(status_code=404, detail="Entry not found")

    if entry.period and entry.period.edit is False:
        raise HTTPException(status_code=400, detail="This newsletter period has been finalized and is read-only.")

    if not can_modify_entry(current_user, entry):
        raise HTTPException(status_code=403, detail="You do not have permission to add photos to this entry.")

    timestamp_prefix = int(datetime.now(timezone.utc).timestamp() * 1000)
    photos = process_and_create_photos(file, entry_id, current_user.id, timestamp_prefix, 0, display_order, caption)
    for p in photos:
        db.add(p)

    # Update parent entry's audit metadata
    entry.updated_by = current_user.id
    entry.updated_at = datetime.now(timezone.utc)

    db.commit()
    for p in photos:
        db.refresh(p)

    return photos[0]


@router.post("/batch", response_model=List[schemas.PhotoRead])
def upload_photos_batch(
    entry_id: int = Form(...),
    uploaded_by: Optional[int] = Form(None),
    captions: Optional[str] = Form(None),
    files: List[UploadFile] = File(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    for f in files:
        validate_image_file(f)

    entry = db.query(models.NewsletterEntry).filter(models.NewsletterEntry.id == entry_id).first()
    if not entry:
        raise HTTPException(status_code=404, detail="Entry not found")

    if entry.period and entry.period.edit is False:
        raise HTTPException(status_code=400, detail="This newsletter period has been finalized and is read-only.")

    if not can_modify_entry(current_user, entry):
        raise HTTPException(status_code=403, detail="You do not have permission to add photos to this entry.")

    captions_list = []
    if captions:
        import json
        try:
            parsed = json.loads(captions)
            if isinstance(parsed, list):
                captions_list = parsed
            else:
                captions_list = [str(captions)]
        except Exception:
            captions_list = [c.strip() for c in captions.split(',')]

    existing_count = db.query(models.EntryPhoto).filter(models.EntryPhoto.entry_id == entry_id).count()

    created_photos = []
    timestamp_prefix = int(datetime.now(timezone.utc).timestamp() * 1000)

    for idx, file in enumerate(files):
        cap = captions_list[idx] if idx < len(captions_list) else None
        file_photos = process_and_create_photos(
            file,
            entry_id,
            current_user.id,
            timestamp_prefix,
            idx,
            existing_count + len(created_photos),
            cap,
        )
        for p in file_photos:
            db.add(p)
            created_photos.append(p)

    entry.updated_by = current_user.id
    entry.updated_at = datetime.now(timezone.utc)

    db.commit()
    for photo in created_photos:
        db.refresh(photo)

    return created_photos


@router.patch("/{photo_id}", response_model=schemas.PhotoRead)
def update_photo(
    photo_id: int,
    photo_in: schemas.PhotoUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    photo = db.query(models.EntryPhoto).filter(models.EntryPhoto.id == photo_id).first()
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found")

    if photo.entry and photo.entry.period and photo.entry.period.edit is False:
        raise HTTPException(status_code=400, detail="This newsletter period has been finalized and is read-only.")

    if photo.entry and not can_modify_entry(current_user, photo.entry):
        raise HTTPException(status_code=403, detail="You do not have permission to edit this photo.")

    if photo_in.caption is not None:
        photo.caption = photo_in.caption.strip() if photo_in.caption else None

    db.commit()
    db.refresh(photo)
    return photo


@router.delete("/{photo_id}")
def delete_photo(
    photo_id: int,
    user_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    photo = db.query(models.EntryPhoto).filter(models.EntryPhoto.id == photo_id).first()
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found")

    entry = photo.entry
    if entry:
        if entry.period and entry.period.edit is False:
            raise HTTPException(status_code=400, detail="This newsletter period has been finalized and is read-only.")
        if not can_modify_entry(current_user, entry):
            raise HTTPException(status_code=403, detail="You do not have permission to delete this photo.")
        entry.updated_by = current_user.id
        entry.updated_at = datetime.now(timezone.utc)

    if photo.file_path:
        # Delete from MinIO
        try:
            minio_service.delete_file(photo.file_path)
        except Exception as e:
            print(f"[MinIO] Failed to delete photo {photo.file_path}: {e}")

    db.delete(photo)
    db.commit()
    return {"detail": "Photo deleted"}