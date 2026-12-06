from datetime import datetime, timezone


def _utcnow():
    """Return naive UTC datetime (compatible with SQLAlchemy DateTime columns)."""
    return datetime.now(timezone.utc).replace(tzinfo=None)

from database import Base
from sqlalchemy import JSON, Boolean, Column, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import relationship


class Document(Base):
    __tablename__ = "documents"

    id = Column(Integer, primary_key=True, index=True)
    filename = Column(String(255), index=True)
    year = Column(Integer)
    data_year = Column(Integer, nullable=True)
    status = Column(String(50), default="ready")  # ready, error (tanpa mesin ekstrak)
    created_at = Column(DateTime, default=_utcnow)

    tables = relationship("DataTable", back_populates="document", cascade="all, delete-orphan")

class DataTable(Base):
    """Tabel data portal statistik."""
    __tablename__ = "data_tables"

    id = Column(Integer, primary_key=True, index=True)
    document_id = Column(Integer, ForeignKey("documents.id"))
    table_name = Column(String(255), index=True) # e.g. "Tabel_1.1.1"
    source_path = Column(String(500))
    headers = Column(JSON)  # Daftar nama kolom (urutan asli) — disimpan agar alur data tidak bergantung file CSV
    units = Column(JSON)    # Satuan per kolom
    years = Column(JSON)    # Tahun per kolom

    document = relationship("Document", back_populates="tables")
    rows = relationship("TableRow", back_populates="table", cascade="all, delete-orphan")

class TableRow(Base):
    __tablename__ = "table_rows"

    id = Column(Integer, primary_key=True, index=True)
    table_id = Column(Integer, ForeignKey("data_tables.id"), index=True)
    data = Column(JSON) # Stores dict of column_name: value natively in DB
    is_anomaly = Column(Boolean, default=False)
    sort_order = Column(Integer, index=True) # Urutan tampil (menunjang insert di posisi tertentu)

    table = relationship("DataTable", back_populates="rows")

class UserSession(Base):
    __tablename__ = "user_sessions"

    id = Column(String(64), primary_key=True)  # session_id (token_hex)
    role = Column(String(20), nullable=False, default="pegawai")
    created_at = Column(DateTime, default=_utcnow)
    last_active = Column(DateTime, default=_utcnow, onupdate=_utcnow)

class ActivityLog(Base):
    __tablename__ = "activity_logs"

    id = Column(Integer, primary_key=True, index=True)
    timestamp = Column(DateTime, default=_utcnow, index=True)
    action = Column(String(50), index=True)
    target = Column(String(255))
    detail = Column(JSON)

class SystemConfig(Base):
    __tablename__ = "system_config"

    key = Column(String(100), primary_key=True)
    value = Column(String(500), nullable=False, default="")
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)

class LoginAttempt(Base):
    """Percobaan login admin per IP — dipakai rate limiter anti brute-force."""
    __tablename__ = "login_attempts"

    ip = Column(String(45), primary_key=True)  # IPv4 (15) / IPv6 (45)
    failed_count = Column(Integer, nullable=False, default=0)
    last_failed_at = Column(DateTime, nullable=False, default=_utcnow)
    lock_until = Column(DateTime, nullable=True)
