#!/usr/bin/env python3
"""
Konversi SHP administratif desa (LapakGIS) -> GeoJSON kecamatan
Dissolve berdasarkan nama kecamatan (field WADMKC/KECAMATAN).
Output: frontend/static/tasikmalaya_kec.geojson
"""
import json
import os
import sys

try:
    import shapefile
    from shapely.geometry import shape, mapping
    from shapely.ops import unary_union
except ImportError as e:
    print("Missing deps:", e)
    sys.exit(1)

SHP_PATH = r"C:\Users\MyBook Z Series\Downloads\[LapakGIS.com] KAB. TASIKMALAYA\ADMINISTRASIDESA_AR_25K.shp"
OUT_PATH = r"D:\Kuliah\KP\project_bps_tasik\frontend\static\tasikmalaya_kec.geojson"

# Hanya desa milik Kabupaten Tasikmalaya (WADMKK pernah "Tasikmalaya" &
# "Kabupaten Tasikmalaya"). SHP mencakup kabupaten tetangga (Ciamis, Garut, ...)
# yang harus dibuang.
KAB_KEEP = {"Tasikmalaya", "Kabupaten Tasikmalaya"}

# Normalisasi ejaan nama kecamatan ke konvensi GeoJSON yang dipakai backend
# (_KEC_ALIAS memetakan nama DB -> nama GeoJSON). "Pancatengah" & "Panca Tengah"
# adalah satu kecamatan dengan dua ejaan desa -> gabung ke "Panca Tengah".
NAME_FIX = {"Pancatengah": "Panca Tengah"}

# Baca SHP
sf = shapefile.Reader(SHP_PATH)
fields = [f[0] for f in sf.fields[1:]]  # skip deletion flag
print("Fields:", fields)

# Cari field kecamatan
kec_field = None
for f in ("WADMKC", "KECAMATAN", "NAMOBJ", "NAMA", "KDKEC"):
    if f in fields:
        kec_field = f
        break

if not kec_field:
    print("Tidak ditemukan field kecamatan")
    sys.exit(1)

print(f"Using field: {kec_field}")

from collections import defaultdict
geoms_by_kec = defaultdict(list)

for sr in sf.shapeRecords():
    rec = sr.record
    kab_name = str(rec[fields.index("WADMKK")]).strip()
    if kab_name not in KAB_KEEP:
        continue
    kec_name = str(rec[fields.index(kec_field)]).strip()
    if not kec_name:
        continue
    kec_name = NAME_FIX.get(kec_name, kec_name)  # gabung duplikat ejaan
    geom = shape(sr.shape.__geo_interface__)
    if geom.is_valid and not geom.is_empty:
        geoms_by_kec[kec_name].append(geom)

print(f"Kecamatan ditemukan: {len(geoms_by_kec)}")
for k in sorted(geoms_by_kec):
    print(f"  {k}: {len(geoms_by_kec[k])} polygon")

# Dissolve per kecamatan
features = []
for kec_name, geoms in sorted(geoms_by_kec.items()):
    try:
        union = unary_union(geoms)
        if union.is_empty:
            continue
        # Sederhanakan (toleransi ~80 m) agar SVG inline ringan tanpa
        # mengubah bentuk kasar kecamatan.
        union = union.simplify(0.0008, preserve_topology=True)
        if union.is_empty:
            continue
        if union.geom_type == "GeometryCollection":
            # ambil polygon saja
            polys = [g for g in union.geoms if g.geom_type in ("Polygon", "MultiPolygon")]
            if not polys:
                continue
            union = unary_union(polys)
        features.append({
            "type": "Feature",
            "properties": {"kecamatan": kec_name},
            "geometry": mapping(union)
        })
    except Exception as e:
        print(f"  SKIP {kec_name}: {e}")

geojson = {"type": "FeatureCollection", "features": features}

with open(OUT_PATH, "w", encoding="utf-8") as f:
    json.dump(geojson, f, ensure_ascii=False, separators=(",", ":"))

print(f"\nWritten {len(features)} features to {OUT_PATH}")
print("Done")
