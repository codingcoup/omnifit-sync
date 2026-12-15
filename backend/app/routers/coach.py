from datetime import datetime, timedelta, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.orm_models import (
    Activity,
    BiometricPoint,
    CoachClientLink,
    CoachingComment,
    User,
    UserRole,
)
from app.services.security import get_current_user, hash_password

router = APIRouter(prefix="/api/v1/coach", tags=["Coach's Corner (FR14-FR19)"])


class LinkRequestPayload(BaseModel):
    athlete_email: EmailStr


class LinkDecisionPayload(BaseModel):
    approve: bool


class TargetCaloriesPayload(BaseModel):
    target_daily_active_calories: int = Field(..., ge=100, le=10000)


class CoachCommentPayload(BaseModel):
    target_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    comment_text: str = Field(..., min_length=1, max_length=500)


def _verify_approved_coach_link(db: Session, coach_id: int, athlete_id: int) -> User:
    link = (
        db.query(CoachClientLink)
        .filter(
            CoachClientLink.coach_id == coach_id,
            CoachClientLink.athlete_id == athlete_id,
            CoachClientLink.is_approved.is_(True),
        )
        .first()
    )
    if not link:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Athlete has not approved Coach data linkage (FR15/FR16).",
        )
    athlete = db.query(User).filter(User.id == athlete_id).first()
    if not athlete:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Athlete not found.")
    return athlete


@router.post("/link-request", status_code=status.HTTP_201_CREATED)
def create_coach_linkage_request(
    payload: LinkRequestPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Creates an outbound Coach->Athlete linkage request; blocked until approved (FR15)."""
    if current_user.role != UserRole.COACH:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Coach role required.")

    athlete = db.query(User).filter(User.email == payload.athlete_email.lower().strip()).first()
    if not athlete or athlete.role != UserRole.ATHLETE:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Athlete email not found.")

    existing = (
        db.query(CoachClientLink)
        .filter(CoachClientLink.coach_id == current_user.id, CoachClientLink.athlete_id == athlete.id)
        .first()
    )
    if existing:
        return {
            "link_id": existing.id,
            "athlete_email": athlete.email,
            "is_approved": existing.is_approved,
            "status": "approved" if existing.is_approved else "pending_approval",
        }

    new_link = CoachClientLink(coach_id=current_user.id, athlete_id=athlete.id, is_approved=False)
    db.add(new_link)
    db.commit()
    db.refresh(new_link)
    return {
        "link_id": new_link.id,
        "athlete_id": athlete.id,
        "athlete_email": athlete.email,
        "is_approved": False,
        "status": "pending_approval",
    }


@router.get("/my-requests")
def list_athlete_coach_requests(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Lists pending and approved Coach linkage requests for the signed-in Athlete (FR16)."""
    links = db.query(CoachClientLink).filter(CoachClientLink.athlete_id == current_user.id).all()
    items = []
    for lk in links:
        coach = db.query(User).filter(User.id == lk.coach_id).first()
        items.append(
            {
                "link_id": lk.id,
                "coach_id": lk.coach_id,
                "coach_email": coach.email if coach else f"coach_{lk.coach_id}@omnifitsync.com",
                "is_approved": lk.is_approved,
                "created_at": lk.created_at.isoformat() if lk.created_at else None,
            }
        )
    return {"requests": items}


@router.post("/requests/{link_id}/respond")
def respond_to_coach_request(
    link_id: int,
    decision: LinkDecisionPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Allows an Athlete to explicitly approve or revoke Coach access privileges at any time (FR16)."""
    link = (
        db.query(CoachClientLink)
        .filter(CoachClientLink.id == link_id, CoachClientLink.athlete_id == current_user.id)
        .first()
    )
    if not link:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Linkage request not found.")

    link.is_approved = decision.approve
    db.commit()
    return {
        "link_id": link.id,
        "is_approved": link.is_approved,
        "status": "approved" if link.is_approved else "revoked",
    }


@router.get("/clients")
def list_linked_clients(
    search: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Returns searchable Coach client roster with profile initials and last-synced timestamps (FR14)."""
    if current_user.role != UserRole.COACH:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Coach role required.")

    links = db.query(CoachClientLink).filter(CoachClientLink.coach_id == current_user.id).all()
    roster = []
    for lk in links:
        athlete = db.query(User).filter(User.id == lk.athlete_id).first()
        if not athlete:
            continue
        if search and search.lower().strip() not in athlete.email.lower():
            continue

        latest_act = (
            db.query(Activity)
            .filter(Activity.user_id == athlete.id)
            .order_by(Activity.start_time_utc.desc())
            .first()
        )
        total_acts = db.query(Activity).filter(Activity.user_id == athlete.id).count() if lk.is_approved else 0
        initials = athlete.email[:2].upper()
        roster.append(
            {
                "link_id": lk.id,
                "athlete_id": athlete.id,
                "athlete_email": athlete.email,
                "avatar_initials": initials,
                "is_approved": lk.is_approved,
                "target_daily_active_calories": athlete.target_daily_active_calories if lk.is_approved else None,
                "activity_count": total_acts,
                "last_synced_at": (
                    latest_act.start_time_utc.isoformat()
                    if (lk.is_approved and latest_act)
                    else None
                ),
            }
        )
    return {"clients": roster}


@router.get("/clients/{athlete_id}/dashboard")
def coach_view_athlete_dashboard(
    athlete_id: int,
    window: str = Query(default="30d", pattern="^(7d|30d|12m)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Provides authorized Coaches with a read-only rendering of a linked Athlete's metrics (FR17)."""
    if current_user.role != UserRole.COACH:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Coach role required.")

    athlete = _verify_approved_coach_link(db, current_user.id, athlete_id)
    days = 7 if window == "7d" else (30 if window == "30d" else 365)
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)

    acts = (
        db.query(Activity)
        .filter(Activity.user_id == athlete.id, Activity.start_time_utc >= cutoff)
        .order_by(Activity.start_time_utc.desc())
        .all()
    )
    comments = (
        db.query(CoachingComment)
        .filter(CoachingComment.athlete_id == athlete.id)
        .order_by(CoachingComment.created_at.desc())
        .all()
    )

    return {
        "athlete_id": athlete.id,
        "athlete_email": athlete.email,
        "target_daily_active_calories": athlete.target_daily_active_calories,
        "window": window,
        "activities": [
            {
                "id": a.id,
                "source_format": a.source_format.value,
                "activity_type": a.activity_type,
                "start_time_utc": a.start_time_utc.isoformat(),
                "duration_minutes": round(a.duration_minutes, 1),
                "active_calories_kcal": round(a.active_calories_kcal, 1),
                "avg_heart_rate_bpm": a.avg_heart_rate_bpm,
                "sleep_duration_minutes": round(a.sleep_duration_minutes, 1),
                "hrv_rmssd_ms": a.hrv_rmssd_ms,
                "raw_backup_gcs_uri": a.raw_backup_gcs_uri,
            }
            for a in acts
        ],
        "comments": [
            {
                "id": c.id,
                "target_date": c.target_date,
                "comment_text": c.comment_text,
                "created_at": c.created_at.isoformat() if c.created_at else None,
            }
            for c in comments
        ],
    }


@router.get("/clients/{athlete_id}/activities/{activity_id}/biometrics")
def coach_drilldown_athlete_biometrics(
    athlete_id: int,
    activity_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Provides authorized Coaches with second-by-second biometric drill-down streams (FR17)."""
    if current_user.role != UserRole.COACH:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Coach role required.")
    _verify_approved_coach_link(db, current_user.id, athlete_id)

    act = db.query(Activity).filter(Activity.id == activity_id, Activity.user_id == athlete_id).first()
    if not act:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Activity not found.")

    pts = (
        db.query(BiometricPoint)
        .filter(BiometricPoint.activity_id == act.id)
        .order_by(BiometricPoint.timestamp_utc.asc())
        .all()
    )
    return {
        "activity_id": act.id,
        "activity_type": act.activity_type,
        "points": [
            {
                "timestamp_utc": p.timestamp_utc.isoformat(),
                "heart_rate_bpm": p.heart_rate_bpm,
                "latitude_deg": p.latitude_deg,
                "longitude_deg": p.longitude_deg,
            }
            for p in pts
        ],
    }


@router.patch("/clients/{athlete_id}/target-calories")
def coach_update_athlete_calorie_target(
    athlete_id: int,
    payload: TargetCaloriesPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Updates an approved Athlete's daily Active Calorie threshold immediately (FR19)."""
    if current_user.role != UserRole.COACH:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Coach role required.")
    athlete = _verify_approved_coach_link(db, current_user.id, athlete_id)

    athlete.target_daily_active_calories = payload.target_daily_active_calories
    db.commit()
    return {
        "athlete_id": athlete.id,
        "target_daily_active_calories": athlete.target_daily_active_calories,
        "status": "updated",
    }


@router.post("/clients/{athlete_id}/comments", status_code=status.HTTP_201_CREATED)
def coach_post_date_feedback(
    athlete_id: int,
    payload: CoachCommentPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Adds up to 500 characters of Coach feedback onto a specific Athlete calendar date (FR18)."""
    if current_user.role != UserRole.COACH:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Coach role required.")
    _verify_approved_coach_link(db, current_user.id, athlete_id)

    note = CoachingComment(
        coach_id=current_user.id,
        athlete_id=athlete_id,
        target_date=payload.target_date,
        comment_text=payload.comment_text.strip(),
    )
    db.add(note)
    db.commit()
    db.refresh(note)
    return {
        "id": note.id,
        "athlete_id": athlete_id,
        "target_date": note.target_date,
        "comment_text": note.comment_text,
    }


@router.get("/comments")
def athlete_list_my_coach_comments(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Returns Coach feedback notes left on the signed-in Athlete's calendar dates (FR18)."""
    notes = (
        db.query(CoachingComment)
        .filter(CoachingComment.athlete_id == current_user.id)
        .order_by(CoachingComment.created_at.desc())
        .all()
    )
    return {
        "comments": [
            {
                "id": n.id,
                "coach_id": n.coach_id,
                "target_date": n.target_date,
                "comment_text": n.comment_text,
                "created_at": n.created_at.isoformat() if n.created_at else None,
            }
            for n in notes
        ]
    }


@router.post("/seed-demo-coach", status_code=status.HTTP_201_CREATED)
def seed_demo_coach_handshake(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Seeds coach.dev@omnifitsync.com and sends a pending linkage request to the current Athlete for 1-click UI testing."""
    coach = db.query(User).filter(User.email == "coach.dev@omnifitsync.com").first()
    if not coach:
        coach = User(
            email="coach.dev@omnifitsync.com",
            password_hash=hash_password("OmniCoach#2026"),
            role=UserRole.COACH,
            is_verified=True,
        )
        db.add(coach)
        db.commit()
        db.refresh(coach)

    if current_user.role == UserRole.ATHLETE:
        link = (
            db.query(CoachClientLink)
            .filter(CoachClientLink.coach_id == coach.id, CoachClientLink.athlete_id == current_user.id)
            .first()
        )
        if not link:
            link = CoachClientLink(coach_id=coach.id, athlete_id=current_user.id, is_approved=False)
            db.add(link)
            db.commit()
            db.refresh(link)
        return {
            "demo_coach_email": "coach.dev@omnifitsync.com",
            "demo_coach_password": "OmniCoach#2026",
            "link_id": link.id,
            "is_approved": link.is_approved,
        }
    return {"demo_coach_email": "coach.dev@omnifitsync.com", "demo_coach_password": "OmniCoach#2026"}
