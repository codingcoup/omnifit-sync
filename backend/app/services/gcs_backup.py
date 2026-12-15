import os
import uuid
from datetime import datetime, timezone
from pathlib import Path


def archive_raw_telemetry_file(user_id: int, filename: str, raw_bytes: bytes) -> str:
    """Preserves raw uploaded .FIT/.XML/.GPX payloads to GCS or local fallback before parsing."""
    safe_name = Path(filename or "upload.bin").name.replace(" ", "_")
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    object_key = f"user_{user_id}/{stamp}_{uuid.uuid4().hex[:8]}_{safe_name}"
    bucket_name = os.getenv("GCS_BACKUP_BUCKET", "").strip()

    if bucket_name:
        try:
            from google.cloud import storage  # type: ignore
            client = storage.Client()
            bucket = client.bucket(bucket_name)
            blob = bucket.blob(object_key)
            blob.upload_from_string(raw_bytes)
            return f"gs://{bucket_name}/{object_key}"
        except Exception:
            pass

    fallback_dir = Path("storage_fallback") / f"user_{user_id}"
    fallback_dir.mkdir(parents=True, exist_ok=True)
    local_target = fallback_dir / f"{stamp}_{safe_name}"
    local_target.write_bytes(raw_bytes)
    return f"gcs-fallback://omnifit-raw-backup/{object_key}"
