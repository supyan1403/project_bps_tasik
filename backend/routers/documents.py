from __future__ import annotations

import logging
import re
import threading

import models
import schemas
from database import get_db
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel
from routers.auth import log_activity, require_admin
from sqlalchemy import func
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["Publikasi & Import Excel"])


def sanitize_template_filename(table_name: str) -> str:
    """Membersihkan nama tabel menjadi nama file template Excel yang aman."""
    if not table_name:
        return "template.xlsx"
    clean_name = str(table_name).strip()
    m = re.search(r'\(Hal[_\s]+([\d,_\s]+)\)', clean_name, re.IGNORECASE)
    if m:
        pages = re.findall(r'\d+', m.group(1))
        if len(pages) > 2:
            first_p = pages[0]
            last_p = pages[-1]
            new_hal = f"(Hal_{first_p}-{last_p})"
            clean_name = clean_name[:m.start()] + new_hal + clean_name[m.end():]
    clean_name = clean_name.replace(' ', '_').replace('/', '-').replace(':', '-').replace('*', '').replace('?', '').replace('"', '').replace('<', '').replace('>', '').replace('|', '')
    if len(clean_name) > 120:
        clean_name = clean_name[:120].rstrip('_- ')
    return f"{clean_name}.xlsx"


class TOCItem(BaseModel):
    title: str
    start_page: int
    end_page: int


class UpdateDocumentRequest(BaseModel):
    year: int | None = None
    data_year: int | None = None
    filename: str | None = None


class UpdateBabRequest(BaseModel):
    title: str


class CreateBabRequest(BaseModel):
    num: int
    title: str


_BAB_NAMES = {
    1: "Geografi dan Iklim",
    2: "Pemerintahan",
    3: "Penduduk dan Ketenagakerjaan",
    4: "Sosial dan Kesejahteraan Rakyat",
    5: "Pertanian, Kehutanan, Peternakan, dan Perikanan",
    6: "Industri, Pertambangan, dan Energi",
    7: "Perdagangan",
    8: "Hotel dan Pariwisata",
    9: "Transportasi dan Komunikasi",
    10: "Keuangan Daerah dan Harga",
    11: "Pengeluaran Penduduk",
    12: "Pendapatan Regional",
    13: "Perbandingan Regional / Antar Wilayah",
}

_TOC_CACHE: dict[int, list] = {}
_TOC_CACHE_LOCK = threading.Lock()
_DOC_TABLES_CACHE: dict[int, list] = {}
_DOC_TABLES_CACHE_LOCK = threading.Lock()


def _invalidate_doc_cache(doc_id: int):
    with _DOC_TABLES_CACHE_LOCK:
        _DOC_TABLES_CACHE.pop(doc_id, None)
    with _TOC_CACHE_LOCK:
        _TOC_CACHE.pop(doc_id, None)


def _auto_toc_from_tables(tables: list) -> list:
    """Susun daftar bab dari nomor Tabel_X di database (tanpa baca PDF)."""
    babs = set()
    for t in tables:
        m = re.match(r'Tabel[\s_]*(\d+)', t.table_name or '', re.IGNORECASE)
        if m:
            babs.add(int(m.group(1)))
    toc = []
    for b in sorted(babs):
        toc.append({
            "bab_num": b,
            "num": b,
            "title": f"Bab {b} - {_BAB_NAMES.get(b, f'Bab {b}')}",
            "start_page": b,
            "end_page": b,
        })
    return toc


@router.post("/documents/create", response_model=schemas.DocumentOut)
def create_manual_document(doc_in: schemas.DocumentCreate, db: Session = Depends(get_db), admin: dict = Depends(require_admin)):
    """Membuat entri publikasi baru (portal data: tanpa upload file)."""
    clean_filename = (doc_in.filename or "").strip()
    if not clean_filename:
        raise HTTPException(status_code=400, detail="Nama publikasi wajib diisi.")
    if not doc_in.year or doc_in.year < 1900 or doc_in.year > 2100:
        raise HTTPException(status_code=400, detail="Tahun publikasi tidak valid (1900 - 2100).")

    existing = db.query(models.Document).filter(
        models.Document.filename == clean_filename,
        models.Document.year == doc_in.year
    ).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Publikasi '{clean_filename}' ({doc_in.year}) sudah terdaftar.")

    final_data_year = doc_in.data_year if doc_in.data_year is not None else (doc_in.year - 1 if doc_in.year else None)
    db_doc = models.Document(filename=clean_filename, year=doc_in.year, data_year=final_data_year, status="ready")
    db.add(db_doc)
    db.commit()
    db.refresh(db_doc)
    log_activity(db, "create_publication", clean_filename, {"year": doc_in.year, "data_year": final_data_year, "doc_id": db_doc.id})
    return db_doc


@router.get("/documents", response_model=list[schemas.DocumentOut])
def get_documents(response: Response, skip: int = 0, limit: int = 100, db: Session = Depends(get_db)):
    """Mengambil daftar publikasi beserta jumlah tabel yang terkait."""
    response.headers["Cache-Control"] = "public, s-maxage=300, stale-while-revalidate=600"
    results = (
        db.query(
            models.Document,
            func.count(models.DataTable.id).label("table_count")
        )
        .outerjoin(models.DataTable, models.Document.id == models.DataTable.document_id)
        .group_by(models.Document.id)
        .order_by(models.Document.year.desc(), models.Document.id.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )
    docs_out = []
    for doc, count in results:
        docs_out.append({
            "id": doc.id,
            "filename": doc.filename,
            "year": doc.year,
            "data_year": doc.data_year,
            "status": "ready",
            "created_at": doc.created_at,
            "table_count": count
        })
    return docs_out


@router.get("/documents/{doc_id}/toc")
def get_document_toc(doc_id: int, response: Response, db: Session = Depends(get_db)):
    """Mengambil daftar bab publikasi dari data tabel (tanpa mesin ekstrak)."""
    response.headers["Cache-Control"] = "public, s-maxage=300, stale-while-revalidate=600"

    with _TOC_CACHE_LOCK:
        if doc_id in _TOC_CACHE:
            return _TOC_CACHE[doc_id]

    doc = db.query(models.Document).filter(models.Document.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Publikasi tidak ditemukan")

    tables = db.query(models.DataTable).filter(models.DataTable.document_id == doc_id).all()
    toc = _auto_toc_from_tables(tables)

    with _TOC_CACHE_LOCK:
        _TOC_CACHE[doc_id] = toc
    return toc


@router.post("/documents/{doc_id}/toc")
def save_document_toc(doc_id: int, toc_data: list[TOCItem], db: Session = Depends(get_db), admin: dict = Depends(require_admin)):
    """Arsip: daftar bab kini dibaca dari data tabel, tidak disimpan ke file."""
    doc = db.query(models.Document).filter(models.Document.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Publikasi tidak ditemukan")
    _invalidate_doc_cache(doc_id)
    log_activity(db, "update_bab", f"doc_id={doc_id}", {"count": len(toc_data)})
    return {"status": "success", "message": "Daftar bab dibaca dari data tabel"}


@router.post("/documents/{doc_id}/detect_toc")
def detect_document_toc(doc_id: int, db: Session = Depends(get_db), admin: dict = Depends(require_admin)):
    """Arsip: deteksi otomatis PDF dimatikan. Daftar bab dibaca dari data tabel."""
    doc = db.query(models.Document).filter(models.Document.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Publikasi tidak ditemukan")
    tables = db.query(models.DataTable).filter(models.DataTable.document_id == doc_id).all()
    toc = _auto_toc_from_tables(tables)
    _invalidate_doc_cache(doc_id)
    return {"status": "success", "message": f"Menemukan {len(toc)} bab dari data tabel.", "data": toc}


@router.delete("/documents/{doc_id}")
def delete_document(doc_id: int, db: Session = Depends(get_db), admin: dict = Depends(require_admin)):
    """Menghapus publikasi beserta SEMUA tabel dan baris di bawahnya (permanen).

    PERINGATAN: cascade delete — konfirmasi di frontend wajib sebut jumlah tabel + baris.
    """
    from routers.admin import backup_database
    doc = db.query(models.Document).filter(models.Document.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Publikasi tidak ditemukan")

    table_count = db.query(models.DataTable).filter(models.DataTable.document_id == doc_id).count()
    row_count = (
        db.query(models.TableRow)
        .join(models.DataTable, models.TableRow.table_id == models.DataTable.id)
        .filter(models.DataTable.document_id == doc_id)
        .count()
    )

    try:
        backup_database()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Penghapusan dibatalkan: backup otomatis gagal ({e!s})")

    db.delete(doc)
    db.commit()
    _invalidate_doc_cache(doc_id)
    log_activity(db, "delete_publication", doc.filename or f"doc_id={doc_id}",
                 {"doc_id": doc_id, "tables": table_count, "rows": row_count})
    return {"message": f"Publikasi dihapus ({table_count} tabel, {row_count} baris ikut terhapus)."}


@router.put("/documents/{doc_id}")
def update_document(doc_id: int, req: UpdateDocumentRequest, db: Session = Depends(get_db), admin: dict = Depends(require_admin)):
    """Memperbarui metadata publikasi (tahun, nama file, tahun data)."""
    doc = db.query(models.Document).filter(models.Document.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Publikasi tidak ditemukan")
    if req.year is not None:
        doc.year = req.year
    if req.data_year is not None:
        doc.data_year = req.data_year
    elif req.year is not None and doc.data_year is None:
        doc.data_year = req.year - 1
    if req.filename is not None and req.filename.strip():
        doc.filename = req.filename.strip()
    doc.status = "ready"
    db.commit()
    db.refresh(doc)
    return {
        "status": "success",
        "message": "Publikasi berhasil diperbarui",
        "document": {"id": doc.id, "year": doc.year, "data_year": doc.data_year, "filename": doc.filename}
    }


@router.put("/documents/{doc_id}/bab/{bab_num}")
def update_document_bab(doc_id: int, bab_num: int, req: UpdateBabRequest, db: Session = Depends(get_db), admin: dict = Depends(require_admin)):
    """Arsip: judul bab mengikuti data tabel. Endpoint dipertahankan agar UI lama tidak pecah."""
    doc = db.query(models.Document).filter(models.Document.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Publikasi tidak ditemukan")

    new_title = (req.title or "").strip()
    if not new_title:
        raise HTTPException(status_code=400, detail="Judul bab tidak boleh kosong")
    _invalidate_doc_cache(doc_id)
    return {"status": "success", "message": f"Bab {bab_num} dibaca dari data tabel", "title": new_title}


@router.post("/documents/{doc_id}/bab")
def create_document_bab(doc_id: int, req: CreateBabRequest, db: Session = Depends(get_db), admin: dict = Depends(require_admin)):
    """Membuat bab baru pada publikasi (dicatat, struktur mengikuti data tabel)."""
    return update_document_bab(doc_id=doc_id, bab_num=req.num, req=UpdateBabRequest(title=req.title), db=db, admin=admin)


@router.delete("/documents/{doc_id}/bab/{bab_num}")
def delete_document_bab(doc_id: int, bab_num: int, db: Session = Depends(get_db), admin: dict = Depends(require_admin)):
    """Menghapus bab beserta semua tabel dan data terkait (permanen, backup otomatis)."""
    from routers.admin import backup_database
    doc = db.query(models.Document).filter(models.Document.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Publikasi tidak ditemukan")

    try:
        backup_database()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Penghapusan dibatalkan: backup otomatis gagal ({e!s})")

    tables = db.query(models.DataTable).filter(models.DataTable.document_id == doc_id).all()
    deleted_tables = 0
    deleted_rows = 0
    for t in tables:
        m = re.search(r'Tabel[\s_]*(\d+)', t.table_name or '', re.IGNORECASE)
        if m and int(m.group(1)) == bab_num:
            deleted_rows += db.query(models.TableRow).filter(models.TableRow.table_id == t.id).count()
            db.query(models.TableRow).filter(models.TableRow.table_id == t.id).delete()
            db.delete(t)
            deleted_tables += 1

    db.commit()
    _invalidate_doc_cache(doc_id)
    log_activity(db, "delete_bab", f"doc_id={doc_id} bab={bab_num}",
                 {"tables": deleted_tables, "rows": deleted_rows})
    return {"status": "success", "message": f"Berhasil menghapus Bab {bab_num} ({deleted_tables} tabel, {deleted_rows} baris terhapus)."}


@router.get("/documents/{doc_id}/tables", response_model=list[schemas.DataTableOut])
def get_document_tables(doc_id: int, response: Response, db: Session = Depends(get_db)):
    """Mengambil daftar tabel yang terkait dengan publikasi tertentu."""
    response.headers["Cache-Control"] = "public, s-maxage=300, stale-while-revalidate=600"

    with _DOC_TABLES_CACHE_LOCK:
        if doc_id in _DOC_TABLES_CACHE:
            return _DOC_TABLES_CACHE[doc_id]

    tables = db.query(models.DataTable).filter(models.DataTable.document_id == doc_id).all()
    table_ids = [t.id for t in tables]
    if table_ids:
        loaded_table_ids = {
            r[0] for r in db.query(models.TableRow.table_id)
            .filter(models.TableRow.table_id.in_(table_ids))
            .distinct().all()
        }
    else:
        loaded_table_ids = set()
    for t in tables:
        t.has_db_data = t.id in loaded_table_ids

    with _DOC_TABLES_CACHE_LOCK:
        _DOC_TABLES_CACHE[doc_id] = tables

    return tables
