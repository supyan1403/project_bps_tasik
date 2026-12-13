import json
import logging
import math
import os
import re
import threading
import time
from collections import defaultdict

import models
from database import get_db
from fastapi import APIRouter, Depends, Response
from services.text_utils import CATEGORIES, category_label, category_slug_for_table
from sqlalchemy import func, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from services.text_utils import parse_indonesian_number

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/stats", tags=["Dashboard Stats"])

_CHART_CACHE = None
_CHART_CACHE_TIME = 0
_OVERVIEW_CACHE = None
_OVERVIEW_CACHE_TIME = 0
_STATS_TTL = 3600  # 1 hour
_CHART_CACHE_LOCK = threading.Lock()

_LANDING_CACHE = None
_LANDING_CACHE_TIME = 0
_LANDING_TTL = 60  # landing dirender pada setiap kunjungan, jadi singkat

def invalidate_chart_cache():
    global _CHART_CACHE, _CHART_CACHE_TIME, _OVERVIEW_CACHE, _OVERVIEW_CACHE_TIME
    global _LANDING_CACHE, _LANDING_CACHE_TIME
    with _CHART_CACHE_LOCK:
        _CHART_CACHE = None
        _CHART_CACHE_TIME = 0
        _OVERVIEW_CACHE = None
        _OVERVIEW_CACHE_TIME = 0
        _LANDING_CACHE = None
        _LANDING_CACHE_TIME = 0


def _format_id(n: int) -> str:
    """Format angka gaya Indonesia (titik sebagai pemisah ribuan)."""
    return f"{n:,}".replace(",", ".")


# =====================================================================
# DATA HERO LANDING - peta kecamatan + kartu indikator.
# Semua angka dibaca dari DB (DataTable/TableRow). Bila DB mati atau
# tabel tidak ditemukan, kembalikan objek dengan "ok": False agar hero
# tetap tampil tanpa peta (fallback angka statis di template).
# =====================================================================

_GEOJSON_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    "frontend",
    "static",
    "tasikmalaya_kec.geojson",
)

_HERO_DENS_CACHE = None
_HERO_DENS_TIME = 0
_HERO_IND_CACHE = None
_HERO_IND_TIME = 0


def _find_table_by_keywords(db: Session, doc_id: int, keywords: tuple, exclude: tuple = ()) -> models.DataTable | None:
    for t in db.query(models.DataTable).filter(models.DataTable.document_id == doc_id).all():
        low = (t.table_name or "").lower()
        if all(k in low for k in keywords) and not any(x in low for x in exclude):
            return t
    return None


def _build_density_map(db: Session) -> dict | None:
    """Peta kepadatan penduduk per kecamatan dari tabel 3.1.1 terbaru."""
    doc = (
        db.query(models.Document)
        .filter(models.Document.data_year.isnot(None))
        .order_by(models.Document.data_year.desc())
        .first()
    )
    if not doc:
        return None
    t = _find_table_by_keywords(db, doc.id, ("kepadatan", "menurut kecamatan"))
    if not t:
        t = _find_table_by_keywords(db, doc.id, ("jumlah penduduk", "kepadatan"))
    if not t:
        return None
    headers = t.headers or []
    # Kolom kecamatan = kolom pertama; kolom kepadatan = yang mengandung kata kunci.
    idx_kec = 0
    idx_kepad = None
    for i, h in enumerate(headers):
        if "kepadatan" in (h or "").lower():
            idx_kepad = i
            break
    if idx_kepad is None:
        return None
    data = {}
    total = None
    for r in db.query(models.TableRow).filter(models.TableRow.table_id == t.id).all():
        d = r.data or {}
        name = str(d.get(headers[idx_kec], "")).strip()
        if not name:
            continue
        if name.lower().startswith("kabupaten"):
            total = d.get(headers[idx_kepad])
            continue
        val = parse_indonesian_number(d.get(headers[idx_kepad]))
        if val is not None:
            data[name] = val
    return {
        "ok": bool(data),
        "data": data,
        "total": parse_indonesian_number(total) if total is not None else None,
        "year": doc.data_year,
        "doc": doc.filename,
    }


def _build_indicators(db: Session) -> dict:
    """Kartu indikator utama: PDRB per kapita, pertumbuhan PDRB, IPM."""
    doc = (
        db.query(models.Document)
        .filter(models.Document.data_year.isnot(None))
        .order_by(models.Document.data_year.desc())
        .first()
    )
    out = {"ok": False, "pdrb_per_kapita": None, "pdrb_growth": None, "ipm": None, "year": None}
    if not doc:
        return out
    out["year"] = doc.data_year

    # PDRB harga berlaku menurut lapangan usaha -> baris total PDB (juta rupiah).
    t_pdrb = _find_table_by_keywords(db, doc.id, ("produk domestik regional bruto", "harga berlaku", "lapangan usaha"))
    if t_pdrb:
        headers = t_pdrb.headers or []
        years = t_pdrb.years or []
        n_year = len(years) - 1 if years and str(years[0]).lower() == "tahun" else len(years)
        idx_last = max(0, n_year - 1)
        for r in db.query(models.TableRow).filter(models.TableRow.table_id == t_pdrb.id).all():
            d = r.data or {}
            name = str(list(d.values())[0] if d else "").lower()
            if "produk domestik bruto" in name and "non minyak" not in name and "non pe" not in name:
                total = parse_indonesian_number(list(d.values())[idx_last + 1] if len(d.values()) > idx_last + 1 else None)
                if total:
                    # total dalam juta rupiah -> rupiah per kapita.
                    out["pdrb_total_juta"] = total
                    break
        # jumlah penduduk -> PDRB per kapita.
        t_pop = _find_table_by_keywords(db, doc.id, ("jumlah penduduk", "kepadatan", "menurut kecamatan"))
        pop_total = None
        if t_pop:
            h_pop = t_pop.headers or []
            idx_pop = next((i for i, h in enumerate(h_pop) if "jumlah penduduk" in (h or "").lower()), None)
            if idx_pop is not None:
                for r in db.query(models.TableRow).filter(models.TableRow.table_id == t_pop.id).all():
                    d = r.data or {}
                    name = str(d.get(h_pop[0], "")).strip().lower()
                    if name.startswith("kabupaten"):
                        pop_total = parse_indonesian_number(d.get(h_pop[idx_pop]))
                        break
        if out.get("pdrb_total_juta") and pop_total:
            out["pdrb_per_kapita"] = int(round(out["pdrb_total_juta"] * 1_000_000 / pop_total))

    # Laju pertumbuhan PDRB konstan -> persen terbaru.
    t_grow = _find_table_by_keywords(db, doc.id, ("laju pertumbuhan produk domestik regional bruto", "konstan"))
    if t_grow:
        for r in db.query(models.TableRow).filter(models.TableRow.table_id == t_grow.id).all():
            d = r.data or {}
            name = str(list(d.values())[0] if d else "").lower()
            if "produk domestik bruto" in name:
                vals = list(d.values())
                # Ambil persen terakhir yang ada (kolom tahun terbaru).
                for v in reversed(vals[1:]):
                    p = parse_indonesian_number(v)
                    if p is not None:
                        out["pdrb_growth"] = p
                        break
                break

    # IPM Kabupaten Tasikmalaya -> nilai terbaru.
    t_ipm = _find_table_by_keywords(db, doc.id, ("indeks pembangunan manusia",))
    if t_ipm:
        h_ipm = t_ipm.headers or []
        for r in db.query(models.TableRow).filter(models.TableRow.table_id == t_ipm.id).all():
            d = r.data or {}
            name = str(d.get(h_ipm[0], "")).strip().lower() if h_ipm else ""
            if "tasikmalaya" in name:
                for v in reversed(list(d.values())[1:]):
                    p = parse_indonesian_number(v)
                    if p is not None:
                        out["ipm"] = p
                        break
                break

    out["ok"] = out["pdrb_per_kapita"] is not None or out["ipm"] is not None or out["pdrb_growth"] is not None
    return out


def landing_hero_geo(db: Session) -> dict | None:
    """Ringkasan peta + indikator untuk hero landing (cache 60 detik)."""
    global _HERO_DENS_CACHE, _HERO_DENS_TIME, _HERO_IND_CACHE, _HERO_IND_TIME
    now = time.time()
    with _CHART_CACHE_LOCK:
        dens_ok = _HERO_DENS_CACHE is not None and (now - _HERO_DENS_TIME) < _LANDING_TTL
        ind_ok = _HERO_IND_CACHE is not None and (now - _HERO_IND_TIME) < _LANDING_TTL
        if dens_ok and ind_ok:
            return {"density": _HERO_DENS_CACHE, "indicators": _HERO_IND_CACHE}

    dens = _HERO_DENS_CACHE if dens_ok else None
    ind = _HERO_IND_CACHE if ind_ok else None
    try:
        if dens is None:
            dens = _build_density_map(db)
            if dens is not None:
                with _CHART_CACHE_LOCK:
                    _HERO_DENS_CACHE = dens
                    _HERO_DENS_TIME = now
        if ind is None:
            ind = _build_indicators(db)
            with _CHART_CACHE_LOCK:
                _HERO_IND_CACHE = ind
                _HERO_IND_TIME = now
    except (SQLAlchemyError, AttributeError, TypeError, ValueError):
        logger.debug("Gagal menyusun landing_hero_geo", exc_info=True)
        return {"density": dens, "indicators": ind or {"ok": False}}
    return {"density": dens, "indicators": ind or {"ok": False}}


# Kelas kepadatan (jiwa/km2) -> warna biru sistem, terang ke gelap.
_DENS_CLASSES = (
    (200, "#dbeafe", "< 200"),
    (400, "#bfdbfe", "200 - 399"),
    (600, "#93c5fd", "400 - 599"),
    (800, "#60a5fa", "600 - 799"),
    (None, "#2563eb", "800 +"),
)


def _dens_bucket(val: float | None) -> int:
    if val is None:
        return 0
    for i, (limit, _c, _l) in enumerate(_DENS_CLASSES):
        if limit is None or val < limit:
            return i
    return len(_DENS_CLASSES) - 1


def _ring_path(ring: list, project) -> str:
    if not ring:
        return ""
    pts = []
    for lon, lat in ring:
        x, y = project(lon, lat)
        pts.append(f"{x:.1f},{y:.1f}")
    return "M" + "L".join(pts) + "Z"


def _geom_paths(geom: dict, project) -> list[str]:
    gtype = (geom or {}).get("type")
    coords = (geom or {}).get("coordinates") or []
    out = []
    if gtype == "Polygon":
        for ring in coords:
            out.append(_ring_path(ring, project))
    elif gtype == "MultiPolygon":
        for poly in coords:
            for ring in poly:
                out.append(_ring_path(ring, project))
    return [p for p in out if p]


def landing_map_svg(db: Session) -> dict | None:
    """Peta choropleth kepadatan 39 kecamatan sebagai SVG inline (cache 60 detik).

    Diprosejeksikan secara equirectangular ke kotak 320x300. Warna diambil
    dari kelas kepadatan. Setiap jalur membawa ``<title>`` sehingga hover
    menampilkan tooltip bawaan peramban tanpa JavaScript.
    """
    global _HERO_DENS_CACHE, _HERO_DENS_TIME
    now = time.time()
    with _CHART_CACHE_LOCK:
        if _HERO_DENS_CACHE is not None and (now - _HERO_DENS_TIME) < _LANDING_TTL:
            dens = _HERO_DENS_CACHE
        else:
            dens = None
    if dens is None:
        try:
            dens = _build_density_map(db)
        except (SQLAlchemyError, AttributeError, TypeError, ValueError):
            logger.debug("Gagal membangun peta kepadatan", exc_info=True)
            return None
        if dens is not None:
            with _CHART_CACHE_LOCK:
                _HERO_DENS_CACHE = dens
                _HERO_DENS_TIME = now
    if not dens or not dens.get("ok"):
        return None

    try:
        with open(_GEOJSON_PATH, "r", encoding="utf-8") as f:
            geo = json.load(f)
    except (OSError, ValueError):
        logger.warning("GeoJSON kecamatan tidak dapat dibaca", exc_info=True)
        return None

    feats = geo.get("features") or []
    if not feats:
        return None

    # Kotak batas dari seluruh koordinat.
    xs, ys = [], []
    for f in feats:
        g = f.get("geometry") or {}
        coords = g.get("coordinates") or []
        stack = [coords]
        while stack:
            node = stack.pop()
            if not node:
                continue
            if isinstance(node[0], (int, float)):
                xs.append(float(node[0]))
                ys.append(float(node[1]))
            else:
                stack.extend(node)
    if not xs or not ys:
        return None
    minx, maxx = min(xs), max(xs)
    miny, maxy = min(ys), max(ys)
    w, h, pad = 320.0, 300.0, 6.0
    spanx = (maxx - minx) or 1.0
    spany = (maxy - miny) or 1.0
    scale = min((w - 2 * pad) / spanx, (h - 2 * pad) / spany)
    offx = (w - spanx * scale) / 2.0
    offy = (h - spany * scale) / 2.0

    def project(lon, lat):
        return ((lon - minx) * scale + offx, (maxy - lat) * scale + offy)

    data = dens.get("data") or {}
    # Peta kunci ternormalisasi (tanpa spasi, huruf kecil) supaya ejaan
    # GeoJSON ("Panca Tengah") cocok dengan nama DB ("Pancatengah").
    norm = {re.sub(r"\s+", "", k).lower(): v for k, v in data.items()}
    # Nama kanonik dari DB (mis. "Pancatengah", "Tanjungjaya") dipakai
    # sebagai label agar ejaan persis sama dengan sumber data.
    canon = {re.sub(r"\s+", "", k).lower(): k for k in data}
    paths = []
    for f in feats:
        name = str((f.get("properties") or {}).get("kecamatan", "")).strip()
        if not name:
            continue
        val = data.get(name)
        key = re.sub(r"\s+", "", name).lower()
        if val is None:
            val = norm.get(key)
        bucket = _dens_bucket(val)
        d = " ".join(_geom_paths(f.get("geometry") or {}, project))
        if not d:
            continue
        disp = canon.get(key, re.sub(r"\s+", "", name))
        label = f"{disp}: {int(val)} jiwa/km2" if val is not None else f"{disp}: data tidak tersedia"
        paths.append({"name": disp, "d": d, "fill": _DENS_CLASSES[bucket][1], "title": label, "value": int(val) if val is not None else None})

    legend = [{"label": _DENS_CLASSES[i][2], "fill": _DENS_CLASSES[i][1]} for i in range(len(_DENS_CLASSES))]
    return {
        "ok": True,
        "paths": paths,
        "legend": legend,
        "total": dens.get("total"),
        "year": dens.get("year"),
        "count": len(paths),
    }


def _data_year_range_label(db: Session, docs: list | None = None) -> str | None:
    """Rentang tahun DATA aktual (bukan tahun publikasi).

    Sumber: kolom ``DataTable.years`` (tahun per kolom header), karena tahun
    kejadian riil bisa jauh lebih tua dari tahun terbit publikasi (mis.
    publikasi 2025 memuat deret 2016-2024). Hanya butuh min — max diisi dari
    ``Document.data_year`` terbaru agar artefak parsing (mis. label "2026"
    pada tabel vertikal yang datanya mentok 2025) tidak ikut tampil.
    """
    lo = None
    try:
        rows = db.query(models.DataTable.years).all()
        for (years,) in rows:
            for y in years or []:
                m = re.search(r"\b(19\d{2}|20\d{2})\b", str(y))
                if not m:
                    continue
                yr = int(m.group(1))
                if 1900 <= yr <= 2100 and (lo is None or yr < lo):
                    lo = yr
    except SQLAlchemyError:
        return None

    hi = None
    try:
        data_years = [y for (y,) in db.query(models.Document.data_year).all() if y]
        if data_years:
            hi = max(data_years)
    except SQLAlchemyError:
        hi = None

    if lo is None:
        return None
    if hi is None or hi <= lo:
        return str(lo)
    return f"{lo}-{hi}"


def landing_overview(db: Session) -> dict | None:
    """Ringkasan singkat untuk halaman landing.

    Sengaja murah: hanya COUNT dan rentang tahun DATA aktual — tidak pernah
    menjalankan poin data besar seperti ``get_dashboard_stats``. Hasilnya
    di-cache 60 detik, dan setiap kegagalan mengembalikan ``None`` tanpa
    di-cache agar landing tetap tampil walau database sedang bermasalah.
    """
    global _LANDING_CACHE, _LANDING_CACHE_TIME
    now = time.time()
    with _CHART_CACHE_LOCK:
        if _LANDING_CACHE is not None and (now - _LANDING_CACHE_TIME) < _LANDING_TTL:
            return _LANDING_CACHE

    try:
        year_range = None
        docs = tables = rows = None

        # Jalur cepat: payload yang sudah dihitung dashboard.
        try:
            cached = db.execute(
                text("SELECT payload FROM dashboard_cache WHERE cache_key = 'stats_overview'")
            ).fetchone()
        except SQLAlchemyError:
            cached = None

        if cached and cached[0]:
            payload = cached[0]
            docs = payload.get("total_docs")
            tables = payload.get("total_tables")
            rows = payload.get("total_rows")
        else:
            docs = db.query(models.Document).count()
            tables = db.query(models.DataTable).count()
            rows = db.query(models.TableRow).count()

        # Rentang Tahun DATA dihitung langsung dari data, bukan dari payload
        # dashboard_cache: payload itu berisi tahun PUBLIKASI dokumen
        # (Document.year = 2022-2026), sedangkan tahun data yang benar
        # berasal dari header kolom tabel + Document.data_year (2015-2025).
        year_range = _data_year_range_label(db)
        if year_range and "-" in year_range and " - " not in year_range:
            year_range = year_range.replace("-", " - ", 1)

        if docs is None or tables is None or rows is None:
            return None

        data = {
            "year_range": year_range,
            "docs": _format_id(int(docs)),
            "tables": _format_id(int(tables)),
            "rows": _format_id(int(rows)),
        }
    except (SQLAlchemyError, AttributeError, TypeError, ValueError):
        logger.debug("Gagal menyusun landing_overview", exc_info=True)
        return None

    with _CHART_CACHE_LOCK:
        _LANDING_CACHE = data
        _LANDING_CACHE_TIME = now
    return data

@router.get("")
def get_dashboard_stats(response: Response, db: Session = Depends(get_db)):
    """Mengembalikan ringkasan statistik dashboard secara keseluruhan."""
    global _OVERVIEW_CACHE, _OVERVIEW_CACHE_TIME
    response.headers["Cache-Control"] = "public, max-age=1800, s-maxage=86400, stale-while-revalidate=604800"

    now = time.time()
    with _CHART_CACHE_LOCK:
        if _OVERVIEW_CACHE is not None and (now - _OVERVIEW_CACHE_TIME) < _STATS_TTL:
            return _OVERVIEW_CACHE

    # 1. Coba baca dari tabel pre-calculated dashboard_cache (Instan < 50ms)
    try:
        row = db.execute(text("SELECT payload FROM dashboard_cache WHERE cache_key = 'stats_overview'")).fetchone()
        if row and row[0]:
            payload = row[0]
            with _CHART_CACHE_LOCK:
                _OVERVIEW_CACHE = payload
                _OVERVIEW_CACHE_TIME = now
            return payload
    except SQLAlchemyError:
        logger.debug("Tabel dashboard_cache belum tersedia, menggunakan kalkulasi langsung")

    total_docs = db.query(models.Document).count()
    total_tables = db.query(models.DataTable).count()
    total_rows = db.query(models.TableRow).count()
    total_anomalies = db.query(models.TableRow).filter(models.TableRow.is_anomaly == True).count()
    
    LABEL_KEYS = {'Kecamatan', 'No / Uraian', 'Uraian', 'No', 'Desa', 'Kelurahan', 'Desa/Kelurahan'}
    EMPTY_MARKERS = {'', '-', '--', '...', 'nan', 'none', 'null'}
    total_data_points = 0
    try:
        rows = db.query(models.TableRow.data).all()
        total_data_points = sum(
            len([v for k, v in (r.data or {}).items()
                 if k not in LABEL_KEYS and v is not None and str(v).strip().lower() not in EMPTY_MARKERS])
            for r in rows if r.data
        )
    except (SQLAlchemyError, AttributeError, TypeError):
        total_data_points = 0

    avg_rows_per_table = round(total_rows / max(total_tables, 1), 1)
    avg_points_per_table = round(total_data_points / max(total_tables, 1), 1)
    
    doc_years = [d.year for d in db.query(models.Document.year).all() if d.year]
    year_range = f"{min(doc_years)} - {max(doc_years)}" if doc_years else "2023 - 2026"
    
    all_table_names = db.query(models.DataTable.table_name).all()
    detected_babs = set()
    for (tname,) in all_table_names:
        m = re.search(r'Tabel\s+(\d+)\.', tname or '')
        if m:
            detected_babs.add(int(m.group(1)))
    total_babs = len(detected_babs) if detected_babs else 13

    data = {
        "total_docs": total_docs,
        "total_tables": total_tables,
        "total_rows": total_rows,
        "total_data_points": total_data_points,
        "total_anomalies": total_anomalies,
        "avg_rows_per_table": avg_rows_per_table,
        "avg_points_per_table": avg_points_per_table,
        "total_babs": total_babs,
        "year_range": year_range
    }

    with _CHART_CACHE_LOCK:
        _OVERVIEW_CACHE = data
        _OVERVIEW_CACHE_TIME = now

    return data

@router.get("/chart")
def get_chart_stats(response: Response, db: Session = Depends(get_db)):
    """Mengembalikan data grafik statistik per tahun dan kategori tabel."""
    global _CHART_CACHE, _CHART_CACHE_TIME
    response.headers["Cache-Control"] = "public, max-age=1800, s-maxage=86400, stale-while-revalidate=604800"

    now = time.time()
    with _CHART_CACHE_LOCK:
        if _CHART_CACHE is not None and (now - _CHART_CACHE_TIME) < _STATS_TTL:
            return _CHART_CACHE

    # 1. Coba baca dari tabel pre-calculated dashboard_cache (Instan < 50ms)
    try:
        row = db.execute(text("SELECT payload FROM dashboard_cache WHERE cache_key = 'stats_chart'")).fetchone()
        if row and row[0]:
            payload = row[0]
            with _CHART_CACHE_LOCK:
                _CHART_CACHE = payload
                _CHART_CACHE_TIME = now
            return payload
    except SQLAlchemyError:
        logger.debug("Tabel dashboard_cache belum tersedia, menggunakan kalkulasi langsung")

    results = db.query(
        models.Document.year,
        func.count(models.DataTable.id)
    ).join(
        models.DataTable, 
        models.Document.id == models.DataTable.document_id
    ).group_by(
        models.Document.year
    ).order_by(
        models.Document.year.asc()
    ).all()
    
    if results:
        years = [str(r[0]) for r in results]
        table_counts = [r[1] for r in results]
        seen = set()
        deduped = []
        for y, c in zip(years, table_counts):
            if y not in seen:
                seen.add(y)
                deduped.append((y, c))
        if len(deduped) < len(years):
            years = [y for y, _ in deduped]
            table_counts = [c for _, c in deduped]
    else:
        years = ["2022", "2023", "2024", "2025", "2026"]
        table_counts = [15, 28, 42, 65, 80]
    
    cat_counts = {c["label"]: 0 for c in CATEGORIES}

    all_tables = db.query(models.DataTable.table_name).all()
    for (tname,) in all_tables:
        cat_counts[category_label(category_slug_for_table(tname))] += 1
        
    row_counts_raw = (
        db.query(
            models.Document.year,
            func.count(models.TableRow.id)
        )
        .join(models.DataTable, models.Document.id == models.DataTable.document_id)
        .join(models.TableRow, models.DataTable.id == models.TableRow.table_id)
        .group_by(models.Document.year)
        .all()
    )
    row_counts_dict = {str(yr): cnt for yr, cnt in row_counts_raw if yr is not None}
    has_real_rows = sum(row_counts_dict.values()) > 0
    
    ref_rows = defaultdict(int)
    ref_points = defaultdict(int)
    doc_points_dict = defaultdict(int)
    
    tabs = (
        db.query(models.DataTable.id, models.DataTable.years, models.Document.year)
        .join(models.Document, models.DataTable.document_id == models.Document.id)
        .all()
    )

    # Batch fetch all table rows once to eliminate 505 sequential queries
    table_rows_map = defaultdict(list)
    all_table_rows = db.query(models.TableRow.table_id, models.TableRow.data).all()
    for tr_tid, tr_data in all_table_rows:
        table_rows_map[tr_tid].append(tr_data)
    
    EMPTY_MARKERS_PTS = {'', '-', '--', '...', 'nan', 'none', 'null'}
    LABEL_KEYS_PTS = {'Kecamatan', 'No / Uraian', 'Uraian', 'No', 'Desa', 'Kelurahan', 'Desa/Kelurahan'}

    for tid, ty, dy in tabs:
        rows_data = table_rows_map.get(tid, [])
        if not rows_data:
            continue
        r_count = len(rows_data)
        t_points = sum(len([v for k, v in (r or {}).items() if k not in LABEL_KEYS_PTS and v is not None and str(v).strip().lower() not in EMPTY_MARKERS_PTS]) for r in rows_data if r)
        if dy:
            doc_points_dict[str(dy)] += t_points
        
        found_years = []
        if ty:
            for y in ty:
                if y:
                    m_ajaran = re.search(r'\b(20\d{2})/20\d{2}\b', str(y))
                    if m_ajaran:
                        yr_val = int(m_ajaran.group(1))
                    else:
                        m = re.search(r'\b(20\d{2}|19\d{2})\b', str(y))
                        yr_val = int(m.group(1)) if m else None
                    if yr_val:
                        capped = min(yr_val, 2025)
                        if 2010 <= capped <= 2025 and capped not in found_years:
                            found_years.append(capped)
        if not found_years:
            found_years = [min((dy - 1) if dy else 2025, 2025)]
            
        n = len(found_years)
        b_rows = r_count // n
        rem_rows = r_count % n
        b_pts = t_points // n
        rem_pts = t_points % n
        
        for idx, yr in enumerate(found_years):
            ref_rows[str(yr)] += b_rows + (1 if idx < rem_rows else 0)
            ref_points[str(yr)] += b_pts + (1 if idx < rem_pts else 0)
            
    cum_rows = 0
    cum_pts = 0
    growth_data_rows = []
    growth_data_points = []
    for idx, yr in enumerate(years):
        if has_real_rows:
            cum_rows += row_counts_dict.get(yr, 0)
            cum_pts += doc_points_dict.get(yr, 0)
        else:
            cum_rows += table_counts[idx] * 35
            cum_pts += table_counts[idx] * 350
        growth_data_rows.append(cum_rows)
        growth_data_points.append(cum_pts)

    final_rows = {}
    final_pts = {}
    for yr in set(list(ref_rows.keys()) + list(ref_points.keys())):
        target_yr = '2018' if int(yr) < 2018 else yr
        final_rows[target_yr] = final_rows.get(target_yr, 0) + ref_rows.get(yr, 0)
        final_pts[target_yr] = final_pts.get(target_yr, 0) + ref_points.get(yr, 0)

    sorted_ref_years = sorted(final_rows.keys(), key=lambda x: int(x))
    ref_year_labels = sorted_ref_years
    ref_year_rows_data = [final_rows[yr] for yr in sorted_ref_years]
    ref_year_points_data = [final_pts[yr] for yr in sorted_ref_years]
        
    ref_year_chart = {
        "labels": ref_year_labels,
        "datasets": [
            {
                "label": "Banyak Titik Nilai Data",
                "data": ref_year_points_data,
                "backgroundColor": "rgba(13, 148, 136, 0.82)",
                "borderColor": "rgba(13, 148, 136, 1)",
                "borderWidth": 1.5,
                "borderRadius": 5,
                "order": 1
            },
            {
                "label": "Baris Record Data",
                "data": ref_year_rows_data,
                "backgroundColor": "rgba(16, 185, 129, 0.8)",
                "borderColor": "rgba(16, 185, 129, 1)",
                "borderWidth": 1.5,
                "borderRadius": 5,
                "order": 2
            }
        ]
    }

    res_chart = {
        "bar_chart": {
            "labels": years,
            "datasets": [
                {
                    "label": "Jumlah Tabel Terintegrasi",
                    "data": table_counts,
                    "backgroundColor": "rgba(37, 99, 235, 0.75)",
                    "borderColor": "rgba(37, 99, 235, 1)",
                    "borderWidth": 1.5,
                    "borderRadius": 6
                }
            ]
        },
        "donut_chart": {
            "labels": list(cat_counts.keys()),
            "datasets": [
                {
                    "data": list(cat_counts.values()),
                    "backgroundColor": [
                        "rgba(59, 130, 246, 0.85)",
                        "rgba(16, 185, 129, 0.85)",
                        "rgba(245, 158, 11, 0.85)",
                        "rgba(13, 148, 136, 0.85)"
                    ],
                    "borderColor": "#ffffff",
                    "borderWidth": 2,
                    "hoverOffset": 4
                }
            ]
        },
        "line_chart": {
            "labels": years,
            "datasets": [
                {
                    "label": "Banyak Titik Data (Akumulatif)",
                    "data": growth_data_points,
                    "fill": True,
                    "backgroundColor": "rgba(13, 148, 136, 0.15)",
                    "borderColor": "rgba(13, 148, 136, 1)",
                    "borderWidth": 2.5,
                    "tension": 0.35,
                    "pointBackgroundColor": "#0d9488",
                    "pointRadius": 4.5,
                    "order": 1
                },
                {
                    "label": "Baris Record Data (Akumulatif)",
                    "data": growth_data_rows,
                    "fill": True,
                    "backgroundColor": "rgba(56, 189, 248, 0.15)",
                    "borderColor": "rgba(2, 132, 199, 1)",
                    "borderWidth": 2.5,
                    "tension": 0.35,
                    "pointBackgroundColor": "#0284c7",
                    "pointRadius": 4.5,
                    "order": 2
                }
            ]
        },
        "ref_year_chart": ref_year_chart,
        "labels": years,
        "datasets": [
            {
                "label": "Jumlah Tabel Terintegrasi",
                "data": table_counts,
                "backgroundColor": "rgba(59, 130, 246, 0.65)",
                "borderColor": "rgba(59, 130, 246, 1)",
                "borderWidth": 2,
                "borderRadius": 6
            }
        ]
    }

    with _CHART_CACHE_LOCK:
        _CHART_CACHE = res_chart
        _CHART_CACHE_TIME = time.time()

    return res_chart


@router.get("/categories")
def list_categories(response: Response, db: Session = Depends(get_db)):
    """Daftar 4 kategori portal + jumlah tabel (sumber tunggal text_utils)."""
    response.headers["Cache-Control"] = "public, s-maxage=300, stale-while-revalidate=600"
    counts = {c["slug"]: 0 for c in CATEGORIES}
    rows = db.query(models.DataTable.table_name).all()
    for (tname,) in rows:
        counts[category_slug_for_table(tname)] += 1
    return {
        "status": "success",
        "data": [
            {"slug": c["slug"], "label": c["label"], "babs": c["babs"], "tables": counts[c["slug"]]}
            for c in CATEGORIES
        ],
    }


@router.get("/categories/{slug}/tables")
def tables_by_category(slug: str, response: Response, year: int | None = None, db: Session = Depends(get_db)):
    """Daftar tabel per kategori (filter opsional ?year=)."""
    response.headers["Cache-Control"] = "public, s-maxage=300, stale-while-revalidate=600"
    slugs = {c["slug"] for c in CATEGORIES}
    if slug not in slugs:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Kategori tidak dikenal")
    q = db.query(models.DataTable, models.Document).join(
        models.Document, models.DataTable.document_id == models.Document.id
    )
    if year:
        q = q.filter(models.Document.year == year)
    out = []
    for t, d in q.all():
        if category_slug_for_table(t.table_name) != slug:
            continue
        out.append({
            "table_id": t.id,
            "table_name": t.table_name,
            "document_id": d.id,
            "document_name": d.filename,
            "year": d.year,
            "data_year": d.data_year,
        })
    out.sort(key=lambda r: (r["year"] or 0, r["table_name"] or ""))
    return {"status": "success", "data": out}
