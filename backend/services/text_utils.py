"""Utilitas teks & angka portal data (pindahan dari pipeline, tanpa mesin ekstrak PDF)."""
import re


# ===== KATEGORI PORTAL (sumber tunggal) =====
# Dipetakan dari nomor bab Tabel_X. Bab 6 Industri masuk Ekonomi (bukan Sosial).
CATEGORIES = [
    {"slug": "sosial-kesejahteraan", "label": "Sosial & Kesejahteraan", "babs": [3, 4]},
    {"slug": "pertanian-lingkungan", "label": "Pertanian & Lingkungan", "babs": [1, 5]},
    {"slug": "ekonomi-pdrb", "label": "Ekonomi & PDRB", "babs": [6, 7, 8, 9, 10, 11, 12, 13]},
    {"slug": "pemerintahan-wilayah", "label": "Pemerintahan & Wilayah", "babs": [2]},
]

_CATEGORY_BY_BAB = {b: c for c in CATEGORIES for b in c["babs"]}

_CATEGORY_KEYWORDS = [
    ("sosial-kesejahteraan", ["penduduk", "sosial", "didik", "sehat", "miskin", "agama", "kerja", "tenaga"]),
    ("pertanian-lingkungan", ["tani", "kebun", "hutan", "ikan", "iklim", "letak", "geografi", "sawah", "panen"]),
    ("ekonomi-pdrb", ["pdrb", "ekonomi", "harga", "dagang", "industri", "hotel", "wisata", "pariwisata", "transport", "komunikasi", "keuangan", "pengeluaran", "konsumsi", "koperasi", "umkm", "perdagang", "pendapatan", "regional"]),
    ("pemerintahan-wilayah", ["pemerintah", "wilayah", "desa", "kecamatan", "kabupaten"]),
]


def category_slug_for_bab(bab: int | str | None) -> str:
    """Kembalikan slug kategori dari nomor bab (tanpa parsing nama tabel)."""
    try:
        cat = _CATEGORY_BY_BAB.get(int(bab)) if bab is not None else None
        if cat:
            return cat["slug"]
    except (ValueError, TypeError):
        pass
    return "pemerintahan-wilayah"


def category_slug_for_table(table_name: str | None) -> str:
    """Kembalikan slug kategori dari nama tabel (nomor bab dulu, fallback keyword)."""
    m = re.search(r'Tabel[\s_]*(\d+)', table_name or '', re.IGNORECASE)
    if m:
        try:
            cat = _CATEGORY_BY_BAB.get(int(m.group(1)))
            if cat:
                return cat["slug"]
        except ValueError:
            pass
    tn = (table_name or "").lower()
    for slug, words in _CATEGORY_KEYWORDS:
        if any(w in tn for w in words):
            return slug
    return "pemerintahan-wilayah"


def category_label(slug: str) -> str:
    for c in CATEGORIES:
        if c["slug"] == slug:
            return c["label"]
    return slug


def parse_indonesian_number(val_str):
    if not val_str:
        return None
    val_str = str(val_str).strip()
    val_str = re.sub(r'[^\d,\.-]', '', val_str)
    if not val_str:
        return None
    if '.' in val_str and ',' in val_str:
        if val_str.find('.') < val_str.find(','):
            val_str = val_str.replace('.', '').replace(',', '.')
        else:
            val_str = val_str.replace(',', '').replace('.', '.')
    elif ',' in val_str:
        val_str = val_str.replace(',', '.')
    elif '.' in val_str:
        if val_str.count('.') > 1:
            parts = val_str.split('.')
            if len(parts[-1]) in [1, 2] and all(len(p) <= 3 for p in parts[:-1]):
                val_str = "".join(parts[:-1]) + "." + parts[-1]
            else:
                val_str = val_str.replace('.', '')
        else:
            parts = val_str.split('.')
            if parts[0] != '0' and len(parts) == 2 and len(parts[1]) == 3:
                val_str = val_str.replace('.', '')
    try:
        return float(val_str)
    except ValueError:
        return None


ENGLISH_ONLY_WORDS = {
    'district', 'subdistrict', 'population', 'growth', 'rate', 'percentage', 'density',
    'sex', 'ratio', 'age', 'groups', 'male', 'female', 'area', 'month',
    'value', 'amount', 'source', 'continued', 'regency', 'figures',
    'sq', 'people', 'annual', 'number', 'province', 'village', 'sub',
    'and', 'of', 'by', 'in', 'the', 'for', 'to', 'distribution', 'total',
    'municipal', 'city', 'level', 'altitude', 'distance', 'capital',
    'activity', 'main', 'jan', 'january', 'feb', 'february', 'mar', 'march',
    'apr', 'april', 'may', 'jun', 'june', 'jul', 'july', 'aug', 'august',
    'sep', 'september', 'oct', 'october', 'nov', 'november', 'dec', 'december',
    'status', 'employment', 'unemployment', 'labor', 'force', 'participation',
    'work', 'working', 'job', 'industry', 'occupation', 'agriculture',
    'forestry', 'fishing', 'mining', 'quarrying', 'manufacturing',
    'electricity', 'gas', 'water', 'construction', 'trade', 'hotel',
    'restaurant', 'transport', 'communication', 'finance', 'services',
    'irrigation', 'irrigated', 'harvested', 'harvest', 'planted',
    'paddy', 'field', 'fields', 'land', 'dryland', 'wetland', 'rice', 'crop', 'crops',
    'production', 'productivity', 'yield', 'ton', 'hectare', 'ha',
    'food', 'estate', 'plantation', 'livestock', 'cattle', 'poultry',
    'fishery', 'aquaculture', 'capture', 'pond', 'sea', 'river',
    'school', 'education', 'health', 'poverty', 'household', 'family',
    'birth', 'death', 'marriage', 'divorce', 'infant', 'mortality',
    'expenditure', 'income', 'wage', 'salary', 'price', 'index',
    'consumer', 'goods', 'import', 'export', 'balance', 'account',
    'road', 'bridge', 'vehicle', 'car', 'motorcycle', 'bus', 'train',
    'airport', 'port', 'ship', 'passenger', 'cargo', 'unit',
    'not', 'average', 'gross', 'net', 'urban', 'rural',
    'public', 'private', 'government', 'region', 'national', 'local',
    'type', 'category', 'classification', 'description', 'item', 'code',
}

INDO_SAFE_WORDS = {
    'kecamatan', 'kabupaten', 'kelurahan', 'penduduk', 'laju', 'jenis',
    'rasio', 'persentase', 'distribusi', 'kepadatan', 'menurut', 'jumlah',
    'desa', 'tahun', 'pertumbuhan', 'jiwa', 'dan', 'di', 'atau',
    'dalam', 'angka', 'banyaknya', 'tabel', 'klasifikasi',
    'tinggi', 'wilayah', 'jarak', 'ibukota', 'luas', 'daerah', 'pulau',
    'laki', 'perempuan', 'kegiatan', 'utama', 'pekerjaan', 'pengangguran',
    'angkatan', 'kerja', 'partisipasi', 'tpt', 'tpak', 'uraian',
    'jan', 'januari', 'peb', 'pebruari', 'feb', 'februari', 'mar', 'maret',
    'apr', 'april', 'mei', 'juni', 'juli', 'agt', 'agustus',
    'sep', 'september', 'okt', 'oktober', 'nov', 'nopember', 'des', 'desember',
    'pns', 'tni', 'polri', 'sekolah', 'guru', 'murid', 'puskesmas', 'posyandu',
    'sakit', 'klinik', 'agama', 'masjid', 'mushola', 'gereja', 'pura', 'wihara',
    'bencana', 'alam', 'kemiskinan', 'miskin', 'pengeluaran', 'pendapatan',
    'pertanian', 'lahan', 'sawah', 'produksi', 'panen', 'tanaman', 'ternak',
    'perikanan', 'jalan', 'panjang', 'kendaraan', 'mobil', 'motor', 'bank',
    'koperasi', 'pasar', 'harga', 'inflasi', 'pdrb', 'sektor', 'kategori',
    'sumber', 'catatan', 'keterangan', 'asli', 'retribusi', 'pajak',
    'pegawai', 'negeri', 'sipil', 'swasta', 'wiraswasta', 'tani', 'nelayan',
    'pria', 'wanita', 'umur', 'golongan', 'pendidikan', 'sd', 'smp', 'sma',
    'smk', 'mi', 'mts', 'ma', 'universitas', 'diploma', 'sarjana', 'lulusan',
    'fasilitas', 'sarana', 'prasarana', 'listrik', 'air', 'bersih', 'sanitasi',
    'jembatan', 'aspal', 'kerikil', 'tanah', 'rusak', 'baik', 'sedang', 'berat',
    'penyakit', 'kesehatan', 'medis', 'dokter', 'perawat', 'bidan', 'obat',
    'hotel', 'hotels', 'total', 'totals', 'unit', 'units', 'status', 'area',
    'areas', 'bus', 'buses', 'gas', 'internet', 'internets', 'target',
}


def deduplicate_columns(columns) -> list:
    seen = {}
    new_cols = []
    for col in columns:
        col_str = str(col).strip()
        if not col_str:
            col_str = "Kolom_Kosong"
        if col_str in seen:
            seen[col_str] += 1
            new_cols.append(f"{col_str}.{seen[col_str]}")
        else:
            seen[col_str] = 0
            new_cols.append(col_str)
    return new_cols
