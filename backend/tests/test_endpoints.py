import io
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import get_db
from app.main import app
from app.models.orm_models import Base, User, UserRole
from app.services.security import hash_password
from tests.test_parsers import (
    SAMPLE_APPLE_XML,
    SAMPLE_GPX_XML,
    build_sample_garmin_fit_bytes,
)

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base.metadata.create_all(bind=engine)

with TestingSessionLocal() as seed_db:
    seed_db.add(
        User(
            id=1,
            email="api@omnifitsync.com",
            password_hash=hash_password("OmniFit#2026"),
            role=UserRole.ATHLETE,
            is_verified=True,
        )
    )
    seed_db.commit()


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db
client = TestClient(app)


def test_health_endpoint():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "healthy"


def test_upload_apple_xml_and_conflict_detection():
    res1 = client.post(
        "/api/v1/ingest/upload?user_id=1&conflict_mode=prompt",
        files={"file": ("export.xml", io.BytesIO(SAMPLE_APPLE_XML), "application/xml")},
    )
    assert res1.status_code == 200
    assert res1.json()["inserted_count"] == 2

    res2 = client.post(
        "/api/v1/ingest/upload?user_id=1&conflict_mode=prompt",
        files={"file": ("export.xml", io.BytesIO(SAMPLE_APPLE_XML), "application/xml")},
    )
    assert res2.status_code == 409


def test_upload_garmin_fit_and_gpx_endpoints():
    fit_bytes = build_sample_garmin_fit_bytes()
    fit_res = client.post(
        "/api/v1/ingest/upload?user_id=1&conflict_mode=prompt",
        files={"file": ("morning_run.fit", io.BytesIO(fit_bytes), "application/octet-stream")},
    )
    assert fit_res.status_code == 200
    assert fit_res.json()["source_format"] == "GARMIN_FIT"
    assert fit_res.json()["inserted_count"] == 1

    gpx_res = client.post(
        "/api/v1/ingest/upload?user_id=1&conflict_mode=prompt",
        files={"file": ("tempo_route.gpx", io.BytesIO(SAMPLE_GPX_XML), "application/gpx+xml")},
    )
    assert gpx_res.status_code == 200
    assert gpx_res.json()["source_format"] == "SPATIAL_GPX"
    assert gpx_res.json()["inserted_count"] == 1


def test_week4_auth_register_verify_login_and_athlete_profile():
    bad_pw = client.post(
        "/api/v1/auth/register",
        json={"email": "runner@omnifitsync.com", "password": "weakpassword", "role": "ATHLETE"},
    )
    assert bad_pw.status_code == 422

    reg_res = client.post(
        "/api/v1/auth/register",
        json={"email": "runner@omnifitsync.com", "password": "StrongRun#2026", "role": "ATHLETE"},
    )
    assert reg_res.status_code == 201
    token_6 = reg_res.json()["verification_token_preview"]
    assert len(token_6) == 6

    early_login = client.post(
        "/api/v1/auth/login",
        json={"email": "runner@omnifitsync.com", "password": "StrongRun#2026"},
    )
    assert early_login.status_code == 403

    ver_res = client.post(
        "/api/v1/auth/verify-email",
        json={"email": "runner@omnifitsync.com", "token": token_6},
    )
    assert ver_res.status_code == 200
    assert ver_res.json()["status"] == "verified"

    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "runner@omnifitsync.com", "password": "StrongRun#2026"},
    )
    assert login_res.status_code == 200
    jwt_token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {jwt_token}"}

    prof_res = client.put(
        "/api/v1/auth/profile",
        headers=headers,
        json={
            "birth_year": 1994,
            "biological_sex": "Male",
            "height_cm": 180.5,
            "weight_kg": 78.2,
            "target_daily_active_calories": 750,
        },
    )
    assert prof_res.status_code == 200
    assert prof_res.json()["target_daily_active_calories"] == 750


def test_week4_secured_upload_endpoints_enforce_jwt():
    unauth = client.post(
        "/api/v1/upload/garmin",
        files={"file": ("workout.fit", io.BytesIO(build_sample_garmin_fit_bytes()), "application/octet-stream")},
    )
    assert unauth.status_code == 401

    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "api@omnifitsync.com", "password": "OmniFit#2026"},
    )
    assert login_res.status_code == 200
    headers = {"Authorization": f"Bearer {login_res.json()['access_token']}"}

    auth_upload = client.post(
        "/api/v1/upload/garmin?conflict_mode=overwrite",
        headers=headers,
        files={"file": ("workout.fit", io.BytesIO(build_sample_garmin_fit_bytes()), "application/octet-stream")},
    )
    assert auth_upload.status_code == 200
    assert auth_upload.json()["status"] == "success"



def test_week6_dashboard_metrics_and_drilldown():
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": "dash.athlete@omnifitsync.com", "password": "DashUser#2026", "role": "ATHLETE"},
    )
    if reg.status_code == 201:
        token_code = reg.json()["verification_token_preview"]
        client.post(
            "/api/v1/auth/verify-email",
            json={"email": "dash.athlete@omnifitsync.com", "token": token_code},
        )

    login = client.post(
        "/api/v1/auth/login",
        json={"email": "dash.athlete@omnifitsync.com", "password": "DashUser#2026"},
    )
    assert login.status_code == 200
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    seed_res = client.post("/api/v1/dashboard/seed-demo", headers=headers)
    assert seed_res.status_code == 201

    for win in ("7d", "30d", "12m"):
        res = client.get(f"/api/v1/dashboard/metrics?window={win}", headers=headers)
        assert res.status_code == 200
        body = res.json()
        assert body["window"] == win
        assert len(body["series"]) > 0
        assert len(body["alerts"]) == 3

    acts = client.get("/api/v1/ingest/activities", headers=headers).json()["activities"]
    assert len(acts) > 0
    drill = client.get(f"/api/v1/dashboard/activities/{acts[0]['id']}/biometrics", headers=headers)
    assert drill.status_code == 200
    assert len(drill.json()["points"]) > 0


def test_connected_devices_hub_and_mobile_webhook():
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": "devices.user@omnifitsync.com", "password": "DeviceUser#2026", "role": "ATHLETE"},
    )
    if reg.status_code == 201:
        client.post(
            "/api/v1/auth/verify-email",
            json={"email": "devices.user@omnifitsync.com", "token": reg.json()["verification_token_preview"]},
        )

    login = client.post(
        "/api/v1/auth/login",
        json={"email": "devices.user@omnifitsync.com", "password": "DeviceUser#2026"},
    )
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    # Connect Oura Ring & Apple Watch
    oura_conn = client.post("/api/v1/devices/OURA/connect", headers=headers)
    assert oura_conn.status_code == 201
    assert oura_conn.json()["status"] == "connected"

    apple_conn = client.post("/api/v1/devices/APPLE/connect", headers=headers)
    assert apple_conn.status_code == 201
    webhook_path = apple_conn.json()["webhook_url"]

    # Push live telemetry via the generated Apple iOS Shortcut webhook URL
    wh_res = client.post(
        webhook_path,
        json={
            "activity_type": "Run",
            "duration_minutes": 32.0,
            "active_calories_kcal": 340.0,
            "avg_heart_rate_bpm": 151.0,
        },
    )
    assert wh_res.status_code == 201
    assert wh_res.json()["provider"] == "APPLE"

    listing = client.get("/api/v1/devices", headers=headers).json()["devices"]
    connected = [d["provider"] for d in listing if d["is_connected"]]
    assert "OURA" in connected and "APPLE" in connected


def test_week7_coach_corner_rbac_and_gcs_backup():
    from app.services.gcs_backup import archive_raw_telemetry_file

    # Verify GCS pre-parse backup fallback generates deterministic URI and saves raw bytes
    backup_uri = archive_raw_telemetry_file(1, "week7_ride.fit", b"\x0e\x10FIT_RAW_BYTES")
    assert "omnifit-raw-backup" in backup_uri

    # Register & verify Athlete + Coach accounts
    for email, pw, role in [
        ("athlete.w7@omnifitsync.com", "AthleteW7#2026", "ATHLETE"),
        ("coach.w7@omnifitsync.com", "CoachW7#2026", "COACH"),
    ]:
        r = client.post("/api/v1/auth/register", json={"email": email, "password": pw, "role": role})
        if r.status_code == 201:
            client.post(
                "/api/v1/auth/verify-email",
                json={"email": email, "token": r.json()["verification_token_preview"]},
            )

    ath_tok = client.post(
        "/api/v1/auth/login",
        json={"email": "athlete.w7@omnifitsync.com", "password": "AthleteW7#2026"},
    ).json()["access_token"]
    coach_tok = client.post(
        "/api/v1/auth/login",
        json={"email": "coach.w7@omnifitsync.com", "password": "CoachW7#2026"},
    ).json()["access_token"]

    ath_headers = {"Authorization": f"Bearer {ath_tok}"}
    coach_headers = {"Authorization": f"Bearer {coach_tok}"}

    # FR15: Coach sends linkage request; pre-approval read must be blocked with 403 (TC-05)
    req = client.post(
        "/api/v1/coach/link-request",
        json={"athlete_email": "athlete.w7@omnifitsync.com"},
        headers=coach_headers,
    )
    assert req.status_code == 201
    link_id = req.json()["link_id"]
    athlete_id = req.json()["athlete_id"]

    denied = client.get(f"/api/v1/coach/clients/{athlete_id}/dashboard", headers=coach_headers)
    assert denied.status_code == 403

    # FR16: Athlete approves linkage request
    appr = client.post(
        f"/api/v1/coach/requests/{link_id}/respond",
        json={"approve": True},
        headers=ath_headers,
    )
    assert appr.status_code == 200 and appr.json()["is_approved"] is True

    # FR14, FR17, FR18, FR19: Coach views roster, updates target calories (600 -> 800), posts 500-char note
    roster = client.get("/api/v1/coach/clients?search=athlete.w7", headers=coach_headers)
    assert roster.status_code == 200 and len(roster.json()["clients"]) == 1

    cal = client.patch(
        f"/api/v1/coach/clients/{athlete_id}/target-calories",
        json={"target_daily_active_calories": 800},
        headers=coach_headers,
    )
    assert cal.status_code == 200 and cal.json()["target_daily_active_calories"] == 800

    note = client.post(
        f"/api/v1/coach/clients/{athlete_id}/comments",
        json={"target_date": "2026-12-15", "comment_text": "Great aerobic consistency—raising target to 800 kcal!"},
        headers=coach_headers,
    )
    assert note.status_code == 201

    dash = client.get(f"/api/v1/coach/clients/{athlete_id}/dashboard", headers=coach_headers)
    assert dash.status_code == 200 and dash.json()["target_daily_active_calories"] == 800

    # FR16: Athlete revokes access; Coach is immediately blocked again (403)
    rev = client.post(
        f"/api/v1/coach/requests/{link_id}/respond",
        json={"approve": False},
        headers=ath_headers,
    )
    assert rev.status_code == 200 and rev.json()["is_approved"] is False
    assert client.get(f"/api/v1/coach/clients/{athlete_id}/dashboard", headers=coach_headers).status_code == 403
