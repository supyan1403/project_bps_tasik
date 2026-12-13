import logging
import os
import sys
import threading
import time
from contextlib import asynccontextmanager
from urllib.parse import urlsplit

logger = logging.getLogger(__name__)

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from sqlalchemy import inspect, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import models
from database import SessionLocal, engine, get_db

try:
    models.Base.metadata.create_all(bind=engine)
except SQLAlchemyError as e:
    print(f"[db] Peringatan create_all dilewati atau izin terbatas: {e}")

# ===== MIGRASI KOLOM BARU (idempoten) =====
def migrate_db_columns():
    """Tambahkan kolom baru ke tabel yang sudah ada tanpa menghapus data.
    Diperlukan karena create_all tidak menambah kolom ke tabel lama
    (headers/units/years di data_tables, sort_order di table_rows)."""
    inspector = inspect(engine)
    with engine.begin() as conn:
        existing_docs = {c["name"] for c in inspector.get_columns("documents")}
        if "data_year" not in existing_docs:
            conn.execute(text("ALTER TABLE documents ADD COLUMN data_year INTEGER"))
        existing_dt = {c["name"] for c in inspector.get_columns("data_tables")}
        for col, coltype in [("headers", "JSON"), ("units", "JSON"), ("years", "JSON")]:
            if col not in existing_dt:
                conn.execute(text(f"ALTER TABLE data_tables ADD COLUMN {col} {coltype}"))
        existing_tr = {c["name"] for c in inspector.get_columns("table_rows")}
        if "sort_order" not in existing_tr:
            conn.execute(text("ALTER TABLE table_rows ADD COLUMN sort_order INTEGER"))

try:
    migrate_db_columns()
    print("[migrate] Kolom database diverifikasi/diperbarui.")
except SQLAlchemyError as e:
    print(f"[migrate] Peringatan: gagal memigrasi kolom database: {e}")

# ===== MIGRASI INDEX (idempoten) =====
def migrate_db_indexes():
    """Buat index yang dideklarasikan di model namun belum ada di DB lama.

    create_all hanya membuat tabel yang belum ada; index tambahan pada tabel
    lama (kolom bertanda index=True, termasuk FK table_rows.table_id yang
    sebelumnya tanpa index sehingga pembacaan baris selalu sequential scan)."""
    # Buang koneksi pool lama lebih dulu: koneksi yang menyimpan bayangan skema
    # pra-DDL bisa menolak CREATE INDEX dengan galat "sudah ada" meski file DB
    # sebenarnya belum punya index tersebut.
    engine.dispose()
    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())
    # IF NOT EXISTS mencegah balapan dua worker uvicorn saat startup: worker
    # kedua cukup no-op, bukan galat "sudah ada" atau deadlock lintas transaksi.
    if_not = "IF NOT EXISTS " if engine.dialect.name in ("postgresql", "sqlite") else ""
    for table in models.Base.metadata.sorted_tables:
        if table.name not in existing_tables:
            continue
        existing_idx = {ix["name"] for ix in inspector.get_indexes(table.name)}
        for index in table.indexes:
            if not index.name or index.name in existing_idx:
                continue
            cols = ", ".join(c.name for c in index.columns)
            try:
                with engine.begin() as conn:
                    conn.execute(text(f"CREATE INDEX {if_not}{index.name} ON {table.name} ({cols})"))
                print(f"[migrate] Index dibuat: {index.name} ON {table.name}({cols})")
            except SQLAlchemyError as e:
                # Kemungkinan besar worker lain baru saja membuat index yang sama.
                print(f"[migrate] Lewati {index.name}: {e}")

try:
    migrate_db_indexes()
    print("[migrate] Index database diverifikasi/ditambahkan.")
except SQLAlchemyError as e:
    print(f"[migrate] Peringatan: gagal membuat index database: {e}")

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Lifecycle startup dan shutdown aplikasi."""
    try:
        _db = next(get_db())
        _clean_expired_sessions(_db)
        _db.close()
    except (SQLAlchemyError, RuntimeError) as _e:
        logger.warning(f"Gagal membersihkan sesi kedaluwarsa: {_e}")
    yield

# Konsisten dengan database.py & auth.py: SIPEDAS_DOMAIN terisi = produksi.
_PROD_DOMAIN = os.environ.get("SIPEDAS_DOMAIN", "")
_IS_PRODUCTION = bool(_PROD_DOMAIN)

app = FastAPI(
    title="SIPEDAS Portal Data API",
    lifespan=lifespan,
    # Skema API lengkap hanya untuk pengembangan lokal; di produksi 404.
    docs_url=None if _IS_PRODUCTION else "/docs",
    redoc_url=None if _IS_PRODUCTION else "/redoc",
    openapi_url=None if _IS_PRODUCTION else "/openapi.json",
)

if _PROD_DOMAIN:
    _CORS_ORIGINS = [f"https://{_PROD_DOMAIN}", f"http://{_PROD_DOMAIN}"]
else:
    _CORS_ORIGINS = ["http://127.0.0.1:8000", "http://localhost:8000"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
# Kompresi GZip otomatis untuk respon JSON & berkas statis > 1KB (menghemat transfer 70-85%)
app.add_middleware(GZipMiddleware, minimum_size=1000)

# Caching cerdas untuk aset statis (CSS, JS, Fonts, Gambar)
@app.middleware("http")
async def add_cache_control_header(request: Request, call_next):
    """Tambahkan header cache-control untuk aset statis."""
    response = await call_next(request)
    if request.url.path.startswith("/static/"):
        response.headers["Cache-Control"] = "public, max-age=0, must-revalidate"
    return response

# Keamanan: hardening header di setiap respons.
# HSTS hanya di produksi (browser mengabaikannya di HTTP lokal).
@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    """Tambahkan security header pembela clickjacking & MIME-sniffing."""
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    if _IS_PRODUCTION:
        response.headers["Strict-Transport-Security"] = (
            "max-age=31536000; includeSubDomains"
        )
    return response

# =====================================================================
# MAINTENANCE MODE — database-backed via SystemConfig table
# Key: "maintenance_mode" = "1"|"0", "maintenance_end" = ISO timestamp
# Auto-disable saat maintenance_end lewat.
# Admin yang sudah login tetap bisa akses selama maintenance.
# Halaman maintenance memakai template statis (bukan vanilla app).
# =====================================================================

_maintenance_cache = {"active": False, "end": "", "ts": 0}
_CACHE_TTL = 5  # detik

def _is_maintenance():
    """Periksa apakah mode pemeliharaan aktif."""
    now = time.time()
    if now - _maintenance_cache["ts"] < _CACHE_TTL:
        return _maintenance_cache["active"]
    try:
        db = SessionLocal()
        try:
            row = db.query(models.SystemConfig).filter(models.SystemConfig.key == "maintenance_mode").first()
            val = row.value.strip() if row else "0"
            end_row = db.query(models.SystemConfig).filter(models.SystemConfig.key == "maintenance_end").first()
            end_val = end_row.value.strip() if end_row else ""
        finally:
            # Session wajib ditutup walau query gagal — dengan NullPool (Supabase)
            # session yang bocor berarti koneksi TCP/TLS yang menggantung.
            db.close()
        # Auto-disable jika maintenance_end sudah lewat
        if val == "1" and end_val:
            from datetime import datetime, timezone
            from zoneinfo import ZoneInfo
            try:
                iso_clean = end_val.strip()
                if iso_clean.endswith('Z'):
                    iso_clean = iso_clean[:-1] + '+00:00'
                end_dt = datetime.fromisoformat(iso_clean)
                if end_dt.tzinfo is not None:
                    now_dt = datetime.now(timezone.utc)
                else:
                    now_dt = datetime.now(ZoneInfo("Asia/Jakarta")).replace(tzinfo=None)

                if now_dt >= end_dt:
                    val = "0"
                    _update_maintenance_db("0", "", log_reason=f"Waktu selesai pemeliharaan telah tercapai ({end_val})")
            except (ValueError, TypeError) as e:
                print(f"[MAINTENANCE] Gagal mem-parse waktu pemeliharaan '{end_val}': {e}")
        _maintenance_cache["active"] = (val == "1")
        _maintenance_cache["end"] = end_val
        _maintenance_cache["ts"] = now
    except (SQLAlchemyError, ValueError, TypeError):
        logger.warning("Gagal membaca status pemeliharaan dari database")
    return _maintenance_cache["active"]

def _maintenance_end():
    """Ambil waktu selesai pemeliharaan dari cache."""
    if _maintenance_cache["ts"] and (time.time() - _maintenance_cache["ts"] < _CACHE_TTL):
        return _maintenance_cache["end"]
    _is_maintenance()  # refresh cache
    return _maintenance_cache["end"]

def _update_maintenance_db(mode, end_time="", log_reason=""):
    """Perbarui status pemeliharaan di database."""
    try:
        db = SessionLocal()
        for k, v in [("maintenance_mode", mode), ("maintenance_end", end_time)]:
            row = db.query(models.SystemConfig).filter(models.SystemConfig.key == k).first()
            if row:
                row.value = v
            else:
                db.add(models.SystemConfig(key=k, value=v))
        if log_reason:
            log = models.ActivityLog(
                action="toggle_maintenance",
                target="Mode: AUTO_OFF",
                detail={"reason": log_reason, "mode": mode}
            )
            db.add(log)
        db.commit()
        db.close()
    except SQLAlchemyError as e:
        print(f"[MAINTENANCE] Gagal mengupdate konfigurasi pemeliharaan: {e}")
    _maintenance_cache["ts"] = 0

@app.middleware("http")
async def maintenance_middleware(request: Request, call_next):
    """Blokir akses non-admin saat mode pemeliharaan aktif."""
    if _is_maintenance():
        path = request.url.path
        # Static files tetap jalan
        if path.startswith("/static/") or path == "/favicon.ico":
            return await call_next(request)

        # Login page & login API harus tetap bisa diakses
        # Supaya admin bisa login → lalu bypass maintenance
        if path == "/login" or path.startswith("/api/auth/login"):
            return await call_next(request)

        # Force maintenance dari cross-tab sync: skip admin bypass
        force_maintenance = '_force_maintenance=1' in str(request.url.query)

        # Cek apakah user adalah admin yang sudah login (skip jika force)
        if not force_maintenance:
            session_id = request.cookies.get("sipedas_session")
            if session_id:
                db = next(get_db())
                try:
                    sess = db.query(models.UserSession).filter(
                        models.UserSession.id == session_id,
                        models.UserSession.role == "admin"
                    ).first()
                    if sess:
                        return await call_next(request)
                finally:
                    db.close()

        # Non-admin → maintenance page
        if path.startswith("/api/"):
            return JSONResponse(status_code=503, content={"detail": "Sistem sedang dalam pemeliharaan. Silakan coba lagi nanti."})
        return templates.TemplateResponse(
            request=request, name="maintenance.html", status_code=503,
            context={"maintenance_end": _maintenance_end()}
        )
    return await call_next(request)

# =====================================================================
# GLOBAL ERROR HANDLERS — 404, 500, dan error tak terduga
# =====================================================================
@app.exception_handler(404)
async def not_found_handler(request: Request, exc):
    """Tangani error 404: API -> JSON, halaman -> 404.html."""
    if request.url.path.startswith("/api/"):
        return JSONResponse(status_code=404, content={"detail": "Endpoint tidak ditemukan."})
    return templates.TemplateResponse(request=request, name="404.html", status_code=404)


@app.exception_handler(500)
async def internal_error_handler(request: Request, exc):
    """Tangani error 500 internal server error."""
    if request.url.path.startswith("/api/"):
        return JSONResponse(status_code=500, content={"detail": "Terjadi kesalahan internal server. Silakan coba lagi."})
    if os.path.exists(os.path.join(TEMPLATES_DIR, "500.html")):
        return templates.TemplateResponse(request=request, name="500.html", status_code=500)
    return JSONResponse(status_code=500, content={"detail": "Terjadi kesalahan internal server. Silakan coba lagi."})


@app.exception_handler(502)
async def bad_gateway_handler(request: Request, exc):
    """Tangani error 502 bad gateway."""
    path = request.url.path
    if path.startswith("/api/"):
        return JSONResponse(status_code=502, content={"detail": "Layanan sedang memuat ulang. Silakan coba lagi."})
    if os.path.exists(os.path.join(TEMPLATES_DIR, "502.html")):
        return templates.TemplateResponse(request=request, name="502.html", status_code=502)
    return JSONResponse(status_code=502, content={"detail": "Layanan sedang memuat ulang. Silakan coba lagi."})


@app.exception_handler(Exception)
async def general_exception_handler(request: Request, exc):
    """Tangani semua exception yang tidak tertangani."""
    print(f"[ERROR] Unhandled exception at {request.url.path}: {exc}")
    path = request.url.path
    if path.startswith("/api/"):
        return JSONResponse(status_code=500, content={"detail": "Terjadi kesalahan tidak terduga. Silakan coba lagi."})
    if os.path.exists(os.path.join(TEMPLATES_DIR, "500.html")):
        return templates.TemplateResponse(request=request, name="500.html", status_code=500)
    return JSONResponse(status_code=500, content={"detail": "Terjadi kesalahan internal server. Silakan coba lagi."})

_BASE_DIR = os.path.dirname(os.path.abspath(__file__))
_FRONTEND_DIR = os.path.abspath(os.path.join(_BASE_DIR, "..", "frontend"))

# Professional Directory Separation: Mount from frontend/ if present, otherwise fallback to backend/
STATIC_DIR = os.path.join(_FRONTEND_DIR, "static") if os.path.exists(os.path.join(_FRONTEND_DIR, "static")) else os.path.join(_BASE_DIR, "static")
TEMPLATES_DIR = os.path.join(_FRONTEND_DIR, "templates") if os.path.exists(os.path.join(_FRONTEND_DIR, "templates")) else os.path.join(_BASE_DIR, "templates")

app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
templates = Jinja2Templates(directory=TEMPLATES_DIR)

# Modul halaman valid — dipakai untuk normalisasi URL lama /app/<modul>
# kembali ke aplikasi vanilla (navigasi antar-halaman dilakukan di klien).
APP_PAGES = ("dashboard", "publikasi", "import", "tabel", "editor", "timeseries", "admin", "sistem")


# =====================================================================
# DIREKTORI PENYIMPANAN
# Portal data: tidak lagi memakai folder upload/ekstrak PDF.
# Hanya BACKUP_DIR untuk backup .sql (di dalam project).
# =====================================================================
# Backup database .sql disimpan di folder backups/ dalam project
if os.environ.get("VERCEL"):
    BACKUP_DIR = "/tmp/backups"
else:
    BACKUP_DIR = os.path.abspath(os.path.join(_BASE_DIR, "..", "backups"))

try:
    os.makedirs(BACKUP_DIR, exist_ok=True)
except OSError as _e:
    logger.warning(f"Gagal membuat direktori backup: {_e}")

def _current_role_from_request(request: Request, db: Session) -> str:
    try:
        session_id = request.cookies.get("sipedas_session")
        if session_id:
            sess = db.query(models.UserSession).filter(models.UserSession.id == session_id).first()
            if sess and sess.role == "admin":
                return "admin"
    except Exception:
        logger.warning("Gagal cek role sesi (DB mungkin mati) — anggap pegawai", exc_info=True)
    return "pegawai"


def _is_admin_session(request: Request) -> bool:
    """Cek sesi admin tanpa Depends(get_db) — gagal DB = bukan admin, bukan 500."""
    session_id = request.cookies.get("sipedas_session")
    if not session_id:
        return False
    db = None
    try:
        db = SessionLocal()
        sess = db.query(models.UserSession).filter(models.UserSession.id == session_id).first()
        return bool(sess and sess.role == "admin")
    except Exception:
        logger.warning("Gagal cek sesi admin (DB mungkin mati)", exc_info=True)
        return False
    finally:
        try:
            if db is not None:
                db.close()
        except Exception:
            pass


@app.get("/")
def read_root(request: Request):
    """Halaman landing — wajib untuk semua pengunjung, kecuali admin yang sudah login.

    Ini tampilan publik (vanilla) yang deterministik: `/` selalu menyajikan
    landing. Admin dengan sesi valid (`sipedas_session`) langsung diarahkan
    ke `/app`; `/?landing=1` tetap memaksa landing bahkan untuk admin.
    Tanpa Depends(get_db): DB mati tidak boleh jadi 500 di halaman publik.
    """
    force_landing = request.query_params.get("landing") == "1"

    if not force_landing and _is_admin_session(request):
        return RedirectResponse(url="/app", status_code=302)

    stats = None
    hero_geo = None
    hero_map = None
    db = None
    try:
        db = SessionLocal()
        stats = landing_overview(db)
        hero_geo = landing_hero_geo(db)
        hero_map = landing_map_svg(db)
    except Exception:
        logger.warning("Gagal memuat ringkasan landing (DB mungkin mati)", exc_info=True)
    finally:
        try:
            if db is not None:
                db.close()
        except Exception:
            pass

    response = templates.TemplateResponse(
        request=request,
        name="landing.html",
        context={"stats": stats, "hero_geo": hero_geo, "hero_map": hero_map}
    )
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
    return response

@app.get("/landing", include_in_schema=False)
def landing_alias():
    """Alias kanonis: /landing selalu 301 ke /."""
    return RedirectResponse(url="/", status_code=301)


@app.get("/beranda", include_in_schema=False)
def beranda_alias():
    """Alias kanonis: /beranda selalu 301 ke /."""
    return RedirectResponse(url="/", status_code=301)


# Modul halaman valid — URL lama /app/<modul> dinormalisasi ke /app
# (aplikasi vanilla tetap satu dokumen, navigasi modul dilakukan di klien).


@app.get("/app", include_in_schema=False)
def read_app_root(request: Request):
    """Sajikan aplikasi vanilla (index.html) untuk semua role.

    Role awal disisipkan server (`initial_role`) agar sidebar tidak berkedip;
    tanpa Depends(get_db): DB mati tidak boleh jadi 500 di halaman app.
    """
    role = "admin" if _is_admin_session(request) else "pegawai"
    is_sidebar_collapsed = request.cookies.get("sipedas_sidebar_collapsed") == "true"
    response = templates.TemplateResponse(
        request=request,
        name="index.html",
        context={"initial_role": role, "initial_sidebar_collapsed": is_sidebar_collapsed}
    )
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
    return response


@app.get("/app/", include_in_schema=False)
def read_app_slash(request: Request):
    """Normalisasi trailing slash /app/ -> /app."""
    query = f"?{request.url.query}" if request.url.query else ""
    return RedirectResponse(url=f"/app{query}", status_code=301)


@app.get("/app/{page}", include_in_schema=False)
def read_app_page(page: str, request: Request):
    """URL lama per-modul (/app/timeseries) diarahkan ke aplikasi vanilla.

    Query asli (mis. ?kategori=..., tab, id tabel) tetap diteruskan agar
    tautan lama tidak kehilangan konteks.
    """
    if page not in APP_PAGES:
        return templates.TemplateResponse(request=request, name="404.html", status_code=404)
    query = f"?{request.url.query}" if request.url.query else ""
    return RedirectResponse(url=f"/app{query}", status_code=302)

@app.get("/login")
def login_page(request: Request):
    """Tampilkan halaman login admin (vanilla).

    Tanpa Depends(get_db): DB mati tidak boleh jadi 500 di halaman publik.
    """
    requested_next = request.query_params.get("next") or ""
    safe_next = "/app" if requested_next.startswith("/app") else ""

    if _is_admin_session(request):
        return RedirectResponse(url=safe_next or "/app", status_code=303)

    # Tautan "Kembali" mengikuti halaman asal: dari "/" kembali ke "/",
    # dari "/app" kembali ke "/app". Referrer kosong atau lintas origin
    # (bookmark, tab baru, tautan luar) memakai default "/app".
    back_href = "/app"
    referer = request.headers.get("referer") or ""
    if referer:
        parts = urlsplit(referer)
        ref_path = parts.path or "/"
        if parts.netloc == request.url.netloc and ref_path in ("/", "/app"):
            back_href = ref_path + (f"?{parts.query}" if parts.query else "")

    response = templates.TemplateResponse(
        request=request,
        name="login.html",
        context={"back_href": back_href}
    )
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
    return response

@app.get("/favicon.ico", include_in_schema=False)
def get_favicon():
    """Sajikan file favicon aplikasi."""
    favicon_path = os.path.join(STATIC_DIR, "logo_sipedas.png")
    if os.path.exists(favicon_path):
        return FileResponse(favicon_path, media_type="image/png")
    return Response(status_code=204)

@app.get("/robots.txt", include_in_schema=False)
def get_robots_txt():
    """Sajikan file robots.txt untuk crawler: landing boleh, area internal tutup."""
    content = "User-agent: *\nDisallow: /api/\nDisallow: /app/\nDisallow: /login\nAllow: /\n"
    return Response(content=content, media_type="text/plain")

@app.get("/health", include_in_schema=False)
def health_check():
    """Health check ringan untuk deploy & monitoring.

    Tidak menyentuh database sehingga selalu cepat dipanggil saat
    menunggu backend siap setelah `systemctl restart sipedas`.
    """
    return {"status": "ok"}

@app.get("/502", include_in_schema=False)
def preview_502_page(request: Request):
    """Endpoint untuk pengujian/pratinjau tampilan 502 Bad Gateway (status 200 agar tidak di-intercept Nginx default)."""
    return templates.TemplateResponse(request=request, name="502.html", status_code=200)

# In-memory TTL cache for dashboard stats (5 minutes)
_STATS_CACHE = None
_STATS_CACHE_TIME = 0
_STATS_TTL = 300  # 5 minutes
_STATS_CACHE_LOCK = threading.Lock()

def invalidate_stats_cache():
    """Bersihkan cache statistik dashboard."""
    global _STATS_CACHE, _STATS_CACHE_TIME
    with _STATS_CACHE_LOCK:
        _STATS_CACHE = None
        _STATS_CACHE_TIME = 0

# =====================================================================
# ROUTERS MOUNTING
# =====================================================================
from routers.admin import router as admin_router
from routers.anomaly import router as anomaly_router
from routers.auth import _clean_expired_sessions
from routers.auth import router as auth_router
from routers.documents import router as documents_router
from routers.import_excel import router as import_excel_router
from routers.master_data import router as master_data_router
from routers.stats import landing_overview, landing_hero_geo, landing_map_svg
from routers.stats import router as stats_router
from routers.tables import router as tables_router
from routers.timeseries import router as timeseries_router

app.include_router(auth_router)
app.include_router(admin_router)
app.include_router(stats_router)
app.include_router(tables_router)
app.include_router(documents_router)
app.include_router(timeseries_router)
app.include_router(anomaly_router)
app.include_router(master_data_router)
app.include_router(import_excel_router)

# =====================================================================
# CATCH-ALL ROUTE — URL yang tidak dikenali ditangani sebagai 404.
# Dikecualikan: /docs, /redoc, /openapi.json agar tetap 404 saat
# dokumentasi dimatikan di produksi (SIPEDAS_DOMAIN terisi).
# =====================================================================
@app.get("/{path:path}")
def catch_all(request: Request, path: str):
    """Tangani semua URL yang tidak dikenali sebagai 404."""
    if path.startswith("api/"):
        raise HTTPException(status_code=404, detail="Endpoint tidak ditemukan.")
    if path in ("docs", "redoc", "openapi.json"):
        raise HTTPException(status_code=404, detail="Endpoint tidak ditemukan.")
    return templates.TemplateResponse(request=request, name="404.html", status_code=404)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)