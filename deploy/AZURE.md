# Panduan Migrasi SIPEDAS ke VPS Azure (Azure for Students)

Panduan ini memindahkan SIPEDAS dari VPS lama ke **VPS Azure** memakai
**Docker Compose** dengan **database tetap di Supabase** (tidak dipindah),
lalu **domain `sipedas.kyronix.my.id` dialihkan** dan VPS lama dimatikan.

Keputusan yang sudah dipilih:

| Aspek | Pilihan |
| :--- | :--- |
| Database | Tetap di **Supabase** (VPS tidak menjalankan Postgres → hemat RAM) |
| Metode deploy | **Docker Compose** (`docker-compose.supabase.yml`) |
| Domain | Tetap `sipedas.kyronix.my.id`, VPS lama dimatikan setelah stabil |

---

## 0. Prasyarat

- Akun **Azure for Students** (kredit ± USD 100, masa berlaku ± 12 bulan).
- Akses **SSH** ke VPS (kunci `id_ed25519` / `id_rsa`).
- **Kontrol DNS** domain `sipedas.kyronix.my.id` (untuk mengganti A record).
- Kode terbaru **sudah di-push ke GitHub** — `deploy/deploy.sh` memakai
  `git pull origin main`, jadi perubahan lokal wajib di-commit & push dulu.

> ⚠️ **Biaya & masa berlaku kredit**
> - VM **B1s** (1 vCPU / 1 GB RAM) gratis **750 jam/bulan** selama masa kredit.
> - Pasang **Budget Alert** di Azure (Cost Management → Budgets → mis. 80 USD)
>   supaya tidak ada kejutan.
> - Saat tidak dipakai, **deallocate** agar jam gratis tidak terbakar:
>   `az vm deallocate --resource-group RG --name NAMA-VM`
> - Setelah kredit habis / masa studi selesai, VM **wajib dihapus** atau akan
>   dikenakan biaya.

---

## 1. Buat VM di Azure

**Via Portal:** Create a resource → Compute → *Ubuntu Server 24.04 LTS* (atau 22.04 LTS)
→ Size **Standard_B1s** → Region **(Asia Pacific) Southeast Asia** (Singapura, paling dekat ke Indonesia).

**Via Azure CLI:**

```bash
az group create --name rg-sipedas --location southeastasia

az vm create \
  --resource-group rg-sipedas \
  --name vm-sipedas \
  --image Ubuntu2404 \
  --size Standard_B1s \
  --admin-username azureuser \
  --ssh-key-values ~/.ssh/id_ed25519.pub \
  --public-ip-sku Standard

# Catat IP publiknya
az vm show -d -g rg-sipedas -n vm-sipedas --query publicIps -o tsv
```

### Buka port di NSG (wajib)

| Port | Protokol | Sumber disarankan | Fungsi |
| :--- | :--- | :--- | :--- |
| 22 | TCP | IP Anda saja (`<IP-RUMAH>/32`) | SSH |
| 80 | TCP | `0.0.0.0/0` | HTTP + verifikasi Let's Encrypt |
| 443 | TCP | `0.0.0.0/0` | HTTPS |

```bash
az vm open-port --resource-group rg-sipedas --name vm-sipedas --port 80
az vm open-port --resource-group rg-sipedas --name vm-sipedas --port 443
# 22 biasanya sudah terbuka oleh pembuatan VM; batasi ke IP Anda di NSG.
```

---

## 2. Install Docker di VPS

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER && newgrp docker
docker compose version   # pastikan "Docker Compose version v2..." muncul
```

---

## 3. Salin kode & konfigurasi

```bash
cd /var/www
git clone <URL-REPO-GITHUB> sipedas
cd sipedas
```

Buat `.env` dari template:

```bash
cp .env.supabase.example .env
nano .env
```

Isi minimal:

```dotenv
DATABASE_URL=postgresql+psycopg2://USER:PASSWORD@aws-0-xxxx.pooler.supabase.com:6543/postgres
SIPEDAS_DOMAIN=sipedas.kyronix.my.id
NGINX_CONF=sipedas.conf
COMPOSE_FILE=docker-compose.supabase.yml
```

`DATABASE_URL` persis seperti yang dipakai lokal (ada di `start.bat`).

---

## 4. Jalankan (HTTP dulu, sebelum SSL)

```bash
docker compose up -d --build
docker compose ps            # web, proxy harus "running"/"healthy"
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1/health   # harus 200
```

Kalau `web` OOM/keluar di log `Killed`, turunkan worker di `.env`:
`UVICORN_WORKERS=1`, lalu `docker compose up -d`.

---

## 5. Arahkan domain ke Azure

Di panel DNS domain Anda, buat/ubah record:

```
Type: A    Name: sipedas    Value: <IP-PUBLIK-AZURE>    TTL: 3600
```

Tunggu propagasi, lalu pastikan benar:

```bash
dig +short sipedas.kyronix.my.id      # harus keluar IP Azure
```

> **Jangan ganti DNS sebelum langkah 4 sukses** — dan sebaiknya VPS lama
> masih hidup sampai langkah 8, agar selalu ada cadangan.

---

## 6. Sertifikat HTTPS (Let's Encrypt)

```bash
docker compose --profile certbot run --rm certbot certonly \
  --webroot -w /var/www/certbot \
  -d sipedas.kyronix.my.id \
  --agree-tos -m email-anda@example.com --no-eff-email
```

Setelah sertifikat terbit, pindah ke konfigurasi TLS di `.env`:

```bash
# di .env: NGINX_CONF=sipedas-tls.conf
sed -i 's/^NGINX_CONF=.*/NGINX_CONF=sipedas-tls.conf/' .env
docker compose up -d proxy
```

Sertifikat Let's Encrypt berlaku 90 hari — jadwalkan perpanjangan:

```bash
echo '0 3 * * * cd /var/www/sipedas && docker compose --profile certbot run --rm certbot renew --webroot -w /var/www/certbot --quiet && docker compose restart proxy' \
  | crontab -
```

---

## 7. Verifikasi publik

```bash
for p in /health /login /docs; do
  printf '%s -> ' "$p"
  curl -so /dev/null -w '%{http_code}\n' --max-time 20 "https://sipedas.kyronix.my.id$p"
done
# Diharapkan: /health 200, /login 200, /docs 404
```

`/docs 404` memang diharapkan — dokumentasi API sengaja tidak dipublikasikan.

---

## 8. Matikan VPS lama (setelah stabil)

Amati 1–2 hari dulu, baru:

```bash
# di VPS lama — berhenti total (tidak dihitung sebagai running, tapi tetap
# menyimpan disk; untuk menghapus biaya sepenuhnya, delete VM-nya)
sudo systemctl stop sipedas nginx
```

Atau lewat portal Azure: *Stop* (deallocate) untuk hemat kredit, *Delete*
bila sudah yakin tidak kembali.

---

## 9. Update berkala

Di VPS Azure (repo sudah mengandung `deploy/deploy.sh`):

```bash
update-sipedas            # bila wrapper sudah dibuat, ATAU:
cd /var/www/sipedas && ./deploy/deploy.sh
```

Urutannya: `git pull` → `docker compose build` → `up -d` → tunggu `/health`
→ verifikasi publik (`/health`, `/login`, `/docs`). Kode keluar ≠ 0 bila ada
langkah gagal.

Membuat wrapper sekali di server:

```bash
ln -sfn /var/www/sipedas/deploy/deploy.sh /usr/local/bin/update-sipedas
```

---

## Troubleshooting cepat

| Gejala | Penyebab | Solusi |
| :--- | :--- | :--- |
| `502 Bad Gateway` | Backend mati/belum siap | `docker compose logs --tail 40 web`, lalu `docker compose up -d` |
| Halaman kosong / connection refused | Port 80/443 belum dibuka di NSG | Buka port di NSG (langkah 1) |
| `CERTIFICATE_NOT_YET_VALID` | DNS belum propagas ke IP Azure | Cek `dig`, tunggu TTL |
| `web` sering mati (OOM) | RAM 1 GB kurang untuk 2 worker | `UVICORN_WORKERS=1` di `.env`, `docker compose up -d` |
| `git pull` gagal *divergent histories* | Riwayat Git server berbeda | `git fetch origin && git reset --hard origin/main` (tidak menghapus `.env`/`venv`) |
| Login/lambat | Latensi ke Supabase | Normal bila region Supabase jauh; pertimbangkan connection pooler Supabase |
