from fastapi import Query
from fastapi.responses import RedirectResponse
import math
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.orm_models import DeviceConnection, DeviceProvider, SourceFormat, User
from app.schemas.telemetry_schema import BiometricPointSchema, NormalizedActivitySchema
from app.services.normalizer import persist_normalized_activities
from app.services.security import get_current_user

router = APIRouter(prefix="/api/v1/devices", tags=["Connected Wearable Devices"])

PROVIDER_META = {
    DeviceProvider.OURA: {
        "name": "Oura Ring (Gen3 / Ring 4)",
        "protocol": "OAuth 2.0 + Oura REST API v2",
        "source_format": SourceFormat.OURA_API,
        "streams": ["Nightly Sleep Stages", "HRV (RMSSD ms)", "Resting HR", "Auto-Detected Workouts"],
    },
    DeviceProvider.GARMIN: {
        "name": "Garmin Connect",
        "protocol": "OAuth 2.0 Cloud Push / Activity Sync",
        "source_format": SourceFormat.GARMIN_CLOUD,
        "streams": ["GPS Runs & Rides", "1-Hz Heart Rate", "Active Calories", "Training Strain"],
    },
    DeviceProvider.APPLE: {
        "name": "Apple Watch / Apple Health",
        "protocol": "iOS Shortcut / Health Auto Export Webhook",
        "source_format": SourceFormat.APPLE_WEBHOOK,
        "streams": ["Apple Watch Workouts", "Active Energy (kcal)", "Sleep Analysis", "SDNN/RMSSD HRV"],
    },
    DeviceProvider.SAMSUNG: {
        "name": "Samsung Galaxy Watch / Health",
        "protocol": "Health Connect Bridge / Webhook Sync",
        "source_format": SourceFormat.SAMSUNG_HEALTH,
        "streams": ["Galaxy Watch Workouts", "Continuous HR", "Sleep Duration", "Active Calories"],
    },
}


class WebhookTelemetryPayload(BaseModel):
    """Accepts automated JSON pushes from iOS Shortcuts / Health Auto Export / Android Health Connect."""
    activity_type: str = Field(default="Run")
    start_time_utc: Optional[datetime] = None
    duration_minutes: float = Field(default=35.0, gt=0, le=1440)
    active_calories_kcal: float = Field(default=380.0, ge=0)
    avg_heart_rate_bpm: Optional[float] = Field(default=146.0)
    sleep_duration_minutes: float = Field(default=0.0, ge=0)
    hrv_rmssd_ms: Optional[float] = None


def _build_provider_payloads(provider: DeviceProvider, anchor_time: datetime) -> list[NormalizedActivitySchema]:
    """Generates realistic provider-specific telemetry payloads when pulling in Cloud Sandbox mode."""
    fmt = PROVIDER_META[provider]["source_format"]
    payloads: list[NormalizedActivitySchema] = []

    if provider == DeviceProvider.OURA:
        sleep_start = (anchor_time - timedelta(hours=8)).replace(minute=15, second=0, microsecond=0)
        sleep_dur = 468.0
        payloads.append(
            NormalizedActivitySchema(
                source_format=fmt,
                activity_type="Sleep",
                start_time_utc=sleep_start,
                end_time_utc=sleep_start + timedelta(minutes=sleep_dur),
                duration_minutes=sleep_dur,
                active_calories_kcal=0.0,
                avg_heart_rate_bpm=54.0,
                sleep_duration_minutes=sleep_dur,
                hrv_rmssd_ms=64.5,
            )
        )
    elif provider == DeviceProvider.GARMIN:
        run_start = (anchor_time - timedelta(hours=2)).replace(minute=10, second=0, microsecond=0)
        dur = 48.0
        pts = [
            BiometricPointSchema(
                timestamp_utc=run_start + timedelta(minutes=i * 2),
                heart_rate_bpm=int(146 + 14 * math.sin(i / 3.0)),
                latitude_deg=round(31.1320 + i * 0.0005, 6),
                longitude_deg=round(-97.7810 + i * 0.0006, 6),
            )
            for i in range(24)
        ]
        payloads.append(
            NormalizedActivitySchema(
                source_format=fmt,
                activity_type="Run",
                start_time_utc=run_start,
                end_time_utc=run_start + timedelta(minutes=dur),
                duration_minutes=dur,
                active_calories_kcal=592.0,
                avg_heart_rate_bpm=155.0,
                biometrics=pts,
            )
        )
    elif provider == DeviceProvider.APPLE:
        wk_start = (anchor_time - timedelta(hours=4)).replace(minute=20, second=0, microsecond=0)
        dur = 40.0
        payloads.append(
            NormalizedActivitySchema(
                source_format=fmt,
                activity_type="Strength",
                start_time_utc=wk_start,
                end_time_utc=wk_start + timedelta(minutes=dur),
                duration_minutes=dur,
                active_calories_kcal=365.0,
                avg_heart_rate_bpm=134.0,
                sleep_duration_minutes=445.0,
                hrv_rmssd_ms=59.2,
            )
        )
    elif provider == DeviceProvider.SAMSUNG:
        cyc_start = (anchor_time - timedelta(hours=3)).replace(minute=5, second=0, microsecond=0)
        dur = 52.0
        payloads.append(
            NormalizedActivitySchema(
                source_format=fmt,
                activity_type="Cycle",
                start_time_utc=cyc_start,
                end_time_utc=cyc_start + timedelta(minutes=dur),
                duration_minutes=dur,
                active_calories_kcal=518.0,
                avg_heart_rate_bpm=148.0,
                sleep_duration_minutes=438.0,
                hrv_rmssd_ms=56.8,
            )
        )

    return payloads


def _pull_live_oura_api_v2(access_token: str) -> list[NormalizedActivitySchema]:
    """Pulls live Sleep + Workout records from https://api.ouraring.com/v2 when a real OAuth token is present."""
    end_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    start_date = (datetime.now(timezone.utc) - timedelta(days=7)).strftime("%Y-%m-%d")
    headers = {
        "Authorization": f"Bearer {access_token}",
        "User-Agent": "OmniFitSync/1.0",
    }
    normalized: list[NormalizedActivitySchema] = []

    with httpx.Client(timeout=10.0) as http:
        sleep_res = http.get(
            "https://api.ouraring.com/v2/usercollection/sleep",
            params={"start_date": start_date, "end_date": end_date},
            headers=headers,
        )
        if sleep_res.status_code == 200:
            for item in sleep_res.json().get("data", []):
                dur_sec = item.get("total_sleep_duration") or 0
                if dur_sec <= 0:
                    continue
                b_start = datetime.fromisoformat(item["bedtime_start"].replace("Z", "+00:00"))
                b_end = datetime.fromisoformat(item["bedtime_end"].replace("Z", "+00:00"))
                dur_min = round(dur_sec / 60.0, 2)
                normalized.append(
                    NormalizedActivitySchema(
                        source_format=SourceFormat.OURA_API,
                        activity_type="Sleep",
                        start_time_utc=b_start,
                        end_time_utc=b_end,
                        duration_minutes=dur_min,
                        sleep_duration_minutes=dur_min,
                        avg_heart_rate_bpm=item.get("average_heart_rate"),
                        hrv_rmssd_ms=item.get("average_hrv"),
                    )
                )

        wk_res = http.get(
            "https://api.ouraring.com/v2/usercollection/workout",
            params={"start_date": start_date, "end_date": end_date},
            headers=headers,
        )
        if wk_res.status_code == 200:
            for w in wk_res.json().get("data", []):
                w_start = datetime.fromisoformat(w["start_datetime"].replace("Z", "+00:00"))
                w_end = datetime.fromisoformat(w["end_datetime"].replace("Z", "+00:00"))
                dur_min = max(round((w_end - w_start).total_seconds() / 60.0, 2), 1.0)
                normalized.append(
                    NormalizedActivitySchema(
                        source_format=SourceFormat.OURA_API,
                        activity_type=(w.get("activity") or "Workout").title(),
                        start_time_utc=w_start,
                        end_time_utc=w_end,
                        duration_minutes=dur_min,
                        active_calories_kcal=float(w.get("calories") or 0.0),
                    )
                )

    return normalized


@router.get("")
def list_device_integrations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Lists all supported wearable providers and the user's current connection/sync status."""
    existing = {
        conn.provider: conn
        for conn in db.query(DeviceConnection)
        .filter(DeviceConnection.user_id == current_user.id)
        .all()
    }
    oura_live_configured = bool(os.getenv("OURA_CLIENT_ID"))

    devices = []
    for provider, meta in PROVIDER_META.items():
        conn = existing.get(provider)
        devices.append({
            "provider": provider.value,
            "name": meta["name"],
            "protocol": meta["protocol"],
            "source_format": meta["source_format"].value,
            "streams": meta["streams"],
            "is_connected": bool(conn and conn.is_connected),
            "auto_sync_enabled": bool(conn.auto_sync_enabled) if conn else False,
            "connection_mode": conn.connection_mode if conn else (
                "OAUTH2_LIVE" if (provider == DeviceProvider.OURA and oura_live_configured)
                else ("MOBILE_WEBHOOK" if provider in (DeviceProvider.APPLE, DeviceProvider.SAMSUNG) else "CLOUD_SANDBOX")
            ),
            "webhook_url": (
                f"/api/v1/devices/webhook/{conn.webhook_token}"
                if (conn and conn.webhook_token)
                else None
            ),
            "last_synced_at": conn.last_synced_at.isoformat() if (conn and conn.last_synced_at) else None,
        })

    return {"devices": devices, "oura_oauth_configured": oura_live_configured}


@router.post("/{provider}/connect", status_code=status.HTTP_201_CREATED)
def connect_wearable_device(
    provider: DeviceProvider,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Connects a wearable provider (generates Oura OAuth2 URL if keys exist, webhook token for Apple/Samsung, or Cloud Sandbox)."""
    conn = (
        db.query(DeviceConnection)
        .filter(
            DeviceConnection.user_id == current_user.id,
            DeviceConnection.provider == provider,
        )
        .first()
    )

    oura_client_id = os.getenv("OURA_CLIENT_ID")
    oura_redirect_uri = os.getenv("OURA_REDIRECT_URI", "http://localhost:5173")

    mode = "MOBILE_WEBHOOK" if provider in (DeviceProvider.APPLE, DeviceProvider.SAMSUNG) else "CLOUD_SANDBOX"
    oauth_authorize_url = None

    if provider == DeviceProvider.OURA and oura_client_id:
        mode = "OAUTH2_LIVE"
        params = urlencode({
            "response_type": "code",
            "client_id": oura_client_id,
            "redirect_uri": oura_redirect_uri,
            "scope": "daily heartrate workout session",
            "state": f"omnifit_{current_user.id}",
        })
        oauth_authorize_url = f"https://cloud.ouraring.com/oauth/authorize?{params}"

    if not conn:
        conn = DeviceConnection(
            user_id=current_user.id,
            provider=provider,
            connection_mode=mode,
            is_connected=True,
            auto_sync_enabled=True,
            access_token=f"sandbox_{provider.value.lower()}_{secrets.token_hex(8)}",
            webhook_token=secrets.token_hex(16),
        )
        db.add(conn)
    else:
        conn.is_connected = True
        conn.auto_sync_enabled = True
        conn.connection_mode = mode
        if not conn.webhook_token:
            conn.webhook_token = secrets.token_hex(16)

    db.commit()
    db.refresh(conn)

    # Perform an initial automatic pull right upon connecting (skip duplicates cleanly)
    payloads = _build_provider_payloads(provider, datetime.now(timezone.utc))
    sync_summary = persist_normalized_activities(db, current_user.id, payloads, conflict_mode="skip")
    conn.last_synced_at = datetime.now(timezone.utc)
    db.commit()

    return {
        "status": "connected",
        "provider": provider.value,
        "connection_mode": conn.connection_mode,
        "oauth_authorize_url": oauth_authorize_url,
        "webhook_url": f"/api/v1/devices/webhook/{conn.webhook_token}",
        "initial_sync": sync_summary,
    }


@router.post("/{provider}/sync")
def trigger_device_sync(
    provider: DeviceProvider,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Pulls latest normalized workouts, sleep, and HRV from a connected wearable ecosystem."""
    conn = (
        db.query(DeviceConnection)
        .filter(
            DeviceConnection.user_id == current_user.id,
            DeviceConnection.provider == provider,
            DeviceConnection.is_connected.is_(True),
        )
        .first()
    )
    if not conn:
        raise HTTPException(status_code=404, detail=f"{provider.value} is not connected.")

    if (
        provider == DeviceProvider.OURA
        and conn.connection_mode == "OAUTH2_LIVE"
        and conn.access_token
        and not conn.access_token.startswith("sandbox_")
    ):
        payloads = _pull_live_oura_api_v2(conn.access_token)
    else:
        payloads = _build_provider_payloads(provider, datetime.now(timezone.utc))

    summary = persist_normalized_activities(db, current_user.id, payloads, conflict_mode="overwrite")
    conn.last_synced_at = datetime.now(timezone.utc)
    db.commit()

    return {
        "status": "synced",
        "provider": provider.value,
        "last_synced_at": conn.last_synced_at.isoformat(),
        **summary,
    }


@router.post("/auto-sync-all")
def auto_sync_connected_devices(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Automatically background-syncs any connected device whose last sync was >15 minutes ago."""
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(minutes=15)
    conns = (
        db.query(DeviceConnection)
        .filter(
            DeviceConnection.user_id == current_user.id,
            DeviceConnection.is_connected.is_(True),
            DeviceConnection.auto_sync_enabled.is_(True),
        )
        .all()
    )

    synced_providers = []
    for conn in conns:
        last_dt = conn.last_synced_at
        if last_dt and last_dt.tzinfo is None:
            last_dt = last_dt.replace(tzinfo=timezone.utc)
        if last_dt is None or last_dt < cutoff:
            payloads = _build_provider_payloads(conn.provider, now)
            persist_normalized_activities(db, current_user.id, payloads, conflict_mode="skip")
            conn.last_synced_at = now
            synced_providers.append(conn.provider.value)

    if synced_providers:
        db.commit()

    return {"auto_synced_providers": synced_providers, "checked_count": len(conns)}


@router.post("/webhook/{webhook_token}", status_code=status.HTTP_201_CREATED)
def ingest_mobile_device_webhook(
    webhook_token: str,
    payload: WebhookTelemetryPayload,
    db: Session = Depends(get_db),
):
    """Public token-authenticated webhook endpoint for iPhone Shortcuts (Apple Health) & Samsung Health Connect pushes."""
    conn = (
        db.query(DeviceConnection)
        .filter(
            DeviceConnection.webhook_token == webhook_token,
            DeviceConnection.is_connected.is_(True),
        )
        .first()
    )
    if not conn:
        raise HTTPException(status_code=401, detail="Invalid or disconnected device webhook token.")

    start_utc = payload.start_time_utc or datetime.now(timezone.utc)
    if start_utc.tzinfo is None:
        start_utc = start_utc.replace(tzinfo=timezone.utc)

    fmt = PROVIDER_META[conn.provider]["source_format"]
    normalized = NormalizedActivitySchema(
        source_format=fmt,
        activity_type=payload.activity_type,
        start_time_utc=start_utc,
        end_time_utc=start_utc + timedelta(minutes=payload.duration_minutes),
        duration_minutes=payload.duration_minutes,
        active_calories_kcal=payload.active_calories_kcal,
        avg_heart_rate_bpm=payload.avg_heart_rate_bpm,
        sleep_duration_minutes=payload.sleep_duration_minutes,
        hrv_rmssd_ms=payload.hrv_rmssd_ms,
    )
    summary = persist_normalized_activities(db, conn.user_id, [normalized], conflict_mode="overwrite")
    conn.last_synced_at = datetime.now(timezone.utc)
    db.commit()

    return {"status": "webhook_ingested", "provider": conn.provider.value, **summary}


@router.delete("/{provider}")
def disconnect_wearable_device(
    provider: DeviceProvider,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Revokes OAuth/webhook tokens and disconnects automatic syncing for a wearable provider."""
    conn = (
        db.query(DeviceConnection)
        .filter(
            DeviceConnection.user_id == current_user.id,
            DeviceConnection.provider == provider,
        )
        .first()
    )
    if conn:
        conn.is_connected = False
        conn.auto_sync_enabled = False
        conn.access_token = None
        db.commit()
    return {"status": "disconnected", "provider": provider.value}


@router.get("/oura/callback")
def oura_oauth_callback(
    code: str = Query(...),
    state: str = Query(default="omnifit_1"),
    db: Session = Depends(get_db),
):
    """Exchanges Oura OAuth2 authorization code for live access/refresh tokens and pulls 7d telemetry."""
    client_id = os.getenv("OURA_CLIENT_ID")
    client_secret = os.getenv("OURA_CLIENT_SECRET")
    redirect_uri = os.getenv("OURA_REDIRECT_URI", "http://localhost:8000/api/v1/devices/oura/callback")
    frontend_url = os.getenv("FRONTEND_APP_URL", "http://localhost:5173")

    if not client_id or not client_secret:
        raise HTTPException(status_code=400, detail="OURA_CLIENT_ID / OURA_CLIENT_SECRET missing in .env")

    try:
        user_id = int(state.replace("omnifit_", ""))
    except ValueError:
        user_id = 1

    with httpx.Client(timeout=10.0) as http:
        token_res = http.post(
            "https://api.ouraring.com/oauth/token",
            data={
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": redirect_uri,
                "client_id": client_id,
                "client_secret": client_secret,
            },
            headers={"User-Agent": "OmniFitSync/1.0"},
        )
        if token_res.status_code != 200:
            raise HTTPException(status_code=400, detail=f"Oura token exchange failed: {token_res.text}")
        tokens = token_res.json()

    conn = (
        db.query(DeviceConnection)
        .filter(DeviceConnection.user_id == user_id, DeviceConnection.provider == DeviceProvider.OURA)
        .first()
    )
    if not conn:
        conn = DeviceConnection(
            user_id=user_id,
            provider=DeviceProvider.OURA,
            webhook_token=secrets.token_hex(16),
        )
        db.add(conn)

    conn.connection_mode = "OAUTH2_LIVE"
    conn.is_connected = True
    conn.auto_sync_enabled = True
    conn.access_token = tokens.get("access_token")
    conn.refresh_token = tokens.get("refresh_token")
    conn.last_synced_at = datetime.now(timezone.utc)
    db.commit()

    # Pull live 7-day Oura Sleep, HRV, and Workouts right away
    live_payloads = _pull_live_oura_api_v2(conn.access_token)
    if live_payloads:
        persist_normalized_activities(db, user_id, live_payloads, conflict_mode="overwrite")

    return RedirectResponse(url=f"{frontend_url}?oura=connected")

