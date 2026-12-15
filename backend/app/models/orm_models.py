import enum
from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
)
from sqlalchemy.orm import declarative_base, relationship

Base = declarative_base()


class UserRole(str, enum.Enum):
    ATHLETE = "ATHLETE"
    COACH = "COACH"


class SourceFormat(str, enum.Enum):
    GARMIN_FIT = "GARMIN_FIT"
    APPLE_XML = "APPLE_XML"
    SPATIAL_GPX = "SPATIAL_GPX"
    MANUAL_LOG = "MANUAL_LOG"
    OURA_API = "OURA_API"
    GARMIN_CLOUD = "GARMIN_CLOUD"
    APPLE_WEBHOOK = "APPLE_WEBHOOK"
    SAMSUNG_HEALTH = "SAMSUNG_HEALTH"


class DeviceProvider(str, enum.Enum):
    OURA = "OURA"
    GARMIN = "GARMIN"
    APPLE = "APPLE"
    SAMSUNG = "SAMSUNG"


class User(Base):
    """Stores Athlete and Coach accounts, verification tokens, and biometric baselines."""
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(Enum(UserRole), nullable=False, default=UserRole.ATHLETE)
    is_verified = Column(Boolean, default=False, nullable=False)
    verification_token = Column(String(6), nullable=True)
    token_expires_at = Column(DateTime(timezone=True), nullable=True)

    birth_year = Column(Integer, nullable=True)
    biological_sex = Column(String(20), nullable=True)
    height_cm = Column(Float, nullable=True)
    weight_kg = Column(Float, nullable=True)
    target_daily_active_calories = Column(Integer, default=600, nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    activities = relationship("Activity", back_populates="athlete", cascade="all, delete-orphan")
    devices = relationship("DeviceConnection", back_populates="athlete", cascade="all, delete-orphan")


class CoachClientLink(Base):
    """Manages authorized Coach-to-Athlete data access relationships."""
    __tablename__ = "coach_client_links"

    id = Column(Integer, primary_key=True, index=True)
    coach_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    athlete_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    is_approved = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class DeviceConnection(Base):
    """Stores OAuth2 tokens and mobile webhook credentials for automatic device syncing."""
    __tablename__ = "device_connections"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    provider = Column(Enum(DeviceProvider), nullable=False)
    connection_mode = Column(String(40), nullable=False, default="CLOUD_SANDBOX")
    is_connected = Column(Boolean, default=True, nullable=False)
    auto_sync_enabled = Column(Boolean, default=True, nullable=False)
    access_token = Column(String(512), nullable=True)
    refresh_token = Column(String(512), nullable=True)
    webhook_token = Column(String(64), unique=True, nullable=True, index=True)
    last_synced_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    athlete = relationship("User", back_populates="devices")


class Activity(Base):
    """Stores normalized workout or sleep summary sessions across all ecosystems."""
    __tablename__ = "activities"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    source_format = Column(Enum(SourceFormat), nullable=False)
    activity_type = Column(String(50), nullable=False)
    start_time_utc = Column(DateTime(timezone=True), nullable=False, index=True)
    end_time_utc = Column(DateTime(timezone=True), nullable=False)
    duration_minutes = Column(Float, nullable=False)
    active_calories_kcal = Column(Float, default=0.0, nullable=False)
    avg_heart_rate_bpm = Column(Float, nullable=True)
    sleep_duration_minutes = Column(Float, default=0.0, nullable=False)
    hrv_rmssd_ms = Column(Float, nullable=True)
    raw_backup_gcs_uri = Column(String(512), nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    athlete = relationship("User", back_populates="activities")
    biometrics = relationship(
        "BiometricPoint",
        back_populates="activity",
        cascade="all, delete-orphan",
    )

    __table_args__ = (
        Index("ix_activities_user_start", "user_id", "start_time_utc"),
    )


class BiometricPoint(Base):
    """Stores second-by-second granular telemetry points for drill-down visualizations."""
    __tablename__ = "biometric_points"

    id = Column(Integer, primary_key=True, index=True)
    activity_id = Column(Integer, ForeignKey("activities.id", ondelete="CASCADE"), nullable=False, index=True)
    timestamp_utc = Column(DateTime(timezone=True), nullable=False)
    heart_rate_bpm = Column(Integer, nullable=True)
    latitude_deg = Column(Float, nullable=True)
    longitude_deg = Column(Float, nullable=True)
    instant_calories_kcal = Column(Float, nullable=True)

    activity = relationship("Activity", back_populates="biometrics")


class CoachingComment(Base):
    """Stores up to 500-character Coach feedback notes pinned to an Athlete date block (FR18)."""
    __tablename__ = "coaching_comments"

    id = Column(Integer, primary_key=True, index=True)
    coach_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    athlete_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    target_date = Column(String(10), nullable=False, index=True)
    comment_text = Column(String(500), nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
