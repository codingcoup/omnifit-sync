from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Literal
import math

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.orm_models import Activity, BiometricPoint, SourceFormat, User
from app.services.security import get_current_user

router = APIRouter(prefix="/api/v1/dashboard", tags=["Athlete Dashboard Analytics"])

WindowRange = Literal["7d", "30d", "12m"]
WINDOW_DAYS = {"7d": 7, "30d": 30, "12m": 365}


def _pct_deviation(current_val: float, baseline_val: float) -> float:
    if baseline_val <= 0:
        return 0.0
    return round(((current_val - baseline_val) / baseline_val) * 100.0, 1)


@router.get("/metrics")
def get_dashboard_metrics(
    window: WindowRange = Query(default="30d"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Aggregates rolling 7d/30d/12m time-series charts and +/-25% deviation badges (FR10-FR13)."""
    now = datetime.now(timezone.utc)
    days = WINDOW_DAYS[window]
    window_start = now - timedelta(days=days)
    baseline_start = now - timedelta(days=30)

    all_recent = (
        db.query(Activity)
        .filter(
            Activity.user_id == current_user.id,
            Activity.start_time_utc >= min(window_start, baseline_start),
        )
        .order_by(Activity.start_time_utc.asc())
        .all()
    )

    def _to_utc(dt: datetime) -> datetime:
        return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)

    window_acts = [a for a in all_recent if _to_utc(a.start_time_utc) >= window_start]
    baseline_acts = [a for a in all_recent if _to_utc(a.start_time_utc) >= baseline_start]

    # Group daily exertion & sleep/HRV recovery series (FR11, FR12)
    daily_buckets = defaultdict(lambda: {
        "date": "",
        "active_calories_kcal": 0.0,
        "workout_minutes": 0.0,
        "sleep_minutes": 0.0,
        "hrv_values": [],
        "hr_values": [],
        "sources": set(),
    })

    for act in window_acts:
        day_key = _to_utc(act.start_time_utc).strftime("%Y-%m-%d")
        bucket = daily_buckets[day_key]
        bucket["date"] = day_key
        bucket["active_calories_kcal"] += float(act.active_calories_kcal or 0.0)
        if (act.activity_type or "").lower() != "sleep":
            bucket["workout_minutes"] += float(act.duration_minutes or 0.0)
        bucket["sleep_minutes"] += float(act.sleep_duration_minutes or 0.0)
        if act.hrv_rmssd_ms:
            bucket["hrv_values"].append(float(act.hrv_rmssd_ms))
        if act.avg_heart_rate_bpm:
            bucket["hr_values"].append(float(act.avg_heart_rate_bpm))
        bucket["sources"].add(act.source_format.value if hasattr(act.source_format, "value") else str(act.source_format))

    series = []
    for day_key in sorted(daily_buckets.keys()):
        b = daily_buckets[day_key]
        avg_hrv = round(sum(b["hrv_values"]) / len(b["hrv_values"]), 1) if b["hrv_values"] else None
        avg_hr = round(sum(b["hr_values"]) / len(b["hr_values"]), 1) if b["hr_values"] else None
        sleep_hrs = round(b["sleep_minutes"] / 60.0, 2)
        recovery_ratio = round((avg_hrv / sleep_hrs), 2) if (avg_hrv and sleep_hrs > 0) else None
        series.append({
            "date": day_key,
            "active_calories_kcal": round(b["active_calories_kcal"], 1),
            "target_calories_kcal": current_user.target_daily_active_calories,
            "workout_minutes": round(b["workout_minutes"], 1),
            "sleep_minutes": round(b["sleep_minutes"], 1),
            "sleep_hours": sleep_hrs,
            "hrv_rmssd_ms": avg_hrv,
            "avg_heart_rate_bpm": avg_hr,
            "recovery_ratio": recovery_ratio,
            "sources": sorted(list(b["sources"])),
        })

    # Compute rolling 30-day active-day averages vs current window averages for FR13 (+/-25% alert badge)
    base_days = defaultdict(lambda: {"kcal": 0.0, "sleep": 0.0, "hrv": []})
    for a in baseline_acts:
        dk = _to_utc(a.start_time_utc).strftime("%Y-%m-%d")
        base_days[dk]["kcal"] += float(a.active_calories_kcal or 0.0)
        base_days[dk]["sleep"] += float(a.sleep_duration_minutes or 0.0)
        if a.hrv_rmssd_ms:
            base_days[dk]["hrv"].append(float(a.hrv_rmssd_ms))

    kcal_days_30 = [v["kcal"] for v in base_days.values() if v["kcal"] > 0]
    sleep_days_30 = [v["sleep"] for v in base_days.values() if v["sleep"] > 0]
    hrv_vals_30 = [x for v in base_days.values() for x in v["hrv"]]

    baseline_30d_kcal = round(sum(kcal_days_30) / len(kcal_days_30), 1) if kcal_days_30 else 0.0
    baseline_30d_sleep = round(sum(sleep_days_30) / len(sleep_days_30), 1) if sleep_days_30 else 0.0
    baseline_30d_hrv = round(sum(hrv_vals_30) / len(hrv_vals_30), 1) if hrv_vals_30 else 0.0

    win_kcal_days = [d["active_calories_kcal"] for d in series if d["active_calories_kcal"] > 0]
    win_sleep_days = [d["sleep_minutes"] for d in series if d["sleep_minutes"] > 0]
    win_hrv_days = [d["hrv_rmssd_ms"] for d in series if d["hrv_rmssd_ms"] is not None]

    current_avg_kcal = round(sum(win_kcal_days) / len(win_kcal_days), 1) if win_kcal_days else 0.0
    current_avg_sleep = round(sum(win_sleep_days) / len(win_sleep_days), 1) if win_sleep_days else 0.0
    current_avg_hrv = round(sum(win_hrv_days) / len(win_hrv_days), 1) if win_hrv_days else 0.0

    kcal_dev = _pct_deviation(current_avg_kcal, baseline_30d_kcal)
    sleep_dev = _pct_deviation(current_avg_sleep, baseline_30d_sleep)
    hrv_dev = _pct_deviation(current_avg_hrv, baseline_30d_hrv)

    def _build_alert(metric_name: str, dev_pct: float):
        return {
            "metric": metric_name,
            "deviation_pct": dev_pct,
            "is_alert": abs(dev_pct) > 25.0,
            "direction": "above" if dev_pct > 25.0 else ("below" if dev_pct < -25.0 else "normal"),
        }

    return {
        "window": window,
        "target_daily_active_calories": current_user.target_daily_active_calories,
        "summary": {
            "total_sessions": len(window_acts),
            "cumulative_active_calories_kcal": round(sum(d["active_calories_kcal"] for d in series), 1),
            "avg_daily_active_calories_kcal": current_avg_kcal,
            "avg_sleep_minutes": current_avg_sleep,
            "avg_hrv_rmssd_ms": current_avg_hrv,
            "baseline_30d": {
                "active_calories_kcal": baseline_30d_kcal,
                "sleep_minutes": baseline_30d_sleep,
                "hrv_rmssd_ms": baseline_30d_hrv,
            },
        },
        "alerts": [
            _build_alert("Active Calories", kcal_dev),
            _build_alert("Sleep Duration", sleep_dev),
            _build_alert("HRV Recovery", hrv_dev),
        ],
        "series": series,
    }


@router.get("/activities/{activity_id}/biometrics")
def get_activity_biometric_stream(
    activity_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Returns second-by-second telemetry points for granular chart drill-down."""
    activity = (
        db.query(Activity)
        .filter(Activity.id == activity_id, Activity.user_id == current_user.id)
        .first()
    )
    if not activity:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Activity not found.")

    points = (
        db.query(BiometricPoint)
        .filter(BiometricPoint.activity_id == activity.id)
        .order_by(BiometricPoint.timestamp_utc.asc())
        .all()
    )

    return {
        "activity_id": activity.id,
        "activity_type": activity.activity_type,
        "source_format": activity.source_format.value if hasattr(activity.source_format, "value") else str(activity.source_format),
        "start_time_utc": activity.start_time_utc,
        "duration_minutes": activity.duration_minutes,
        "active_calories_kcal": activity.active_calories_kcal,
        "avg_heart_rate_bpm": activity.avg_heart_rate_bpm,
        "points": [
            {
                "timestamp_utc": pt.timestamp_utc.isoformat(),
                "elapsed_sec": idx * 10,
                "heart_rate_bpm": pt.heart_rate_bpm,
                "latitude_deg": pt.latitude_deg,
                "longitude_deg": pt.longitude_deg,
            }
            for idx, pt in enumerate(points)
        ],
    }


@router.post("/seed-demo", status_code=status.HTTP_201_CREATED)
def seed_demo_timeseries(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Seeds 14 days of realistic multi-ecosystem workouts + sleep/HRV recovery data for dashboard charts."""
    now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    formats = [SourceFormat.GARMIN_FIT, SourceFormat.APPLE_XML, SourceFormat.SPATIAL_GPX, SourceFormat.MANUAL_LOG]
    types = ["Run", "Cycle", "Strength", "Run", "Swim", "Walk", "Cycle"]
    created = 0

    for offset in range(14, 0, -1):
        day_dt = now - timedelta(days=offset)
        # Skip if day already has seeded workout near 13:00 UTC
        exists = (
            db.query(Activity)
            .filter(
                Activity.user_id == current_user.id,
                Activity.start_time_utc >= day_dt.replace(hour=0),
                Activity.start_time_utc <= day_dt.replace(hour=23),
            )
            .first()
        )
        if exists:
            continue

        # Spike last 3 days by +35% calories to demonstrate FR13 (+/-25% alert badge)
        spike = 1.38 if offset <= 3 else 1.0
        dur = 42.0 + (offset % 4) * 12.0
        kcal = round((480.0 + (offset % 5) * 65.0) * spike, 1)
        avg_hr = 142.0 + (offset % 6) * 4.0
        sleep_mins = 430.0 + ((offset % 5) - 2) * 22.0
        hrv_ms = round(54.0 + math.sin(offset) * 9.5 - (6.0 if offset <= 2 else 0.0), 1)

        act_start = day_dt.replace(hour=13)
        act = Activity(
            user_id=current_user.id,
            source_format=formats[offset % len(formats)],
            activity_type=types[offset % len(types)],
            start_time_utc=act_start,
            end_time_utc=act_start + timedelta(minutes=dur),
            duration_minutes=dur,
            active_calories_kcal=kcal,
            avg_heart_rate_bpm=avg_hr,
            sleep_duration_minutes=sleep_mins,
            hrv_rmssd_ms=hrv_ms,
        )
        db.add(act)
        db.flush()

        # Attach 24 granular telemetry points for drill-down chart
        for i in range(24):
            pt_hr = int(round(avg_hr - 12 + 18 * math.sin(i / 3.5) + (i * 0.4)))
            db.add(
                BiometricPoint(
                    activity_id=act.id,
                    timestamp_utc=act_start + timedelta(seconds=i * 60),
                    heart_rate_bpm=pt_hr,
                    latitude_deg=round(31.1350 + i * 0.00045, 6),
                    longitude_deg=round(-97.7850 + i * 0.00055, 6),
                )
            )
        created += 1

    db.commit()
    return {"status": "seeded", "days_inserted": created}
