        let tables = preloadedTables;
        if (!tables) {
            const loadingDiv = document.createElement("div");
            loadingDiv.id = "tables-loading-spinner";
            loadingDiv.style.textAlign = "center";
            loadingDiv.style.padding = "4rem 2rem";
            loadingDiv.innerHTML = `
                <div class="spinner-border text-primary" role="status" style="width:2.5rem; height:2.5rem; border-width: 0.22em;">
                    <span class="visually-hidden">Loading...</span>
                </div>
                <div class="text-muted small mt-3" style="font-weight:500; letter-spacing: 0.5px;">Memuat daftar tabel...</div>
            `;
            container.appendChild(loadingDiv);

            const tRes = await fetch(`${API_BASE}/documents/${d.id}/tables`);
            tables = await tRes.json();
            loadingDiv.remove();
        }

        

        if (d.status.startsWith('extracting')) {

            const loadingBanner = document.createElement("div");

            loadingBanner.style.background = "var(--warning-light, #fffbeb)";

            loadingBanner.style.border = "1px solid #fcd34d";

            loadingBanner.style.color = "var(--warning-dark, #b45309)";

            loadingBanner.style.padding = "0.75rem 1rem";

            loadingBanner.style.borderRadius = "8px";

            loadingBanner.style.marginBottom = "1.5rem";

            loadingBanner.style.display = "flex";

            loadingBanner.style.alignItems = "center";

            loadingBanner.style.gap = "10px";

            loadingBanner.innerHTML = `

                <div style="width:16px; height:16px; border:2px solid #fcd34d; border-top-color:#b45309; border-radius:50%; animation:spin 1s linear infinite;"></div>

                <style>@keyframes spin { 100% { transform: rotate(360deg); } }</style>

                <span style="font-size:0.95rem; font-weight:500;">Sistem sedang mengekstrak halaman PDF di latar belakang. Anda tetap dapat membuka dan melihat tabel yang sudah ada!</span>

            `;

            container.appendChild(loadingBanner);

        }

        

        // Group tables by Bab
        const grouped = {};

        // 1. Masukkan bab dari docChapters (TOC dokumen)
        if (docChapters) {
            Object.keys(docChapters).forEach(rawNum => {
                const bNum = parseInt(rawNum, 10);
                if (!isNaN(bNum)) {
                    let chapterTitle = getChapterTitle(bNum) || "";
                    chapterTitle = chapterTitle.replace(/^Bab\s+\d+\s*[\-\–\—\.\:]\s*/i, '').trim();
                    if (!chapterTitle || chapterTitle.toLowerCase() === `bab ${bNum}`) {
                        chapterTitle = getBpsStandardTitle(bNum) || `Bab ${bNum}`;
                    }
                    const chapterSuffix = chapterTitle ? ` - ${chapterTitle}` : "";
                    grouped[bNum] = { 
                        name: `Bab ${bNum}${chapterSuffix}`, 
                        cleanTitle: chapterTitle, 
                        num: bNum, 
                        tables: [] 
                    };
                }
            });
        }

        // 2. Petakan tabel ke masing-masing bab
        tables.forEach(t => {
            const match = t.table_name.match(/Tabel[\s_]*(\d+)/i);
            let babName = "Lainnya";
            let cleanTitle = "Lainnya";
            let babNum = 999;
            if (match && match[1]) {
                babNum = parseInt(match[1], 10);
                let chapterTitle = getChapterTitle(babNum) || "";
                chapterTitle = chapterTitle.replace(/^Bab\s+\d+\s*[\-\–\—\.\:]\s*/i, '').trim();
                if (!chapterTitle || chapterTitle.toLowerCase() === `bab ${babNum}`) {
                    chapterTitle = getBpsStandardTitle(babNum) || `Bab ${babNum}`;
                }
                const chapterSuffix = chapterTitle ? ` - ${chapterTitle}` : "";
                babName = `Bab ${babNum}${chapterSuffix}`;
                cleanTitle = chapterTitle;
            }
            if (!grouped[babNum]) grouped[babNum] = { name: babName, cleanTitle: cleanTitle, num: babNum, tables: [] };
            grouped[babNum].tables.push(t);
        });

        if (Object.keys(grouped).length === 0) {
            let msg = d.status.startsWith('extracting') ? "Mohon tunggu sebentar, tabel pertama sedang diekstrak..." : "Belum ada bab atau tabel di publikasi ini. Klik tombol '+ Tambah Bab' atau '+ Tambah Tabel' di atas untuk memulai.";
            const emptyDiv = document.createElement("div");
            emptyDiv.style.textAlign = "center";
            emptyDiv.style.padding = "3rem";
            emptyDiv.className = "doc-empty-state";
            emptyDiv.style.borderRadius = "12px";
            emptyDiv.innerHTML = `<p style="font-style:italic; font-size:1.1rem; margin:0;">${msg}</p>`;
            container.appendChild(emptyDiv);
            return;
        }

        

        if (viewState.selectedBabNum === null) {

            // LEVEL 2: Tampilkan Grid Bab
            const grid = document.createElement("div");
            grid.className = "doc-chapter-grid";
            grid.style.display = "grid";
            grid.style.gridTemplateColumns = "repeat(auto-fill, minmax(280px, 1fr))";
            grid.style.gap = "1.5rem";

            const sortedBabs = Object.values(grouped).sort((a, b) => a.num - b.num);

            sortedBabs.forEach(bab => {
                const card = document.createElement("div");
                card.className = "doc-chapter-card";
                card.style.borderRadius = "16px";
                card.style.padding = "1.5rem 1.25rem";
                card.style.cursor = "pointer";
                card.style.display = "flex";
                card.style.flexDirection = "column";
                card.style.justifyContent = "space-between";
                card.style.alignItems = "center";
                card.style.minHeight = "215px";

                card.onclick = (e) => {
                    if (e.target.closest('button') || e.target.closest('.btn')) return;
                    viewState.selectedBabNum = bab.num;
                    populateDocumentList();
                };

                const safeTitle = _escJs(bab.cleanTitle || bab.name);

                let cardHTML = `
                    <div class="doc-chapter-content-wrap" style="text-align:center; width:100%; display:flex; flex-direction:column; align-items:center;">
                        <div class="doc-bab-badge mb-1" style="font-size: 0.84rem; font-weight: 600; color: var(--primary, #2563eb);">
                            Bab ${bab.num}
                        </div>
                        <h4 class="doc-card-title mb-2" style="font-size: 1.08rem; font-weight: 700; color: var(--text-primary, #0f172a); line-height: 1.35; height: 2.85rem; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; margin: 0; text-align: center;" title="${escHtml(bab.cleanTitle || bab.name)}">
                            ${escHtml(bab.cleanTitle || bab.name)}
                        </h4>
                        <div>
                            <span class="badge bg-light text-secondary border fw-medium px-2.5 py-1 rounded-pill" style="font-size: 0.74rem;">
                                ${bab.tables.length} Tabel
                            </span>
                        </div>
                    </div>
                `;

                const actionBtns = `
                    <div class="doc-chapter-actions-wrap d-flex justify-content-center align-items-center gap-2 mt-auto w-100" onclick="event.stopPropagation()">
                        <button class="btn btn-sm btn-outline-primary rounded-pill px-3 py-1" style="font-size:0.8rem; font-weight:600;" onclick="editBabTitle(${d.id}, ${bab.num}, '${safeTitle}')">
                            <i class="bi bi-pencil me-1"></i> Edit Bab
                        </button>
                        <button class="btn btn-sm btn-outline-danger rounded-pill px-3 py-1" style="font-size:0.8rem; font-weight:600;" onclick="deleteBab(${d.id}, ${bab.num}, '${safeTitle}')">
                            <i class="bi bi-trash me-1"></i> Hapus
                        </button>
                    </div>
                `;

                card.innerHTML = cardHTML + actionBtns;
                grid.appendChild(card);
            });

            container.appendChild(grid);

            

        } else {

            // LEVEL 3: Tampilkan Daftar Tabel

            const bab = grouped[viewState.selectedBabNum];

            if (!bab) {

                viewState.selectedBabNum = null;

                return populateDocumentList();

            }

            if (bab.tables.length === 0) {
                const emptyBabDiv = document.createElement("div");
                emptyBabDiv.className = "text-center p-5 rounded-3 border bg-card";
                emptyBabDiv.innerHTML = `
                    <div class="text-muted mb-3" style="font-size: 0.95rem;">Belum ada tabel di <strong>${escHtml(bab.name)}</strong>.</div>
                    <button onclick="openCreateTableModal(${d.id}, ${bab.num})" class="btn btn-sm fw-semibold px-3.5 py-2 rounded-3 d-inline-flex align-items-center gap-2 shadow-sm text-white" style="background:#059669; border-color:#059669;">
                        <i class="bi bi-plus-circle-fill"></i> Tambah Tabel ke Bab Ini
                    </button>
                `;
                container.appendChild(emptyBabDiv);
                return;
            }

            const tableListWrapper = document.createElement("div");

            tableListWrapper.className = "doc-table-list-wrapper";

            tableListWrapper.style.borderRadius = "12px";

            tableListWrapper.style.overflow = "hidden";

            

            const ul = document.createElement("ul");

            ul.style.listStyle = "none";

            ul.style.padding = "0";

            ul.style.margin = "0";

            

            bab.tables.sort((a, b) => {

                const numA = a.table_name.match(/(\d+\.\d+\.\d+)/);

                const numB = b.table_name.match(/(\d+\.\d+\.\d+)/);

                if (numA && numB) return numA[1].localeCompare(numB[1], undefined, {numeric: true});

                return a.table_name.localeCompare(b.table_name);

            });

            

            bab.tables.forEach((t, index) => {

                const li = document.createElement("li");

                li.className = "doc-table-list-item";

                li.style.borderBottom = index !== bab.tables.length - 1 ? "1px solid #f1f5f9" : "none";

                li.style.transition = "background-color 0.2s ease";

                

                let displayName = formatCleanTableName(t.table_name);

                let displayNum = "";

                let displayNameOnly = displayName;

                const numMatch = displayName.match(/^(Tabel[\s_]*\d+(?:\.\d+)*\s*|^\d+(?:\.\d+)+\s*)/i);

                if (numMatch) {

                    displayNum = numMatch[1].trim();

                    displayNameOnly = displayName.substring(numMatch[0].length).trim();

                }



                const hasDb = t.has_db_data;

                const dbButtonHtml = hasDb

                    ? `<button onclick="viewDataEditor(${t.id}, '${t.table_name.replace(/'/g, "\\'")}')" class="btn btn-sm btn-success" style="font-weight:600; font-size:0.72rem; padding:4px 8px; border-radius:6px;">Lihat DB</button>`

                    : `<button class="btn btn-sm btn-outline-secondary" disabled style="font-weight:500; font-size:0.72rem; padding:4px 8px; border-radius:6px; opacity:0.5; cursor:not-allowed;" title="Data belum ada di database.">Lihat DB (Kosong)</button>`;



                li.innerHTML = `
                    <div class="doc-table-title-container">
                        <div class="doc-card-title d-flex align-items-center flex-wrap" style="line-height: 1.5; white-space: normal;">
                            ${renderCleanTableTitleHtml(t.table_name)}
                        </div>
                    </div>

                    <div class="doc-table-actions">

                        <!-- Quick Snippet & Tren -->

                        <button onclick="openTableSnippet(${t.id})" class="btn btn-sm btn-light border" style="font-weight:600; font-size:0.75rem; padding:4px 9px; border-radius:6px; color:var(--info, #0284c7); background:#f0f9ff; border-color:#bae6fd !important; display:inline-flex; align-items:center; gap:4px;" title="Lihat pratinjau ringkas 5 baris">

                            <i class="bi bi-eye me-1"></i> Snippet

                        </button>

                        <button onclick="openTimeSeriesForTable(${t.id}, '${t.table_name.replace(/'/g, "\\'")}')" class="btn btn-sm btn-light border" style="font-weight:600; font-size:0.75rem; padding:4px 9px; border-radius:6px; color:var(--warning, #d97706); background:var(--warning-light, #fffbeb); border-color:#fde68a !important; display:inline-flex; align-items:center; gap:4px;" title="Buka analisis grafik deret waktu">

                            <i class="bi bi-graph-up-arrow"></i> Tren

                        </button>



                        <!-- Tombol Aksi Data Terpisah -->

                        <button onclick="previewCsv(${t.id}, '${t.table_name.replace(/'/g, "\\'")}')" class="btn btn-sm btn-light border" style="font-weight:600; font-size:0.75rem; padding:4px 10px; border-radius:6px; color:var(--text-secondary, #475569); background:#f8fafc; border-color:#cbd5e1 !important; display:inline-flex; align-items:center; gap:4px;" title="Lihat Data Tabel">

                            <i class="bi bi-table me-1"></i> Lihat Data

                        </button>

                        <button onclick="previewCsvEditor(${t.id}, '${t.table_name.replace(/'/g, "\\'")}')" class="btn btn-sm btn-primary" style="font-weight:600; font-size:0.75rem; padding:4px 10px; border-radius:6px; display:inline-flex; align-items:center; gap:4px; box-shadow: 0 1px 2px rgba(79, 70, 229, 0.2);" title="Edit Data Tabel (Tersimpan ke Database)">

                            <i class="bi bi-pencil-square me-1"></i> Edit Data

                        </button>

                        

                        <!-- Hapus -->

                        <button onclick="deleteTable(${t.id})" class="btn btn-sm btn-outline-danger" style="font-weight:600; font-size:0.75rem; padding:4px 8px; border-radius: 6px; display:inline-flex; align-items:center; gap:3px;" title="Hapus Tabel">

                            <i class="bi bi-trash3"></i>

                        </button>

                    </div>

                `;

                ul.appendChild(li);

            });

            

            tableListWrapper.appendChild(ul);

            container.appendChild(tableListWrapper);

        }

    }

}



function deleteTable(tableId) {

    Swal.fire({

        title: 'Hapus Tabel?',

        text: "Anda yakin ingin menghapus tabel ini secara permanen?",

        icon: 'warning',

        showCancelButton: true,

        confirmButtonColor: cssVar('--danger') || cssVar('--danger') || '#ef4444',

        cancelButtonColor: cssVar('--swal-cancel') || cssVar('--text-muted') || '#cbd5e1',

        confirmButtonText: 'Ya, Hapus',

        cancelButtonText: 'Batal',

        showLoaderOnConfirm: true,

        preConfirm: async () => {

            try {

                const res = await fetch(`${API_BASE}/tables/${tableId}`, { method: "DELETE" });

                if (!res.ok) throw new Error("Gagal menghapus");

                await populateDocumentList();
                notifyDataChange('document');

            } catch (error) {

                Swal.showValidationMessage(`Request failed: ${error}`);

            }

        },

        allowOutsideClick: () => !Swal.isLoading()

    }).then((result) => {

        if (result.isConfirmed) {

            Swal.fire('Terhapus!', 'Tabel berhasil dihapus.', 'success');

        }

    });

}



async function loadToDatabase(tableId) {

    if(!tableId) return;

    

    Swal.fire({

        title: 'Memuat Data',

        text: 'Membaca CSV dan mendeteksi anomali...',

        allowOutsideClick: false,

        didOpen: () => {

            Swal.showLoading();

        }

    });

    

    try {

        const res = await fetch(`${API_BASE}/tables/${tableId}/load`, { method: "POST" });

        if (res.ok) {

            Swal.close();

            viewDataEditor(tableId);
            notifyDataChange('table');

        } else {

            showToast("error", "Gagal", "Gagal memuat data");

        }

    } catch (e) {

        showToast("error", "Error", e.message);

    }

    

    loadDashboardStats();

}



async function viewDataEditor(tableId, tableName = "") {

    if(!tableId) { showToast("warning", "Peringatan", "Pilih tabel dulu!"); return; }

    navigateToEditor(tableId, tableName, 'db');

    buildEditorToolbar(tableId, tableName, 'db');

    await _loadDbIntoEditor(tableId, tableName);

}



window.__tableDataCache = window.__tableDataCache || {};

async function _loadDbIntoEditor(tableId, tableName) {
    const thead = document.getElementById("data-grid-head");
    const tbody = document.getElementById("data-grid-body");

    let payload = window.__tableDataCache[tableId];

    if (!payload) {
        showLoadingModal("Membuka Data Tabel...", "Memuat data baris dan struktur kolom...");
        thead.innerHTML = "<tr><th colspan='20' style='color:var(--text-secondary, #64748b); text-align:center; padding:1.25rem;'><span class='spinner-border spinner-border-sm text-primary me-2' role='status'></span>Memuat data dari database...</th></tr>";
        tbody.innerHTML = "";

        try {
            const res = await fetch(`${API_BASE}/tables/${tableId}/data`);
            payload = await res.json();
            window.__tableDataCache[tableId] = payload;
        } catch(err) {
            thead.innerHTML = `<tr><th style="color:red">Error: ${err.message}</th></tr>`;
            hideLoadingModal();
            return;
        } finally {
            hideLoadingModal();
        }
    }

    try {
        const rows = payload.rows || [];

        const headers = (payload.headers && payload.headers.length > 0)

            ? payload.headers

            : (rows.length > 0 ? Object.keys(rows[0].data) : []);

        const units = payload.units || [];

        const years = payload.years || [];



        thead.innerHTML = ""; tbody.innerHTML = "";



        if (rows.length === 0) {

            thead.innerHTML = "<tr><th>—</th></tr>";

            tbody.innerHTML = `<tr><td style='color:var(--text-secondary, #64748b); padding:2rem; text-align:center;'>Belum ada data di database. Gunakan tombol <b>Load CSV</b> terlebih dahulu dari halaman Daftar Tabel.</td></tr>`;

            return;

        }



        const colTypes = (data && data.column_types) || headers.map((h, idx) => idx === 0 ? 'text' : 'number');

        const formattedHeaders = headers.map((h, idx) => {

            let displayHeader = h.replace(/\.\d+$/, ''); // Strip pandas duplicate suffix (.1)

            const unit = units[idx] != null ? String(units[idx]).trim() : "";
            const year = years[idx] != null ? String(years[idx]).trim() : "";

            const skipUnit = !unit || unit === "-" || unit.toLowerCase() === "satuan";
            const skipYear = !year || year === "-" || year.toLowerCase() === "tahun";

            if (!skipUnit || !skipYear) {
                let suffix = "";
                if (!skipUnit) suffix += unit;
                if (!skipYear) suffix += suffix ? `, ${year}` : year;
                if (suffix) displayHeader += ` (${suffix})`;
            }

            const colType = colTypes[idx] || (idx === 0 ? 'text' : 'number');
            const typeBadge = colType === 'number'
                ? `<span class="col-type-tag type-num" title="Tipe Kolom: Angka / Nilai Statistik BPS">123</span>`
                : `<span class="col-type-tag type-txt" title="Tipe Kolom: Teks / Label Wilayah">Abc</span>`;

            return `<th data-key="${h.replace(/"/g, '&quot;')}"><div class="th-header-cell"><span class="th-text">${displayHeader}</span>${typeBadge}</div></th>`;

        }).join("");

        thead.innerHTML = `<tr><th>Aksi</th>${formattedHeaders}</tr>`;

        rows.forEach(row => {

            const tr = document.createElement("tr");

            tr.id = `row-${row.id}`;

            if(row.is_anomaly) tr.classList.add("row-anomaly");

            const safeBtn = row.is_anomaly 

                ? `<button onclick="markRowSafe(${row.id}, ${tableId}, '${tableName.replace(/'/g, "\\'")}')" class="btn-row-safe" style="background:var(--success, #10b981); border:1px solid var(--success, #10b981); color:white; padding:3px 6px; border-radius:4px; font-size:0.75rem; cursor:pointer; margin-left:4px; font-weight:600;">Aman</button>`

                : '';

            let html = `<td><div class="row-action-cell"><button onclick="deleteRow(${row.id})" class="btn-row-del">Hapus</button>${safeBtn}</div></td>`;

            headers.forEach((h, idx) => {

                let val = row.data[h] != null ? row.data[h] : "";

                if (idx === 0) val = normalizeEntityName(val);

                const colType = colTypes[idx] || (idx === 0 ? 'text' : 'number');

                html += `<td class="editable-cell" contenteditable="plaintext-only" data-type="${colType}" data-col="${h.replace(/"/g, '&quot;')}" onblur="handleCellBlur(${row.id}, '${h.replace(/'/g, "\\'")}', this)" onkeydown="if(event.key === 'Enter') { event.preventDefault(); this.blur(); }">${val}</td>`;

            });

            tr.innerHTML = html;
            tbody.appendChild(tr);
        });
    } catch(err) {
        thead.innerHTML = `<tr><th style="color:red">Error: ${err.message}</th></tr>`;
    } finally {
        hideLoadingModal();
    }
}



async function addDbRow(tableId, tableName) {

    try {

        const res = await fetch(`${API_BASE}/tables/${tableId}/csv/row`, { method: "POST" });

        if (res.ok) {

            // Re-load CSV into DB

            await fetch(`${API_BASE}/tables/${tableId}/load`, { method: "POST" });

            await _loadDbIntoEditor(tableId, tableName);

        } else {

            showToast("error", "Gagal", "Gagal menambah baris");

        }

    } catch(e) {

        showToast("error", "Error", e.message);

    }

}



async function addDbColumn(tableId, tableName) {

    // Use the same column add flow as CSV mode, then reload DB view

    const origState = { ...editorState };

    await addCsvColumn(tableId, tableName);

    // addCsvColumn calls previewCsv at the end; we need to re-enter DB mode

    editorState = origState;

    editorState.mode = 'db';

}



async function handleCellBlur(rowId, column, cellElem) {
    const colType = cellElem.getAttribute('data-type') || 'text';
    let val = cellElem.innerText.trim();

    if (colType === 'number' && val !== '') {
        const isBpsSymbol = /^(\-|--|\.\.\.|n\.a|na|0)$/i.test(val);
        const cleanNum = val.replace(/\./g, '').replace(/,/g, '.').replace(/\s/g, '');
        const isNumeric = !isNaN(Number(cleanNum)) && cleanNum !== '';

        if (!isBpsSymbol && !isNumeric) {
            cellElem.classList.add('cell-invalid-type');
            if (typeof showToast === 'function') {
                showToast('warning', 'Perhatian Format Data', `Kolom "${column}" bertipe Angka. Masukkan nilai angka atau simbol data BPS (- / ...).`);
            }
            setTimeout(() => cellElem.classList.remove('cell-invalid-type'), 3500);
        } else {
            cellElem.classList.remove('cell-invalid-type');
        }
    }

    await updateCell(rowId, column, val);
}

async function updateCell(rowId, column, newValue) {
    const tr = document.getElementById(`row-${rowId}`);
    if (!tr) return;

    const thElements = Array.from(document.getElementById("data-grid-head").querySelector("tr").children).slice(1);
    const headers = thElements.map(th => th.getAttribute('data-key') || th.innerText.trim());
    const cells = Array.from(tr.children).slice(1);

    const newData = {};
    headers.forEach((h, idx) => { 
        if (cells[idx]) {
            newData[h] = cells[idx].innerText.trim(); 
        }
    });

    await fetch(`${API_BASE}/data/${rowId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: newData })
    });
    // Can optionally re-fetch to see if anomaly status changed, but for speed we just save.
}



function deleteRow(rowId) {

    Swal.fire({

        title: 'Hapus Baris?',

        icon: 'warning',

        showCancelButton: true,

        confirmButtonColor: cssVar('--danger') || cssVar('--danger') || '#ef4444',

        cancelButtonColor: cssVar('--swal-cancel') || cssVar('--text-muted') || '#cbd5e1',

        confirmButtonText: 'Ya, Hapus',

        cancelButtonText: 'Batal',

        showLoaderOnConfirm: true,

        preConfirm: async () => {

            try {

                const res = await fetch(`${API_BASE}/data/${rowId}`, { method: "DELETE" });

                if (!res.ok) throw new Error("Gagal");

                document.getElementById(`row-${rowId}`).remove();

                await loadDashboardStats();

            } catch (error) {

                Swal.showValidationMessage(`Gagal menghapus: ${error}`);

            }

        },

        allowOutsideClick: () => !Swal.isLoading()

    });

}



async function markRowSafe(rowId, tableId, tableName) {

    try {

        const res = await fetch(`${API_BASE}/data/${rowId}/safe`, { method: "PUT" });

        if (res.ok) {

            const tr = document.getElementById(`row-${rowId}`);

            if (tr) {

                tr.classList.remove("row-anomaly");

                // Hapus tombol Aman dari kolom Aksi

                const safeBtn = tr.querySelector(".btn-row-safe");

                if (safeBtn) safeBtn.remove();

            }

            await loadDashboardStats();
            notifyDataChange('table_data');

            showToast('success', 'Tandai Aman', 'Baris ini sudah ditandai aman (bukan anomali) dan disimpan.', 2000);

        } else {

            showToast("error", "Gagal", "Gagal menandai baris aman");

        }

    } catch (e) {

        showToast("error", "Error", e.message);

    }

}



async function markAllSafeInTable(tableId, tableName) {

    Swal.fire({

        title: 'Tandai Semua Aman?',

        text: "Seluruh baris berstatus anomali pada tabel ini akan ditandai aman.",

        icon: 'question',

        showCancelButton: true,

        confirmButtonColor: cssVar('--success') || cssVar('--success-emerald') || '#10b981',

        cancelButtonColor: cssVar('--swal-cancel') || cssVar('--text-muted') || '#cbd5e1',

        confirmButtonText: 'Ya, Tandai Semua Aman',

        cancelButtonText: 'Batal'

    }).then(async (result) => {

        if (result.isConfirmed) {

            try {

                const res = await fetch(`${API_BASE}/tables/${tableId}/safe-all`, { method: "PUT" });

                if (res.ok) {

                    showToast('success', 'Berhasil!', 'Semua data tabel telah ditandai aman.');

                    _loadDbIntoEditor(tableId, tableName);

                    loadDashboardStats();
                    notifyDataChange('table_data');

                } else {

                    showToast('error', 'Gagal', 'Gagal memproses permintaan.');

                }

            } catch(e) {

                showToast('error', 'Error', e.message);

            }

        }

    });

}





// --- AUTO REFRESH POLLING ---

let previousDocsForPolling = [];



async function pollStatus() {

    try {

        const res = await fetch(`${API_BASE}/documents`, { cache: "no-store" });

        if (!res.ok) return;

        const currentDocs = await res.json();

        

        let hasChanged = false;

        

        if (currentDocs.length !== previousDocsForPolling.length) {

            hasChanged = true;

        } else {

            for (const cur of currentDocs) {

                const prev = previousDocsForPolling.find(p => p.id === cur.id);

                if (!prev || prev.status !== cur.status) {

                    hasChanged = true;

                    break;

                }

            }

        }

        

        if (hasChanged) {

            previousDocsForPolling = currentDocs;

            

            const isPublikasiActive = document.getElementById('page-publikasi').classList.contains('active');

            const isTabelActive = document.getElementById('page-tabel').classList.contains('active');

            const isDashboardActive = document.getElementById('page-dashboard').classList.contains('active');

            

            if (isPublikasiActive) loadDocuments();

            if (isTabelActive) populateDocumentList();

            if (isDashboardActive) loadDashboardStats();

        }

    } catch(e) {

        // Silently ignore network errors during polling

    }

}



// Start polling every 5 seconds to auto-refresh UI when extraction finishes

setInterval(pollStatus, 5000);

// Initialize the cache on load

fetch(`${API_BASE}/documents`, { cache: "no-store" }).then(r=>r.json()).then(d=>previousDocsForPolling = d).catch(e=>{});





function downloadExcel(tableId) {

    window.location.href = `${API_BASE}/tables/${tableId}/excel`;

}



function downloadCsv(tableId) {

    window.location.href = `${API_BASE}/tables/${tableId}/csv`;

}



/** Mode Lihat CSV: read-only, tidak bisa edit */

async function previewCsv(tableId, tableName, highlightCol) {

    navigateToEditor(tableId, tableName, 'csv-view');

    buildEditorToolbar(tableId, tableName, 'csv-view');

    await _loadCsvIntoEditor(tableId, tableName, false, highlightCol);

}



/** Mode Edit CSV: full CRUD + rename kolom + rename tabel */

async function previewCsvEditor(tableId, tableName) {

    navigateToEditor(tableId, tableName, 'csv-edit');

    buildEditorToolbar(tableId, tableName, 'csv-edit');

    await _loadCsvIntoEditor(tableId, tableName, true);

}



/** Open a table in CSV view mode from anomaly panels / search results / usage modal */

function openTable(tableId) {

    fetch(API_BASE + '/tables/' + tableId)

        .then(function(r) { return r.json(); })

        .then(function(info) {

            previewCsv(tableId, info.table_name || 'Tabel #' + tableId);

        })

        .catch(function() {

            previewCsv(tableId, 'Tabel #' + tableId);

        });

}



/** Open a table in CSV edit mode from search results */

function openTableForEdit(tableId) {

    fetch(API_BASE + '/tables/' + tableId)

        .then(function(r) { return r.json(); })

        .then(function(info) {

            previewCsvEditor(tableId, info.table_name || 'Tabel #' + tableId);

        })

        .catch(function() {

            previewCsvEditor(tableId, 'Tabel #' + tableId);

        });

}



/**

 * Load CSV into the editor grid.

 * @param {boolean} isEditable - true = edit mode (CRUD), false = view mode (read-only)

 */

async function _loadCsvIntoEditor(tableId, tableName, isEditable = false, highlightCol) {

    const pe = document.getElementById('page-editor');
    if (pe) {
        pe.classList.remove('mode-view', 'mode-edit');
        pe.classList.add(isEditable ? 'mode-edit' : 'mode-view');
    }

    // Reset col-delete-bar

    const colBar = document.getElementById("col-delete-bar");

    const colBarBtns = document.getElementById("col-delete-bar-buttons");

    if (colBar) { colBar.classList.remove('visible'); if(colBarBtns) colBarBtns.innerHTML = ""; }



    const thead = document.getElementById("data-grid-head");

    const tbody = document.getElementById("data-grid-body");

    thead.innerHTML = "<tr><th colspan='20' style='color:var(--text-secondary, #64748b); padding:1.25rem; text-align:center; font-weight:500;'><span class='spinner-border spinner-border-sm text-primary me-2' role='status'></span>Memuat Data Tabel...</th></tr>";

    tbody.innerHTML = "";

    

    try {

        const res = await fetch(`${API_BASE}/tables/${tableId}/csv_preview`);

        if (!res.ok) throw new Error("Gagal mengambil preview CSV");



        const data = await res.json();

        await checkColumnAnomalies(tableId);



        if (data.headers && data.headers.length > 0) {

            if (isEditable) {

                // Edit mode: header menampilkan tiga baris input (Nama, Satuan, Tahun) secara terpisah & rapi

                thead.innerHTML = `<tr>

                    <th class="th-action-col" style="vertical-align: middle; text-align: center;">Aksi Baris</th>

                    ${data.headers.map((h, idx) => {

                        const unit = data.units && data.units[idx] ? data.units[idx] : "";

                        const year = data.years && data.years[idx] ? data.years[idx] : "";

                        var anomalyInfo = getAnomalyInfo(idx);

                        var isAnom = anomalyInfo !== undefined;

                        

                        return `

                        <th class="editable-header-wrapper" style="min-width: 170px; padding: 0.75rem 0.5rem; text-align: left; border-bottom: 2px solid var(--swal-cancel, #cbd5e1); background: var(--bg-page, #f8fafc);">

                            <div style="margin-bottom: 6px;">

                                <label style="font-size: 0.68rem; font-weight: 700; color: #64748b; display: block; margin-bottom: 2px;">NAMA KOLOM</label>

                                <input type="text" class="header-name-input" value="${h}" onchange="onHeaderNameChange(${idx}, this.value)" style="width: 100%; padding: 4px 6px; font-size: 0.8rem; font-weight: 600; border-radius: 4px; border: 1px solid var(--swal-cancel, #cbd5e1); outline:none; font-family: 'Inter', sans-serif;">

                            </div>

                            <div style="display: flex; gap: 4px; margin-bottom: 8px;">

                                <div style="flex: 1;">

                                    <label style="font-size: 0.65rem; font-weight: 700; color: #64748b; display: block; margin-bottom: 2px;">SATUAN</label>

                                    <input type="text" class="header-unit-input" value="${unit}" onchange="updateCsvUnitLocal(${idx}, this.value)" placeholder="e.g. Jiwa" style="width: 100%; padding: 3px 6px; font-size: 0.75rem; border-radius: 4px; border: 1px solid var(--swal-cancel, #cbd5e1); outline:none; font-family: 'Inter', sans-serif; background: white;">

                                </div>

                                <div style="width: 65px;">

                                    <label style="font-size: 0.65rem; font-weight: 700; color: #64748b; display: block; margin-bottom: 2px;">TAHUN</label>

                                    <input type="text" class="header-year-input" value="${year}" onchange="updateCsvYearLocal(${idx}, this.value)" placeholder="e.g. 2025" style="width: 100%; padding: 3px 6px; font-size: 0.75rem; border-radius: 4px; border: 1px solid var(--swal-cancel, #cbd5e1); outline:none; font-family: 'Inter', sans-serif; background: white;">

                                </div>

                            </div>

                            <div style="display: flex; gap: 4px; justify-content: center; padding-top: 6px; border-top: 1px dashed var(--border, #e2e8f0);">

                                <button onclick="insertCsvColBelowLocal(${idx})" class="btn-row-insert" style="padding: 3px 8px; font-size: 0.72rem; border-radius: 4px; border: 1px solid var(--swal-cancel, #cbd5e1); background: #f1f5f9; color: #475569; cursor: pointer; transition: all 0.15s;" onmouseenter="this.style.background=cssVar('--border') || '#e2e8f0'; this.style.color=cssVar('--text-primary') || '#1e293b'" onmouseleave="this.style.background=cssVar('--bg-hover') || '#f1f5f9'; this.style.color=cssVar('--text-tertiary') || '#475569'">Sisip</button>

                                <button onclick="deleteCsvColumnLocal(${idx})" class="btn-row-del" style="padding: 3px 8px; font-size: 0.72rem; border-radius: 4px; border: 1px solid #fca5a5; background: var(--danger-light, #fee2e2); color: var(--danger-dark, #b91c1c); cursor: pointer; transition: all 0.15s;" onmouseenter="this.style.background=cssVar('--danger-light-bg') || '#fecaca'; this.style.color=cssVar('--danger-hover') || '#991b1b'" onmouseleave="this.style.background=cssVar('--danger-light') || '#fee2e2'; this.style.color=cssVar('--danger-text') || '#b91c1c'">Hapus</button>

                            </div>

                            ${isAnom ? `

                            <div style="position: absolute; top: 2px; right: 2px; display: flex; gap: 4px; align-items: center; z-index: 10;">

                                <div style="padding: 2px 4px; background: #fef2f2; border: 1px solid #fecaca; border-radius: 4px;" title="Terdeteksi Anomali">

                                    <span style="color:var(--danger, #dc2626); font-size:0.65rem; font-weight:700;">⚠️</span>

                                </div>

                                <button onclick="dismissColumnAnomalyLocal(${tableId}, ${idx}, '${h.replace(/'/g, "\\'")}')" style="background:var(--success, #22c55e); border:1px solid var(--success-hover, #16a34a); color:white; padding:2px 5px; font-size:0.65rem; border-radius:4px; cursor:pointer; font-weight:600; line-height: 1;" title="Tandai Aman">Aman</button>

                            </div>` : ''}

                        </th>`;

                    }).join("")}

                </tr>`;

            } else {

                // View mode: header digabung menjadi "Nama Kolom (Satuan, Tahun)" jika ada metadatanya

                thead.innerHTML = `<tr>${data.headers.map((h, idx) => {

                    const unit = data.units && data.units[idx] != null ? String(data.units[idx]).trim() : "";
                    const year = data.years && data.years[idx] != null ? String(data.years[idx]).trim() : "";

                    var anomalyInfo = getAnomalyInfo(idx);

                    var isAnom = anomalyInfo !== undefined;

                    

                    let displayHeader = h;

                    // Tampilkan satuan dan tahun untuk semua kolom yang memilikinya (bukan "-" atau "satuan"/"tahun")

                    const skipUnit = !unit || unit === "-" || unit.toLowerCase() === "satuan";

                    const skipYear = !year || year === "-" || year.toLowerCase() === "tahun";

                    if (!skipUnit || !skipYear) {

                        let suffix = "";

                        if (!skipUnit) suffix += unit;

                        if (!skipYear) suffix += suffix ? `, ${year}` : year;

                        if (suffix) displayHeader += ` (${suffix})`;

                    }

                    

                    return `<th data-col-name="${escHtml(h.toLowerCase())}">${isAnom ? '⚠️ ' : ''}${displayHeader}</th>`;

                }).join("")}</tr>`;

            }

        } else {

            thead.innerHTML = `<tr><th>Data Kosong / Belum ada kolom</th></tr>`;

        }

        

        // Kata kunci untuk mendeteksi baris ringkasan/agregat (kolom pertama)

        const SUMMARY_KEYWORDS = [

            'jumlah', 'total', 'kabupaten', 'tasikmalaya', 'kota', 'provinsi',

            'jawa barat', 'indonesia', 'rata-rata', 'rata rata', 'average',

            'subtotal', 'grand total', 'keseluruhan', 'seluruh'

        ];



        function isSummaryRow(row) {

            if (!row || row.length === 0) return false;

            const firstCell = String(row[0] || '').trim().toLowerCase();

            return SUMMARY_KEYWORDS.some(kw => firstCell.includes(kw));

        }



        if (data.rows && data.rows.length > 0) {

            // Render semua baris langsung ke tabel utama (tidak ada pemisahan summary)

            data.rows.forEach((row, rowIndex) => {

                const tr = document.createElement("tr");

                tr.id = isEditable ? `csv-row-${rowIndex}` : `csv-view-row-${rowIndex}`;



                let html = '';

                if (isEditable) {

                    html = `<td><div class="row-action-cell">

                        <button onclick="insertCsvRowBelowLocal(${rowIndex})" class="btn-row-insert" title="Sisipkan baris baru di bawah baris ini">Sisip</button>

                        <button onclick="deleteCsvRowLocal(${rowIndex})" class="btn-row-del">Hapus</button>

                    </div></td>`;



                    row.forEach((cell, cellIdx) => {

                        let val = cell != null ? cell : "";

                        if (cellIdx === 0) val = normalizeEntityName(val);

                        html += `<td class="editable-cell" contenteditable="plaintext-only" data-type="${cellIdx === 0 ? 'text' : 'number'}" onkeydown="if(event.key === 'Enter') { event.preventDefault(); this.blur(); }">${val}</td>`;

                    });

                } else {

                    // Read-only cells

                    row.forEach((cell, cellIdx) => {

                        let val = cell != null ? cell : "";

                        if (cellIdx === 0) val = normalizeEntityName(val);

                        html += `<td class="readonly-cell">${val}</td>`;

                    });

                }



                tr.innerHTML = html;

                tbody.appendChild(tr);

            });

        } else {

            const colSpan = data.headers ? (isEditable ? data.headers.length + 1 : data.headers.length) : 1;

            tbody.innerHTML = `<tr><td colspan="${colSpan}" style="text-align:center;color:var(--text-secondary, #64748b);padding:2rem;">Tidak ada baris data.</td></tr>`;

        }

        // === Column highlight: apply when navigated from search results ===
        if (highlightCol && !isEditable) {
            setTimeout(() => {
                const target = highlightCol.toLowerCase().trim();
                if (!target) return;
                const ths = document.querySelectorAll('#data-grid-head th[data-col-name]');
                for (const th of ths) {
                    if (th.getAttribute('data-col-name').includes(target) || target.includes(th.getAttribute('data-col-name'))) {
                        th.classList.add('col-highlight');
                        th.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
                        const colIdx = Array.from(th.parentNode.children).indexOf(th);
                        document.querySelectorAll('#data-grid-body tr').forEach(tr => {
                            const td = tr.children[colIdx];
                            if (td) td.classList.add('col-cell-highlight');
                        });
                        break;
                    }
                }
            }, 150);
        }

    } catch (err) {

        thead.innerHTML = `<tr><th style="color:red">Error: ${err.message}</th></tr>`;

    }

}



/** Rename a CSV column header by clicking on it */

async function renameCsvColumn(tableId, colIndex, tableName) {

    const th = document.querySelector(`#data-grid-head tr th.editable-header:nth-child(${colIndex + 2})`);

    const currentName = th ? th.innerText.replace('✏️', '').trim() : `Kolom ${colIndex + 1}`;



    const { value: newName } = await Swal.fire({

        title: 'Rename Kolom',

        input: 'text',

        inputLabel: 'Nama Kolom Baru',

        inputValue: currentName,

        inputPlaceholder: 'Masukkan nama kolom baru',

        showCancelButton: true,

        cancelButtonText: 'Batal',

        confirmButtonText: 'Simpan',

        inputValidator: (val) => { if (!val || !val.trim()) return 'Nama kolom tidak boleh kosong!'; }

    });

    if (!newName || newName.trim() === currentName) return;



    try {

        const res = await fetch(`${API_BASE}/tables/${tableId}/csv/rename_column`, {

            method: 'PUT',

            headers: { 'Content-Type': 'application/json' },

            body: JSON.stringify({ col_index: colIndex, new_name: newName.trim() })

        });

        if (res.ok) {

            await _loadCsvIntoEditor(tableId, tableName, true);

        } else {

            const err = await res.json();

            showToast('error', 'Gagal', err.detail || 'Gagal rename kolom');

        }

    } catch(e) {

        showToast('error', 'Error', e.message);

    }

}



/** Rename tabel (judul & nomor) */

async function renameTable(tableId) {

    const currentTitle = document.getElementById('editor-title')?.textContent?.trim() || '';

    const currentNum = document.getElementById('editor-table-number')?.textContent?.trim() || '';



    const { value: formValues } = await Swal.fire({

        title: 'Edit Identitas Tabel',

        html: `

            <div style="text-align: left; margin-bottom: 12px;">

                <label for="swal-table-number" style="font-weight: 600; font-size: 0.9rem; color: #475569; display: block; margin-bottom: 4px;">Nomor Tabel</label>

                <input id="swal-table-number" class="swal2-input" placeholder="Contoh: Tabel 1.1.1" value="${currentNum}" style="margin: 0; width: 100%; box-sizing: border-box;">

            </div>

            <div style="text-align: left;">

                <label for="swal-table-title" style="font-weight: 600; font-size: 0.9rem; color: #475569; display: block; margin-bottom: 4px;">Judul Tabel</label>

                <input id="swal-table-title" class="swal2-input" placeholder="Masukkan judul tabel" value="${currentTitle}" style="margin: 0; width: 100%; box-sizing: border-box;">

            </div>

        `,

        focusConfirm: false,

        showCancelButton: true,

        cancelButtonText: 'Batal',

        confirmButtonText: 'Simpan',

        preConfirm: () => {

            const num = document.getElementById('swal-table-number').value.trim();

            const title = document.getElementById('swal-table-title').value.trim();

            if (!title) {

                Swal.showValidationMessage('Judul tabel tidak boleh kosong!');

                return false;

            }

            return { num, title };

        }

    });



    if (!formValues) return;



    const { num: newNum, title: newTitle } = formValues;

    const fullNewName = newNum ? `${newNum} - ${newTitle}` : newTitle;



    try {

        const res = await fetch(`${API_BASE}/tables/${tableId}/rename`, {

            method: 'PUT',

            headers: { 'Content-Type': 'application/json' },

            body: JSON.stringify({ new_name: fullNewName })

        });

        if (res.ok) {

            // Update UI

            const numEl = document.getElementById('editor-table-number');

            if (numEl) {

                numEl.textContent = newNum;

                numEl.style.display = newNum ? 'inline' : 'none';

            }

            const titleEl = document.getElementById('editor-title');

            if (titleEl) titleEl.textContent = newTitle;

            editorState.tableName = fullNewName;

            showToast('success', 'Berhasil!', 'Identitas tabel berhasil diperbarui.', 1500);

        } else {

            const err = await res.json();

            showToast('error', 'Gagal', err.detail || 'Gagal merubah identitas tabel');

        }

    } catch(e) {

        showToast('error', 'Error', e.message);

    }

}



async function updateCsvRow(tableId, rowIndex) {

    const tr = document.getElementById(`csv-row-${rowIndex}`);

    if (!tr) return;

    

    const cells = Array.from(tr.children).slice(1);

    const newData = cells.map(td => td.innerText);



    try {

        await fetch(`${API_BASE}/tables/${tableId}/csv/row/${rowIndex}`, {

            method: "PUT",

            headers: { "Content-Type": "application/json" },

            body: JSON.stringify({ data: newData })

        });

    } catch(err) {

        console.error("Failed to update CSV row", err);

    }

}



function deleteCsvRow(tableId, rowIndex) {

    Swal.fire({

        title: 'Hapus Baris CSV?',

        icon: 'warning',

        showCancelButton: true,

        confirmButtonColor: cssVar('--danger') || cssVar('--danger') || '#ef4444',

        cancelButtonColor: cssVar('--swal-cancel') || cssVar('--text-muted') || '#cbd5e1',

        confirmButtonText: 'Ya, Hapus',

        cancelButtonText: 'Batal',

        showLoaderOnConfirm: true,

        preConfirm: async () => {

            try {

                const res = await fetch(`${API_BASE}/tables/${tableId}/csv/row/${rowIndex}`, { method: "DELETE" });

                if (!res.ok) throw new Error("Gagal menghapus baris");

                

                document.getElementById(`csv-row-${rowIndex}`).remove();

                

                // Re-index the remaining rows

                const tbody = document.getElementById("data-grid-body");

                Array.from(tbody.children).forEach((tr, newIdx) => {

                    tr.id = `csv-row-${newIdx}`;

                    const delBtn = tr.querySelector(".btn-row-del");

                    const insBtn = tr.querySelector(".btn-row-insert");

                    if(delBtn) delBtn.setAttribute("onclick", `deleteCsvRow(${tableId}, ${newIdx})`);

                    if(insBtn) insBtn.setAttribute("onclick", `insertCsvRowBelow(${tableId}, ${newIdx})`);

                    const cells = Array.from(tr.children).slice(1);

                    cells.forEach(td => td.setAttribute("onblur", `updateCsvRow(${tableId}, ${newIdx})`));

                });

                

            } catch (error) {

                Swal.showValidationMessage(`Gagal menghapus: ${error}`);

            }

        },

        allowOutsideClick: () => !Swal.isLoading()

    });

}



async function addCsvRow(tableId, tableName) {

    try {

        const res = await fetch(`${API_BASE}/tables/${tableId}/csv/row`, { method: "POST" });

        if(res.ok) {

            await _loadCsvIntoEditor(tableId, tableName);

        } else {

            showToast("error", "Gagal", "Gagal menambah baris");

        }

    } catch(e) {

        showToast("error", "Error", e.message);

    }

}



async function insertCsvRowBelow(tableId, rowIndex) {

    try {

        // rowIndex is 0-based data row; API insert_row uses 0-based data row

        const res = await fetch(`${API_BASE}/tables/${tableId}/csv/insert_row/${rowIndex + 1}`, { method: "POST" });

        if (res.ok) {

            await _loadCsvIntoEditor(editorState.tableId, editorState.tableName);

        } else {

            showToast("error", "Gagal", "Gagal menyisipkan baris");

        }

    } catch(e) {

        showToast("error", "Error", e.message);

    }

}



async function addCsvColumn(tableId, tableName) {

    // Step 1: Ask column name

    const { value: colName } = await Swal.fire({

        title: 'Tambah Kolom Baru',

        input: 'text',

        inputLabel: 'Nama Kolom Baru',

        inputPlaceholder: 'Contoh: Status Kecamatan',

        showCancelButton: true,

        cancelButtonText: 'Batal',

        confirmButtonText: 'Lanjut →',

        inputValidator: (value) => {

            if (!value || !value.trim()) return 'Nama kolom tidak boleh kosong!'

        }

    });

    if (!colName) return;



    // Step 2: Ask insert position with current column list

    // Fetch current headers

    let currentHeaders = [];

    try {

        const hRes = await fetch(`${API_BASE}/tables/${tableId}/csv_preview`);

        if (hRes.ok) {

            const hData = await hRes.json();

            currentHeaders = hData.headers || [];

        }

    } catch(e) { /* ignore */ }



    // Build options HTML

    let optionsHtml = `

        <option value="start">Paling Awal (Kolom Pertama)</option>

        ${currentHeaders.map((h, i) => `<option value="after_${i}">Sesudah "${h}"</option>`).join('')}

        ${currentHeaders.map((h, i) => `<option value="before_${i}">Sebelum "${h}"</option>`).join('')}

        <option value="end" selected>Paling Akhir (Kolom Terakhir)</option>

    `;

    // Reorder: start, then after each col, then end

    optionsHtml = `

        <option value="start">Paling Awal</option>

        ${currentHeaders.map((h, i) => `<option value="after_${i}">Sesudah kolom: "${h}"</option>`).join('')}

        <option value="end" selected>Paling Akhir</option>

        ${currentHeaders.map((h, i) => `<option value="before_${i}">Sebelum kolom: "${h}"</option>`).join('')}

    `;



    const { value: posValue } = await Swal.fire({

        title: 'Pilih Posisi Kolom',

        html: `

            <p style="margin-bottom:12px; color:var(--text-secondary, #475569); font-size:0.95rem;">

                Kolom <strong>"${colName}"</strong> akan disisipkan di mana?

            </p>

            <select id="swal-col-position" style="

                width:100%; padding:10px 14px; border-radius:8px;

                border:1.5px solid #cbd5e1; font-size:0.95rem;

                background:#f8fafc; color:#1e293b; cursor:pointer;

                outline:none; appearance:none; -webkit-appearance:none;

            ">

                ${optionsHtml}

            </select>

        `,

        showCancelButton: true,

        cancelButtonText: 'Batal',

        confirmButtonText: 'Sisipkan',

        preConfirm: () => {

            return document.getElementById('swal-col-position').value;

        }

    });

    if (!posValue) return;



    // Resolve position payload

    let positionPayload;

    if (posValue === 'start') {

        positionPayload = 'start';

    } else if (posValue === 'end') {

        positionPayload = 'end';

    } else if (posValue.startsWith('after_')) {

        const idx = parseInt(posValue.replace('after_', ''));

        const targetCol = currentHeaders[idx];

        positionPayload = { after_column: targetCol };

    } else if (posValue.startsWith('before_')) {

        const idx = parseInt(posValue.replace('before_', ''));

        const targetCol = currentHeaders[idx];

        positionPayload = { before_column: targetCol };

    } else {

        positionPayload = 'end';

    }



    try {

        const res = await fetch(`${API_BASE}/tables/${tableId}/csv/column`, { 

            method: "POST",

            headers: { "Content-Type": "application/json" },

            body: JSON.stringify({ column_name: colName.trim(), position: positionPayload })

        });

        if (res.ok) {

            showToast('success', 'Berhasil!', `Kolom "${colName}" berhasil disisipkan.`, 1500);

            await _loadCsvIntoEditor(editorState.tableId, editorState.tableName);

        } else {

            const err = await res.json();

            showToast("error", "Gagal", err.detail || "Gagal menambah kolom");

        }

    } catch(e) {

        showToast("error", "Error", e.message);

    }

}



// --- CLIENT-SIDE ONLY CSV MODIFICATION FUNCTIONS (NO AUTO-SAVE) ---



function isDimensionColumn(header) {

    if (!header) return true;

    const headerLower = header.trim().toLowerCase();

    const dimensionKeywords = [

        "kecamatan", "kabupaten", "desa", "kelurahan", "nomor", "no", "no.", 

        "rincian", "uraian", "kategori", "bulan", "hari", "provinsi", "kota",

        "sex", "jenis kelamin", "dimensi", "nama"

    ];

    if (headerLower === "" || headerLower === "-") return true;

    return dimensionKeywords.some(keyword => headerLower.includes(keyword));

}



function onHeaderNameChange(idx, newName) {

    // No-op: perubahan nama kolom tidak mempengaruhi state satuan/tahun

    // Nilai satuan dan tahun dibaca langsung dari input saat simpan

}



function updateCsvUnitLocal(idx, val) {

    // No-op, values are read directly from inputs when saving

}



function updateCsvYearLocal(idx, val) {

    // No-op, values are read directly from inputs when saving

}



// Menyisipkan baris baru secara lokal ke DOM

function insertCsvRowBelowLocal(rowIndex) {

    const tbody = document.getElementById("data-grid-body");

    const numCols = document.getElementById("data-grid-head").querySelector("tr").children.length - 1;

    const tr = document.createElement("tr");

    

    let html = `<td><div class="row-action-cell">

        <button onclick="insertCsvRowBelowLocal(0)" class="btn-row-insert" title="Sisipkan baris baru di bawah baris ini">Sisip</button>

        <button onclick="deleteCsvRowLocal(0)" class="btn-row-del">Hapus</button>

    </div></td>`;



    for (let i = 0; i < numCols; i++) {

        html += `<td class="editable-cell" contenteditable="plaintext-only" data-type="${i === 0 ? 'text' : 'number'}" onkeydown="if(event.key === 'Enter') { event.preventDefault(); this.blur(); }"></td>`;

    }

    

    tr.innerHTML = html;

    

    // Sisipkan setelah baris target

    const targetTr = tbody.children[rowIndex];

    if (targetTr && targetTr.nextSibling) {

        tbody.insertBefore(tr, targetTr.nextSibling);

    } else {

        tbody.appendChild(tr);

    }

    

    reindexLocalRows();

}



// Menghapus baris secara lokal dari DOM

function deleteCsvRowLocal(rowIndex) {

    const tbody = document.getElementById("data-grid-body");

    if (tbody.children[rowIndex]) {

        tbody.children[rowIndex].remove();

        reindexLocalRows();

    }

}



// Menata ulang index baris lokal setelah ada penyisipan atau penghapusan

function reindexLocalRows() {

    const tbody = document.getElementById("data-grid-body");

    Array.from(tbody.children).forEach((tr, idx) => {

        tr.id = `csv-row-${idx}`;

        const insBtn = tr.querySelector(".btn-row-insert");

        const delBtn = tr.querySelector(".btn-row-del");

        if (insBtn) insBtn.setAttribute("onclick", `insertCsvRowBelowLocal(${idx})`);

        if (delBtn) delBtn.setAttribute("onclick", `deleteCsvRowLocal(${idx})`);

    });

}



// Mengganti nama kolom secara lokal

async function renameCsvColumnLocal(colIndex) {

    const th = document.querySelector(`#data-grid-head tr th:nth-child(${colIndex + 2})`);

    const titleContainer = th.querySelector(".editable-header-title");

    const currentName = titleContainer ? titleContainer.innerText.replace('(Edit)', '').trim() : `Kolom ${colIndex + 1}`;



    const { value: newName } = await Swal.fire({

        title: 'Rename Kolom',

        input: 'text',

        inputLabel: 'Nama Kolom Baru',

        inputValue: currentName,

        inputPlaceholder: 'Masukkan nama kolom baru',

        showCancelButton: true,

        cancelButtonText: 'Batal',

        confirmButtonText: 'Simpan',

        inputValidator: (val) => { if (!val || !val.trim()) return 'Nama kolom tidak boleh kosong!'; }

    });

    

    if (newName && newName.trim() !== currentName) {

        titleContainer.innerHTML = `${newName.trim()} <span style="font-size: 0.7rem; color: #6366f1; opacity: 0.8; font-weight: normal; margin-left: 2px;">(Edit)</span>`;

    }

}



// Menyisipkan kolom baru secara lokal ke DOM

async function insertCsvColBelowLocal(colIndex) {

    const { value: colName } = await Swal.fire({

        title: 'Tambah Kolom Baru',

        input: 'text',

        inputLabel: 'Nama Kolom Baru',

        inputPlaceholder: 'Masukkan nama kolom baru',

        showCancelButton: true,

        cancelButtonText: 'Batal',

        confirmButtonText: 'Sisipkan',

        inputValidator: (value) => {

            if (!value || !value.trim()) return 'Nama kolom tidak boleh kosong!'

        }

    });

    if (!colName) return;



    const theadTr = document.getElementById("data-grid-head").querySelector("tr");

    

    // Buat element th baru

    const newTh = document.createElement("th");

    newTh.className = "editable-header-wrapper";

    newTh.style.cssText = "min-width: 170px; padding: 0.75rem 0.5rem; text-align: left; border-bottom: 2px solid var(--swal-cancel, #cbd5e1); background: var(--bg-page, #f8fafc);";

    

    const isDim = false;

    const unitVal = "";

    const yearVal = "";



    newTh.innerHTML = `

        <div style="margin-bottom: 6px;">

            <label style="font-size: 0.68rem; font-weight: 700; color: #64748b; display: block; margin-bottom: 2px;">NAMA KOLOM</label>

            <input type="text" class="header-name-input" value="${colName.trim()}" onchange="onHeaderNameChange(0, this.value)" style="width: 100%; padding: 4px 6px; font-size: 0.8rem; font-weight: 600; border-radius: 4px; border: 1px solid var(--swal-cancel, #cbd5e1); outline:none; font-family: 'Inter', sans-serif;">

        </div>

        <div style="display: flex; gap: 4px; margin-bottom: 8px;">

            <div style="flex: 1;">

                <label style="font-size: 0.65rem; font-weight: 700; color: #64748b; display: block; margin-bottom: 2px;">SATUAN</label>

                <input type="text" class="header-unit-input" value="${unitVal}" onchange="updateCsvUnitLocal(0, this.value)" placeholder="e.g. Jiwa" style="width: 100%; padding: 3px 6px; font-size: 0.75rem; border-radius: 4px; border: 1px solid var(--swal-cancel, #cbd5e1); outline:none; font-family: 'Inter', sans-serif; background: white;">

            </div>

            <div style="width: 65px;">

                <label style="font-size: 0.65rem; font-weight: 700; color: #64748b; display: block; margin-bottom: 2px;">TAHUN</label>

                <input type="text" class="header-year-input" value="${yearVal}" onchange="updateCsvYearLocal(0, this.value)" placeholder="e.g. 2025" style="width: 100%; padding: 3px 6px; font-size: 0.75rem; border-radius: 4px; border: 1px solid var(--swal-cancel, #cbd5e1); outline:none; font-family: 'Inter', sans-serif; background: white;">

            </div>

        </div>

        <div style="display: flex; gap: 4px; justify-content: center; padding-top: 6px; border-top: 1px dashed var(--border, #e2e8f0);">

            <button class="btn-row-insert" style="padding: 3px 8px; font-size: 0.72rem; border-radius: 4px; border: 1px solid var(--swal-cancel, #cbd5e1); background: #f1f5f9; color: #475569; cursor: pointer; transition: all 0.15s;" onmouseenter="this.style.background=cssVar('--border') || '#e2e8f0'; this.style.color=cssVar('--text-primary') || '#1e293b'" onmouseleave="this.style.background=cssVar('--bg-hover') || '#f1f5f9'; this.style.color=cssVar('--text-tertiary') || '#475569'">Sisip</button>

            <button class="btn-row-del" style="padding: 3px 8px; font-size: 0.72rem; border-radius: 4px; border: 1px solid #fca5a5; background: var(--danger-light, #fee2e2); color: var(--danger-dark, #b91c1c); cursor: pointer; transition: all 0.15s;" onmouseenter="this.style.background=cssVar('--danger-light-bg') || '#fecaca'; this.style.color=cssVar('--danger-hover') || '#991b1b'" onmouseleave="this.style.background=cssVar('--danger-light') || '#fee2e2'; this.style.color=cssVar('--danger-text') || '#b91c1c'">Hapus</button>

        </div>

    `;



    // Sisipkan th di pos target + 2 (karena kolom pertama di index 1 adalah aksi baris)

    const targetTh = theadTr.children[colIndex + 1];

    if (targetTh && targetTh.nextSibling) {

        theadTr.insertBefore(newTh, targetTh.nextSibling);

    } else {

        theadTr.appendChild(newTh);

    }



    // Sisipkan sel kosong di setiap baris data

    const tbody = document.getElementById("data-grid-body");

    Array.from(tbody.children).forEach(tr => {

        const newTd = document.createElement("td");

        newTd.className = "editable-cell";

        newTd.contentEditable = "plaintext-only";
        newTd.setAttribute("data-type", "number");

        newTd.setAttribute("onkeydown", "if(event.key === 'Enter') { event.preventDefault(); this.blur(); }");

        

        const targetTd = tr.children[colIndex + 1];

        if (targetTd && targetTd.nextSibling) {

            tr.insertBefore(newTd, targetTd.nextSibling);

        } else {

            tr.appendChild(newTd);

        }

    });



    reindexLocalColumns();

}



// Menghapus kolom secara lokal dari DOM

function deleteCsvColumnLocal(colIndex) {

    const theadTr = document.getElementById("data-grid-head").querySelector("tr");

    if (theadTr.children[colIndex + 1]) {

        theadTr.children[colIndex + 1].remove();

    }



    const tbody = document.getElementById("data-grid-body");

    Array.from(tbody.children).forEach(tr => {

        if (tr.children[colIndex + 1]) {

            tr.children[colIndex + 1].remove();

        }

    });



    reindexLocalColumns();

}



// Menata ulang index th/kolom setelah ada penyisipan atau penghapusan kolom lokal

function reindexLocalColumns() {

    const theadTr = document.getElementById("data-grid-head").querySelector("tr");

    if (!theadTr) return;

    

    // headers start from index 1 (0 is action column)

    Array.from(theadTr.children).slice(1).forEach((th, idx) => {

        const nameInput = th.querySelector(".header-name-input");

        if (nameInput) {

            nameInput.setAttribute("onchange", `onHeaderNameChange(${idx}, this.value)`);

        }

        

        const unitInput = th.querySelector(".header-unit-input");

        if (unitInput) {

            unitInput.setAttribute("onchange", `updateCsvUnitLocal(${idx}, this.value)`);

        }

        

        const yearInput = th.querySelector(".header-year-input");

        if (yearInput) {

            yearInput.setAttribute("onchange", `updateCsvYearLocal(${idx}, this.value)`);

        }

        

        const insBtn = th.querySelector(".btn-row-insert");

        const delBtn = th.querySelector(".btn-row-del");

        if (insBtn) insBtn.setAttribute("onclick", `insertCsvColBelowLocal(${idx})`);

        if (delBtn) delBtn.setAttribute("onclick", `deleteCsvColumnLocal(${idx})`);

    });

}



// Menyimpan seluruh perubahan data dari DOM langsung ke API (Massal)

async function saveCsvChangesToServer(tableId) {

    if (editorState.mode !== 'csv-edit') {

        showToast("error", "Gagal", "Anda tidak sedang berada dalam mode edit.");

        return;

    }



    const theadTr = document.getElementById("data-grid-head")?.querySelector("tr");

    if (!theadTr) {

        showToast("error", "Gagal", "Elemen header tabel tidak ditemukan. Harap muat ulang.");

        return;

    }



    // 1. Ekstrak Headers

    const headers = Array.from(theadTr.children).slice(1).map(th => {

        const input = th.querySelector(".header-name-input");

        return input ? input.value.trim() : "";

    });



    const non_empty_headers = headers.filter(h => h !== "");

    if (headers.length === 0 || non_empty_headers.length === 0) {

        showToast("error", "Gagal", "Nama kolom (headers) tidak boleh kosong. Silakan muat ulang halaman atau periksa kembali input Anda.");

        return;

    }



    Swal.fire({

        title: 'Menyimpan Perubahan...',

        allowOutsideClick: false,

        didOpen: () => {

            Swal.showLoading();

        }

    });



    // 2. Ekstrak Units (Satuan)

    const units = Array.from(theadTr.children).slice(1).map(th => {

        const input = th.querySelector(".header-unit-input");

        let val = input ? input.value.trim() : "-";

        if (val.toLowerCase() === "persen" || val.toLowerCase() === "persentase" || val.toLowerCase() === "percent") {

            val = "%";

        }

        return val;

    });



    // 3. Ekstrak Years (Tahun)

    const years = Array.from(theadTr.children).slice(1).map(th => {

        const input = th.querySelector(".header-year-input");

        return input ? input.value.trim() : "-";

    });



    // 4. Ekstrak Baris Data

    const tbody = document.getElementById("data-grid-body");

    const rows = Array.from(tbody.children).map(tr => {

        return Array.from(tr.children).slice(1).map(td => td.innerText.trim());

    });



    try {

        const res = await fetch(`${API_BASE}/tables/${tableId}/csv/save`, {

            method: "PUT",

            headers: { "Content-Type": "application/json" },

            body: JSON.stringify({ headers, units, years, rows })

        });

        

        Swal.close();



        if (res.ok) {

            showToast("success", "Berhasil", "Perubahan tabel berhasil disimpan secara permanen.", 2000);

            // Beralih kembali ke mode preview

            previewCsv(tableId, editorState.tableName);
            notifyDataChange('table_data');

        } else {

            const err = await res.json();

            showToast("error", "Gagal", err.detail || "Gagal menyimpan data tabel");

        }

    } catch (e) {

        Swal.close();

        showToast("error", "Error", e.message);

    }

}



// Menukar baris dan kolom tabel secara lokal di editor

function transposeCsvLocal() {

    // 1. Ekstrak data saat ini dari DOM

    const theadTr = document.getElementById("data-grid-head").querySelector("tr");

    if (!theadTr) return;



    const currentHeaders = Array.from(theadTr.children).slice(1).map(th => {

        const input = th.querySelector(".header-name-input");

        return input ? input.value.trim() : "";

    });



    const currentUnits = Array.from(theadTr.children).slice(1).map(th => {

        const input = th.querySelector(".header-unit-input");

        return input ? input.value.trim() : "-";

    });



    const currentYears = Array.from(theadTr.children).slice(1).map(th => {

        const input = th.querySelector(".header-year-input");

        return input ? input.value.trim() : "-";

    });



    const tbody = document.getElementById("data-grid-body");

    const currentRows = Array.from(tbody.children).map(tr => {

        return Array.from(tr.children).slice(1).map(td => td.innerText.trim());

    });



    if (currentHeaders.length === 0 || currentRows.length === 0) {

        showToast("warning", "Peringatan", "Tidak ada data untuk ditranspose.");

        return;

    }



    // 2. Lakukan transpose data

    const newHeaders = [];

    const newUnits = [];

    const newYears = [];

    const newRows = [];



    // Header kolom pertama yang baru

    newHeaders.push(currentHeaders[0] || "Kecamatan / Kategori");

    newUnits.push(currentUnits[0] || "-");

    newYears.push(currentYears[0] || "-");



    // Baris pertama kolom pertama dari row-row lama akan menjadi header baru

    currentRows.forEach(row => {

        const cellVal = row[0] || "";

        // Ekstrak Metadata Satuan/Tahun dari nama baris jika ada (misal: "Produksi Listrik (KWh, 2025)")

        let parsedName = cellVal;

        let parsedUnit = "-";

        let parsedYear = "-";



        const matchParentheses = cellVal.match(/\(([^)]+)\)$/);

        if (matchParentheses) {

            const content = matchParentheses[1].trim();

            parsedName = cellVal.replace(/\s*\([^)]+\)$/, "").trim();

            

            const parts = content.split(",").map(p => p.trim());

            if (parts.length === 2) {

                parsedUnit = parts[0];

                parsedYear = parts[1];

            } else if (parts.length === 1) {

                if (/^\d{4}$/.test(parts[0])) {

                    parsedYear = parts[0];

                } else {

                    parsedUnit = parts[0];

                }

            }

        }



        newHeaders.push(parsedName);

        newUnits.push(parsedUnit);

        newYears.push(parsedYear);

    });



    // Buat data baris baru

    // Setiap baris baru mewakili satu kolom data lama (mulai dari indeks 1)

    for (let colIdx = 1; colIdx < currentHeaders.length; colIdx++) {

        const newRow = [];

        // Sel pertama adalah nama header lama

        let oldHeaderName = currentHeaders[colIdx];

        let oldUnit = currentUnits[colIdx];

        let oldYear = currentYears[colIdx];

        let suffix = "";

        if (oldUnit && oldUnit !== "-" && oldUnit.toLowerCase() !== "satuan") suffix += oldUnit;

        if (oldYear && oldYear !== "-" && oldYear.toLowerCase() !== "tahun") suffix += suffix ? `, ${oldYear}` : oldYear;

        

        let label = oldHeaderName;

        if (suffix) {

            label += ` (${suffix})`;

        }

        newRow.push(label);



        // Sel berikutnya adalah data dari baris-baris lama pada kolom tersebut

        currentRows.forEach(row => {

            newRow.push(row[colIdx] || "");

        });



        newRows.push(newRow);

    }



    // 3. Re-render Grid DOM dengan data baru yang sudah ditranspose (dalam mode edit)

    const thead = document.getElementById("data-grid-head");

    thead.innerHTML = `<tr>

        <th class="th-action-col" style="vertical-align: middle; text-align: center;">Aksi Baris</th>

        ${newHeaders.map((h, idx) => {

            const unit = newUnits[idx] || "";

            const year = newYears[idx] || "";

            return `

            <th class="editable-header-wrapper" style="min-width: 170px; padding: 0.75rem 0.5rem; text-align: left; border-bottom: 2px solid var(--swal-cancel, #cbd5e1); background: var(--bg-page, #f8fafc);">

                <div style="margin-bottom: 6px;">

                    <label style="font-size: 0.68rem; font-weight: 700; color: #64748b; display: block; margin-bottom: 2px;">NAMA KOLOM</label>

                    <input type="text" class="header-name-input" value="${h}" onchange="onHeaderNameChange(${idx}, this.value)" style="width: 100%; padding: 4px 6px; font-size: 0.8rem; font-weight: 600; border-radius: 4px; border: 1px solid var(--swal-cancel, #cbd5e1); outline:none; font-family: 'Inter', sans-serif;">

                </div>

                <div style="display: flex; gap: 4px; margin-bottom: 8px;">

                    <div style="flex: 1;">

                        <label style="font-size: 0.65rem; font-weight: 700; color: #64748b; display: block; margin-bottom: 2px;">SATUAN</label>

                        <input type="text" class="header-unit-input" value="${unit}" onchange="updateCsvUnitLocal(${idx}, this.value)" placeholder="e.g. Jiwa" style="width: 100%; padding: 3px 6px; font-size: 0.75rem; border-radius: 4px; border: 1px solid var(--swal-cancel, #cbd5e1); outline:none; font-family: 'Inter', sans-serif; background: white;">

                    </div>

                    <div style="width: 65px;">

                        <label style="font-size: 0.65rem; font-weight: 700; color: #64748b; display: block; margin-bottom: 2px;">TAHUN</label>

                        <input type="text" class="header-year-input" value="${year}" onchange="updateCsvYearLocal(${idx}, this.value)" placeholder="e.g. 2025" style="width: 100%; padding: 3px 6px; font-size: 0.75rem; border-radius: 4px; border: 1px solid var(--swal-cancel, #cbd5e1); outline:none; font-family: 'Inter', sans-serif; background: white;">

                    </div>

                </div>

                <div style="display: flex; gap: 4px; justify-content: center; padding-top: 6px; border-top: 1px dashed var(--border, #e2e8f0);">

                    <button onclick="insertCsvColBelowLocal(${idx})" class="btn-row-insert" style="padding: 3px 8px; font-size: 0.72rem; border-radius: 4px; border: 1px solid var(--swal-cancel, #cbd5e1); background: #f1f5f9; color: #475569; cursor: pointer; transition: all 0.15s;" onmouseenter="this.style.background=cssVar('--border') || '#e2e8f0'; this.style.color=cssVar('--text-primary') || '#1e293b'" onmouseleave="this.style.background=cssVar('--bg-hover') || '#f1f5f9'; this.style.color=cssVar('--text-tertiary') || '#475569'">Sisip</button>

                    <button onclick="deleteCsvColumnLocal(${idx})" class="btn-row-del" style="padding: 3px 8px; font-size: 0.72rem; border-radius: 4px; border: 1px solid #fca5a5; background: var(--danger-light, #fee2e2); color: var(--danger-dark, #b91c1c); cursor: pointer; transition: all 0.15s;" onmouseenter="this.style.background=cssVar('--danger-light-bg') || '#fecaca'; this.style.color=cssVar('--danger-hover') || '#991b1b'" onmouseleave="this.style.background=cssVar('--danger-light') || '#fee2e2'; this.style.color=cssVar('--danger-text') || '#b91c1c'">Hapus</button>

                </div>

            </th>`;

        }).join("")}

    </tr>`;



    tbody.innerHTML = "";

    newRows.forEach((row, rowIndex) => {

        const tr = document.createElement("tr");

        tr.id = `csv-row-${rowIndex}`;



        let html = `<td><div class="row-action-cell">

            <button onclick="insertCsvRowBelowLocal(${rowIndex})" class="btn-row-insert" title="Sisipkan baris baru di bawah baris ini">Sisip</button>

            <button onclick="deleteCsvRowLocal(${rowIndex})" class="btn-row-del">Hapus</button>

        </div></td>`;



        row.forEach((cell, cellIdx) => {

            html += `<td class="editable-cell" contenteditable="plaintext-only" data-type="${cellIdx === 0 ? 'text' : 'number'}" onkeydown="if(event.key === 'Enter') { event.preventDefault(); this.blur(); }">${cell != null ? cell : ""}</td>`;

        });



        tr.innerHTML = html;

        tbody.appendChild(tr);

    });



    showToast('success', 'Sukses', 'Tabel berhasil ditranspose secara lokal. Tekan "Simpan Perubahan" untuk menyimpan perubahan secara permanen.', 2000);

}



// Membatalkan pengeditan CSV (tanpa simpan, reload data asli)

function cancelCsvEditMode(tableId, tableName) {

    Swal.fire({

        title: 'Batalkan Pengeditan?',

        text: "Semua perubahan data yang belum disimpan akan hilang.",

        icon: 'warning',

        showCancelButton: true,

        confirmButtonColor: cssVar('--danger') || cssVar('--danger') || '#ef4444',

        cancelButtonColor: cssVar('--swal-cancel') || cssVar('--text-muted') || '#cbd5e1',

        confirmButtonText: 'Ya, Batalkan',

        cancelButtonText: 'Kembali Edit'

    }).then((result) => {

        if (result.isConfirmed) {

            previewCsv(tableId, tableName);

        }

    });

}



// ==========================================

// TIME SERIES LOGIC

// ==========================================



let currentTimeSeriesData = null;

let tsTooltipEnabled = true;

let tsGrowthBadgeEnabled = true;

window.tsGrowthBadgeEnabled = true;

let tsShowSources = false;

let lastTimeSeriesSearchParams = null;

let currentMatchedTables = []; // Simpan daftar tabel yang cocok untuk dipilih user

let currentSelectedTableIdx = 0;



// Helper parsing angka Indonesia ke float

function parseIndoNumberToFloat(valStr) {

    if (!valStr) return null;

    let s = String(valStr).trim().replace(/\s/g, '');

    if (!s || s === '-' || s === '...') return null;

    s = s.replace(/[^\d,\.-]/g, '');

    if (!s) return null;

    

    if (s.includes('.') && s.includes(',')) {

        if (s.indexOf('.') < s.indexOf(',')) {

            s = s.replace(/\./g, '').replace(',', '.');

        } else {

            s = s.replace(/,/g, '').replace('.', '.');

        }

    } else if (s.includes(',')) {

        s = s.replace(',', '.');

    } else if (s.includes('.')) {

        if (s.split('.').length - 1 > 1) {

            const parts = s.split('.');

            if (parts[parts.length - 1].length <= 2 && parts.slice(0, -1).every(p => p.length <= 3)) {

                s = parts.slice(0, -1).join('') + '.' + parts[parts.length - 1];

            } else {

                s = s.replace(/\./g, '');

            }

        } else {

            const parts = s.split('.');

            if (parts.length === 2 && parts[1].length === 3 && parts[0] !== '0') {

                s = s.replace(/\./g, '');

            }

        }

    }

    const f = parseFloat(s);

    return isNaN(f) ? null : f;

}



let tsActiveUnitVKMap = {};

function getActiveUnitForVK(vk) {
    return tsActiveUnitVKMap[vk] || null;
}

function getUnitConfigForVK(vk) {
    if (!currentTimeSeriesData || !vk) return null;
    const vkUnit = (currentTimeSeriesData.vkUnits && currentTimeSeriesData.vkUnits[vk]) || '';
    const fk = detectUnitFamily(vkUnit, vk, '');
    const family = fk ? UNIVERSAL_UNIT_FAMILIES[fk] : null;
    if (!family) return null;
    const activeKey = getActiveUnitForVK(vk);
    return (activeKey && family.units[activeKey]) ? family.units[activeKey] : null;
}



// ==========================================

// UNIVERSAL UNIT CONVERTER ENGINE (SIPEDAS)

// ==========================================



const UNIVERSAL_UNIT_FAMILIES = {

    // 1. Berat & Hasil Produksi (Base: ton)

    weight: {

        baseUnit: 'ton',

        displayName: 'Berat / Massa',

        units: {

            'ton': { label: 'Ton', btnLabel: 'Ton', factor: 1, isInteger: false, maxDecimals: 2 },

            'kuintal': { label: 'Kuintal', btnLabel: 'Kuintal (kw)', factor: 10, isInteger: false, maxDecimals: 2 },

            'kg': { label: 'Kg', btnLabel: 'Kilogram (kg)', factor: 1000, isInteger: true, maxDecimals: 0 },

            'gram': { label: 'Gram', btnLabel: 'Gram (g)', factor: 1000000, isInteger: true, maxDecimals: 0 }

        },

        triggers: ['ton', 'kg', 'kilogram', 'kuintal', 'kw', 'gram', 'daging', 'ternak', 'produksi', 'padi', 'palawija', 'ikan', 'sampah', 'kedelai', 'jagung', 'sayuran', 'buah', 'hasil perkebunan']

    },

    // 2. Kependudukan & Sosial (Base: jiwa / orang)

    population: {

        baseUnit: 'jiwa',

        displayName: 'Populasi / Jiwa',

        units: {

            'jiwa': { label: 'Jiwa', btnLabel: 'Jiwa / Orang', factor: 1, isInteger: true, maxDecimals: 0 },

            'juta_jiwa': { label: 'Juta Jiwa', btnLabel: 'Juta Jiwa', factor: 0.000001, isInteger: false, maxDecimals: 3 }

        },

        triggers: ['jiwa', 'orang', 'penduduk', 'miskin', 'murid', 'siswa', 'guru', 'dokter', 'pasien', 'pekerja', 'angkatan kerja', 'pengangguran', 'peserta', 'santri', 'balita', 'lansia']

    },

    // 3. Keuangan & Ekonomi (Base: rupiah)

    currency: {

        baseUnit: 'rupiah',

        displayName: 'Nilai Keuangan (Rupiah)',

        units: {

            'rupiah': { label: 'Rp', btnLabel: 'Rupiah (Rp)', factor: 1, isInteger: true, maxDecimals: 0 },

            'juta_rp': { label: 'Juta Rp', btnLabel: 'Juta Rupiah', factor: 0.000001, isInteger: false, maxDecimals: 2 },

            'miliar_rp': { label: 'Miliar Rp', btnLabel: 'Miliar Rupiah', factor: 0.000000001, isInteger: false, maxDecimals: 2 },

            'triliun_rp': { label: 'Triliun Rp', btnLabel: 'Triliun Rupiah', factor: 0.000000000001, isInteger: false, maxDecimals: 2 }

        },

        triggers: ['rupiah', 'rp', 'pendapatan', 'belanja', 'pdrb', 'anggaran', 'nilai produksi', 'upah', 'gaji', 'modal', 'omset', 'investasi', 'penerimaan']

    },

    // 4. Luas Wilayah & Lahan (Base: ha)

    area: {

        baseUnit: 'ha',

        displayName: 'Luas Lahan / Wilayah',

        units: {

            'ha': { label: 'Ha', btnLabel: 'Hektar (ha)', factor: 1, isInteger: false, maxDecimals: 2 },

            'km2': { label: 'km²', btnLabel: 'km²', factor: 0.01, isInteger: false, maxDecimals: 3 },

            'm2': { label: 'm²', btnLabel: 'm²', factor: 10000, isInteger: true, maxDecimals: 0 }

        },

        triggers: ['ha', 'hektar', 'm2', 'm²', 'km2', 'km²', 'luas', 'wilayah', 'lahan', 'panen', 'tanah', 'sawah', 'hutan']

    },

    // 5. Volume & Cairan (Base: liter)

    volume: {

        baseUnit: 'liter',

        displayName: 'Volume / Debit',

        units: {

            'liter': { label: 'Liter', btnLabel: 'Liter (l)', factor: 1, isInteger: true, maxDecimals: 0 },

            'm3': { label: 'm³', btnLabel: 'Meter Kubik (m³)', factor: 0.001, isInteger: false, maxDecimals: 2 },

            'juta_liter': { label: 'Juta Liter', btnLabel: 'Juta Liter', factor: 0.000001, isInteger: false, maxDecimals: 3 }

        },

        triggers: ['liter', 'm3', 'm³', 'debit', 'air bersih', 'air minum', 'bbm', 'solar', 'bensin', 'limbah cair', 'minyak']

    },

    // 6. Jarak & Panjang (Base: km)

    distance: {

        baseUnit: 'km',

        displayName: 'Panjang / Jarak',

        units: {

            'km': { label: 'Km', btnLabel: 'Kilometer (km)', factor: 1, isInteger: false, maxDecimals: 2 },

            'meter': { label: 'Meter', btnLabel: 'Meter (m)', factor: 1000, isInteger: true, maxDecimals: 0 }

        },

        triggers: ['km', 'meter', 'm', 'panjang jalan', 'jarak']

    },

    // 7. Cacah Unit / Ekor / Pohon (Base: unit)
    count: {
        baseUnit: 'unit',
        displayName: 'Jumlah Kuantitas / Unit',
        units: {
            'unit': { label: 'Unit', btnLabel: 'Unit', factor: 1, isInteger: true, maxDecimals: 0 },
            'ribu_unit': { label: 'Ribu Unit', btnLabel: 'Ribu Unit', factor: 0.001, isInteger: false, maxDecimals: 2 },
            'juta_unit': { label: 'Juta Unit', btnLabel: 'Juta Unit', factor: 0.000001, isInteger: false, maxDecimals: 3 }
        },
        triggers: ['ekor', 'pohon', 'unit', 'buah', 'batang', 'kendaraan', 'populasi ternak']
    }

};



function detectUnitFamily(unitStr, indicatorName, tableName) {

    const combined = `${unitStr || ''} ${indicatorName || ''}`.toLowerCase();

    

    // Satuan tetap (non-konversi)

    if (combined.includes('%') || combined.includes('persen') || combined.includes('ipm') || combined.includes('indeks') || combined.includes('rasio') || combined.includes('/km')) {

        return null;

    }

    

    for (const [familyKey, family] of Object.entries(UNIVERSAL_UNIT_FAMILIES)) {

        for (const trigger of family.triggers) {

            const regex = new RegExp(`\\b${trigger}\\b`, 'i');

            if (regex.test(combined)) {

                return familyKey;

            }

        }

    }

    return null;

}



function formatWithUnitScale(numVal, unitConfig) {

    if (numVal === null || numVal === undefined || isNaN(numVal)) return '-';

    if (!unitConfig) return numVal.toLocaleString('id-ID');

    

    const scaled = numVal * (unitConfig.factor != null ? unitConfig.factor : 1);

    if (unitConfig.isInteger && scaled === Math.round(scaled)) {

        return Math.round(scaled).toLocaleString('id-ID');

    }

    const dec = unitConfig.maxDecimals != null ? unitConfig.maxDecimals : 2;

    return scaled.toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: dec });

}



function renderUnitConverterBar(checkedVKs) {
    const container = document.getElementById('ts-unit-converter-container');
    const btnGroup = document.getElementById('ts-unit-btn-group');
    if (!container || !btnGroup) return;

    const chartUnitWrapper = document.getElementById('ts-chart-unit-wrapper');
    const chartBtnGroup = document.getElementById('ts-chart-unit-btn-group');
    const noConversionInfo = document.getElementById('ts-chart-unit-no-conversion');

    if (!currentTimeSeriesData || !checkedVKs || checkedVKs.length === 0) {
        container.style.setProperty('display', 'none', 'important');
