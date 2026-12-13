
    var q = headerText.toLowerCase().trim();

    var best = null, bestScore = 0;

    masterCols.forEach(function(c) {

        var s = c.standard.toLowerCase();

        var score = 0;

        if (s === q) score = 100;

        else if (s.indexOf(q) !== -1) score = 90;

        else if (q.indexOf(s) !== -1) score = 80;

        else {

            var sWords = s.split(' '), qWords = q.split(' ');

            var overlap = sWords.filter(function(w) { return qWords.indexOf(w) !== -1; }).length;

            if (overlap > 0) score = Math.round((overlap / Math.max(sWords.length, qWords.length)) * 70);

        }

        if (score > bestScore) { bestScore = score; best = c.standard; }

    });

    return bestScore >= 30 ? best : null;

}



async function loadHeaderAnomaliesPage() {

    var tbody = document.getElementById('headeranom-tbody');

    var empty = document.getElementById('headeranom-empty');

    var actionsDiv = document.getElementById('headeranom-actions');

    var selectAllCb = document.getElementById('select-all-anomali');

    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-4">Memuat anomali header...</td></tr>';

    if (empty) empty.style.display = 'none';

    if (actionsDiv) actionsDiv.style.display = 'none';

    if (selectAllCb) selectAllCb.checked = false;

    try {

        var [resAnom, resMaster] = await Promise.all([

            fetch(API_BASE + '/admin/all-column-anomalies'),

            fetch(API_BASE + '/master/columns')

        ]);

        if (!resAnom.ok) throw new Error('Gagal memuat anomali');

        var data = await resAnom.json();

        var anomalies = data.anomalies || [];

        var masterCols = resMaster.ok ? ((await resMaster.json()).columns || []) : [];

        if (anomalies.length === 0) {

            tbody.innerHTML = '';

            if (empty) empty.style.display = 'block';

            return;

        }

        

        if (actionsDiv) actionsDiv.style.display = 'flex';

        

        tbody.innerHTML = anomalies.map(function(a, index) {

            var tn = (a.table_name || '').replace(/'/g, "\\'");

            var h = (a.header || '').replace(/'/g, "\\'");

            var words = (a.unknown_words || []).join(', ');

            var saran = findBestMasterMatch(a.header || '', masterCols);

            var saranHtml = saran

                ? '<span style="background:#f0fdf4; padding:2px 6px; border-radius:4px; border:1px solid #86efac; font-size:0.75rem; color:#166534;">' + escHtml(saran) + '</span>'

                : '<span style="color:#94a3b8; font-size:0.75rem;">-</span>';

            var cleanTn = formatCleanTableName(a.table_name || '');

            return '<tr class="anomali-row" data-table-name="' + (a.table_name || '').toLowerCase() + '" data-header="' + h.toLowerCase() + '">' +
                '<td class="text-center"><input type="checkbox" class="anomali-checkbox" data-table-id="' + a.table_id + '" data-col-index="' + a.col_index + '" data-header="' + h + '"></td>' +
                '<td class="fw-medium text-dark text-truncate" style="max-width:250px;" title="' + escHtml(a.table_name || '') + '">' +
                    '<span style="cursor:pointer; color:#4f46e5; text-decoration:underline;" onclick="previewCsv(' + a.table_id + ', \'' + tn + '\')">' + escHtml(cleanTn) + '</span>' +
                '</td>' +
                '<td class="text-center text-muted" style="font-size:0.76rem;">' + (a.document_year || '') + '</td>' +
                '<td class="fw-semibold text-dark">' + escHtml(a.header || '') + '</td>' +
                '<td><span class="badge bg-warning bg-opacity-10 text-warning-emphasis border border-warning border-opacity-50" style="font-size:0.72rem;">' + escHtml(words) + '</span></td>' +
                '<td>' + saranHtml + '</td>' +
                '<td class="text-center text-nowrap">' +
                    '<button onclick="fixSaranColumn(' + a.table_id + ', ' + a.col_index + ', \'' + h + '\')" class="btn btn-sm" style="background:#dbeafe; border:1px solid #93c5fd; color:#1e40af; padding:2px 7px; font-size:0.72rem; border-radius:5px; margin-right:4px;">Fix</button>' +
                    '<button onclick="searchMasterColumn(' + a.table_id + ', ' + a.col_index + ', \'' + h + '\')" class="btn btn-sm" style="background:#fef3c7; border:1px solid #fcd34d; color:#92400e; padding:2px 7px; font-size:0.72rem; border-radius:5px; margin-right:4px;">Cari</button>' +
                    '<button onclick="dismissAnomalyFromPage(' + a.table_id + ', ' + a.col_index + ', \'' + h + '\')" class="btn btn-sm" style="background:#dcfce7; border:1px solid #86efac; color:#166534; padding:2px 7px; font-size:0.72rem; border-radius:5px;">Aman</button>' +
                '</td>' +
            '</tr>';

        }).join('');

    } catch (e) {

        tbody.innerHTML = '<tr><td colspan="7" class="text-center text-danger py-4">Gagal memuat: ' + escHtml(e.message) + '</td></tr>';

    }

}



function toggleSelectAllAnomali(master) {

    const checkboxes = document.querySelectorAll('.anomali-checkbox');

    checkboxes.forEach(cb => {

        const row = cb.closest('tr');

        if (row && row.style.display !== 'none') {

            cb.checked = master.checked;

        }

    });

}



function filterAnomaliPage(q) {

    const words = q.toLowerCase().trim().split(/\s+/).filter(w => w.length > 0);

    const rows = document.querySelectorAll('.anomali-row');

    rows.forEach(row => {

        const text = (row.dataset.tableName + ' ' + row.dataset.header).toLowerCase();

        const match = words.every(w => text.includes(w));

        row.style.display = match ? '' : 'none';

    });

}



// ===== PENCARIAN TABEL DENGAN CAKUPAN KONTEKSTUAL =====
let searchDebounceTimeout = null;

function updateSearchScopeIndicator() {
    const scopeEl = document.getElementById('search-scope-text');
    const input = document.getElementById('search-table-input');
    if (!scopeEl || !input) return;

    if (viewState && viewState.selectedDocId) {
        const doc = (window.__documentsList || []).find(d => d.id === viewState.selectedDocId);
        const pubName = doc ? (doc.year ? `Publikasi ${doc.year}` : doc.filename) : `Dokumen #${viewState.selectedDocId}`;
        
        if (viewState.selectedBabNum !== null && viewState.selectedBabNum !== undefined) {
            const babTitle = (typeof window.__getChapterTitle === 'function') ? window.__getChapterTitle(viewState.selectedBabNum) : '';
            const babText = babTitle ? `Bab ${viewState.selectedBabNum}: ${babTitle}` : `Bab ${viewState.selectedBabNum}`;
            scopeEl.className = 'badge bg-primary-subtle text-primary border border-primary-subtle px-2.5 py-1 fw-semibold';
            scopeEl.textContent = `Cakupan: ${pubName} › ${babText}`;
            input.placeholder = `Cari tabel pada Bab ${viewState.selectedBabNum} (${pubName})...`;
        } else {
            scopeEl.className = 'badge bg-primary-subtle text-primary border border-primary-subtle px-2.5 py-1 fw-semibold';
            scopeEl.textContent = `Cakupan: ${pubName}`;
            input.placeholder = `Cari tabel pada ${pubName}...`;
        }
    } else {
        scopeEl.className = 'badge bg-light text-secondary border px-2 py-1 fw-normal';
        scopeEl.textContent = 'Cakupan: Semua Publikasi';
        input.placeholder = 'Cari nomor tabel (mis. 1.1.2) atau kata kunci judul...';
    }
}

function onSearchInput() {
    const input = document.getElementById('search-table-input');
    const clearBtn = document.getElementById('search-clear-btn');
    if (clearBtn) {
        clearBtn.style.display = (input && input.value.trim().length > 0) ? 'inline-block' : 'none';
    }

    clearTimeout(searchDebounceTimeout);
    searchDebounceTimeout = setTimeout(() => {
        onUnifiedSearch();
    }, 250);
}

function clearTableSearch() {
    const input = document.getElementById('search-table-input');
    const clearBtn = document.getElementById('search-clear-btn');
    const container = document.getElementById('search-table-results');
    const results = document.getElementById('unified-search-results');
    const docList = document.getElementById('document-list-container');
    if (input) {
        input.value = '';
        input.focus();
    }
    if (clearBtn) clearBtn.style.display = 'none';
    if (container) {
        container.innerHTML = '';
        container.style.display = 'none';
    }
    if (results) results.innerHTML = '';
    // Restore publication cards, hide search results
    if (docList) docList.style.display = '';
    if (results) results.style.display = 'none';
}

function onSearchTypeChange() {
    const type = document.getElementById('search-type-select')?.value || 'tabel';
    const input = document.getElementById('search-table-input');
    if (!input) return;
    const placeholders = {
        tabel: 'Cari nomor tabel (mis. 1.1.2) atau kata kunci judul...',
        kolom: 'Ketik nama kolom (mis. jumlah penduduk, luas daerah)...',
        baris: 'Ketik nilai/entitas (mis. nama kecamatan, angka)...'
    };
    input.placeholder = placeholders[type] || placeholders.tabel;
    input.focus();
    clearTableSearch();
}

async function onUnifiedSearch() {
    const type = document.getElementById('search-type-select')?.value || 'tabel';
    const resultsDiv = document.getElementById('unified-search-results');
    const docList = document.getElementById('document-list-container');

    // For kolom/baris, check if query is long enough
    if ((type === 'kolom' || type === 'baris')) {
        const q = document.getElementById('search-table-input')?.value?.trim();
        if (!q || q.length < 2) return;
    }

    // Show results area, hide publication cards
    if (resultsDiv) resultsDiv.style.display = '';
    if (docList) docList.style.display = 'none';

    if (type === 'tabel') {
        searchTables();
    } else if (type === 'kolom') {
        searchGlobalColumnsDirect();
    } else if (type === 'baris') {
        searchGlobalRowsDirect();
    }
}

async function searchGlobalColumnsDirect() {
    const q = document.getElementById('search-table-input')?.value?.trim();
    const resultsDiv = document.getElementById('unified-search-results');
    if (!resultsDiv) return;

    if (!q || q.length < 2) {
        resultsDiv.innerHTML = `<div class="text-center py-4" style="color:var(--text-secondary);">
            <i class="bi bi-search" style="font-size:2rem; opacity:0.35;"></i>
            <div class="fw-semibold mt-2" style="font-size:0.9rem;">Ketik minimal 2 karakter untuk mencari kolom</div>
            <div class="mt-2 px-3 py-2 rounded-3 d-inline-block" style="background:var(--bg-subtle,#f1f5f9); font-size:0.8rem;">
                <span class="me-1" style="opacity:0.5;">Contoh:</span>
                <code class="me-1">luas daerah</code>
                <code class="me-1">jumlah penduduk</code>
                <code>IPM</code>
            </div>
        </div>`;
        return;
    }

    resultsDiv.innerHTML = '<div class="text-center text-muted small py-3"><div class="spinner-border spinner-border-sm me-2" role="status"></div>Mencari kolom...</div>';

    try {
        const res = await fetch(`${API_BASE}/master/columns/search?q=${encodeURIComponent(q)}`);
        if (!res.ok) throw new Error('Gagal mencari kolom');
        const data = await res.json();
        const results = data.results || [];

        if (results.length === 0) {
            resultsDiv.innerHTML = `<div class="text-center text-muted py-3">Tidak ada kolom yang cocok dengan "${escHtml(q)}".</div>`;
            return;
        }

        let html = `<div class="small text-muted mb-3 fw-semibold">${data.total || results.length} header kolom ditemukan</div>`;
        results.forEach((g, idx) => {
            const unitHtml = g.unit ? ` <span class="badge bg-info bg-opacity-25 text-info">${escHtml(g.unit)}</span>` : '';
            const colName = g.header || g.column_name || 'Kolom';
            const collapseId = `col-group-${idx}`;
            let rowsHtml = '';
            g.matches.forEach(m => {
                const yearLabel = m.table_year ? ` · data ${m.table_year}` : '';
                const docLabel = m.doc_year ? `<span class="badge bg-light text-secondary">Publikasi ${m.doc_year}</span> ` : '';
                const tNum = m.table_number || '';
                rowsHtml += `<div class="d-flex justify-content-between align-items-center px-3 py-2 border-bottom" style="text-align:left;">
                    <div class="small" style="flex:1; min-width:0; padding-right:8px;">
                        <div class="d-flex align-items-center flex-wrap" style="white-space:normal; word-break:break-word;">${renderCleanTableTitleHtml(m.table_name)}</div>
                        <div class="text-muted mt-0.5" style="font-size:0.72rem;">${docLabel}${tNum ? 'Tabel ' + tNum : ''}${yearLabel}</div>
                    </div>
                    <button class="btn btn-outline-primary btn-sm flex-shrink-0 ms-2" style="font-size:0.72rem; padding:2px 8px;" onclick="event.stopPropagation(); previewCsv(${m.table_id}, '${(m.table_name||'').replace(/'/g,"\\'")}', '${colName.replace(/'/g,"\\'")}')">Buka</button>
                </div>`;
            });
            html += `<div class="bg-white rounded-3 border mb-2 overflow-hidden">
                <div class="px-4 py-3 fw-semibold d-flex align-items-center gap-2 cursor-pointer user-select-none" onclick="const p=document.getElementById('${collapseId}');const ic=document.getElementById('icon-${collapseId}');if(p){const open=p.style.display!=='none';p.style.display=open?'none':'';if(ic)ic.textContent=open?'▶':'▼';}" style="background:var(--bg-subtle,#f1f5f9); font-size:0.85rem;">
                    <span id="icon-${collapseId}" style="font-size:0.75rem; min-width:16px; color:var(--text-secondary,#64748b);">▶</span>
                    <span class="flex-grow-1" style="color:var(--text-primary,#1e293b); word-break:break-word;">${escHtml(colName)}</span>${unitHtml}
                    <span class="badge flex-shrink-0 fw-normal ms-auto" style="font-size:0.7rem; background:rgba(37,99,235,0.1); color:#2563eb;">${g.matches.length} tabel</span>
                </div>
                <div id="${collapseId}" style="display:none;">
                    ${rowsHtml}
                </div>
            </div>`;
        });
        resultsDiv.innerHTML = html;
    } catch (e) {
        resultsDiv.innerHTML = `<div class="text-center text-danger py-3 small">Gagal mencari kolom. Coba lagi.</div>`;
    }
}

async function searchGlobalRowsDirect() {
    const q = document.getElementById('search-table-input')?.value?.trim();
    const resultsDiv = document.getElementById('unified-search-results');
    if (!resultsDiv) return;

    if (!q || q.length < 2) {
        resultsDiv.innerHTML = `<div class="text-center py-4" style="color:var(--text-secondary);">
            <i class="bi bi-search" style="font-size:2rem; opacity:0.35;"></i>
            <div class="fw-semibold mt-2" style="font-size:0.9rem;">Ketik minimal 2 karakter untuk mencari baris</div>
            <div class="mt-2 px-3 py-2 rounded-3 d-inline-block" style="background:var(--bg-subtle,#f1f5f9); font-size:0.8rem;">
                <span class="me-1" style="opacity:0.5;">Contoh:</span>
                <code class="me-1">Tasikmalaya</code>
                <code class="me-1">Bantarkalong</code>
                <code>59.83</code>
            </div>
        </div>`;
        return;
    }

    resultsDiv.innerHTML = '<div class="text-center text-muted small py-3"><div class="spinner-border spinner-border-sm me-2" role="status"></div>Mencari baris...</div>';

    try {
        const res = await fetch(`${API_BASE}/search/rows?q=${encodeURIComponent(q)}`);
        if (!res.ok) throw new Error('Gagal mencari baris');
        const data = await res.json();
        const results = data.results || [];

        if (results.length === 0) {
            resultsDiv.innerHTML = `<div class="text-center text-muted py-3">Tidak ada baris yang cocok dengan "${escHtml(q)}".</div>`;
            return;
        }

        let html = `<div class="small text-muted mb-3 fw-semibold">${data.total || results.length} baris ditemukan</div>`;
        results.forEach((g, idx) => {
            const docLabel = g.doc_year ? `<span class="badge bg-light text-secondary">Publikasi ${g.doc_year}</span> ` : '';
            const collapseId = `row-group-${idx}`;
            let rowsHtml = '';
            g.matches.forEach(m => {
                const valLabel = m.value ? ` → <b>${escHtml(String(m.value))}</b>` : '';
                const colInfo = m.col_name || (m.columns && m.columns.length > 0 ? m.columns.join(', ') : '');
                rowsHtml += `<div class="d-flex justify-content-between align-items-center px-3 py-2 border-bottom" style="text-align:left;">
                    <div class="small" style="flex:1; min-width:0;">
                        <div style="white-space:normal; word-break:break-word;"><b>${escHtml(m.entity || '')}</b>${valLabel}</div>
                        <div class="text-muted mt-0.5" style="font-size:0.72rem;">${docLabel}${colInfo ? ' · ' + escHtml(colInfo) : ''}</div>
                    </div>
                    <button class="btn btn-outline-primary btn-sm flex-shrink-0 ms-2" style="font-size:0.72rem; padding:2px 8px;" onclick="event.stopPropagation(); previewCsv(${g.table_id}, '${(g.table_name||'').replace(/'/g,"\\'")}', '${(m.entity||'').replace(/'/g,"\\'")}')">Buka</button>
                </div>`;
            });
            const matchCount = g.match_count || g.matches.length;
            html += `<div class="bg-white rounded-3 border mb-2 overflow-hidden">
                <div class="px-4 py-3 fw-semibold d-flex align-items-center gap-2 cursor-pointer user-select-none" onclick="const p=document.getElementById('${collapseId}');const ic=document.getElementById('icon-${collapseId}');if(p){const open=p.style.display!=='none';p.style.display=open?'none':'';if(ic)ic.textContent=open?'▶':'▼';}" style="background:#f0fdf4; font-size:0.85rem;">
                    <span id="icon-${collapseId}" style="font-size:0.75rem; min-width:16px; color:#16a34a;">▶</span>
                    <span class="flex-grow-1" style="color:var(--text-primary,#1e293b); word-break:break-word;">${escHtml(g.table_name || 'Tabel')}</span>
                    <span class="badge flex-shrink-0 fw-normal ms-auto" style="font-size:0.7rem; background:rgba(22,163,74,0.12); color:#16a34a;">${matchCount} kecocokan</span>
                </div>
                <div id="${collapseId}" style="display:none;">
                    ${rowsHtml}
                </div>
            </div>`;
        });
        resultsDiv.innerHTML = html;
    } catch (e) {
        resultsDiv.innerHTML = `<div class="text-center text-danger py-3 small">Gagal mencari baris. Coba lagi.</div>`;
    }
}

async function searchTables() {
    const q = document.getElementById('search-table-input')?.value?.trim();
    const container = document.getElementById('search-table-results');
    const docList = document.getElementById('document-list-container');
    if (!container) return;

    if (!q) {
        container.innerHTML = '';
        container.style.display = 'none';
        if (docList) docList.style.display = '';
        return;
    }

    // Hide publication cards while searching
    if (docList) docList.style.display = 'none';
    container.style.display = 'block';
    container.innerHTML = '<div class="p-3 text-center small text-muted"><div class="spinner-border spinner-border-sm text-primary me-2" role="status"></div>Mencari tabel...</div>';

    try {
        let url = `${API_BASE}/tables/search?q=${encodeURIComponent(q)}&limit=25`;
        if (viewState && viewState.selectedDocId) {
            url += `&document_id=${encodeURIComponent(viewState.selectedDocId)}`;
        }
        if (viewState && viewState.selectedBabNum !== null && viewState.selectedBabNum !== undefined) {
            url += `&bab=${encodeURIComponent(viewState.selectedBabNum)}`;
        }

        const res = await fetch(url);
        if (!res.ok) throw new Error('Gagal mencari');
        const data = await res.json();
        const results = data.tables || [];

        if (results.length === 0) {
            container.innerHTML = `<div class="p-3 text-center text-muted small bg-light rounded-2 border">
                <i class="bi bi-info-circle me-1"></i> Tidak ada tabel ditemukan untuk kata kunci "<strong>${escHtml(q)}</strong>" pada cakupan aktif.
            </div>`;
            return;
        }

        let html = `<div class="d-flex align-items-center justify-content-between px-1 mb-2">
            <span class="fw-bold small text-dark">Ditemukan ${data.total} tabel:</span>
            <button class="btn btn-link btn-xs text-muted text-decoration-none p-0" onclick="clearTableSearch()">Tutup Hasil</button>
        </div>`;

        results.forEach(t => {
            const docInfo = t.document_name ? `${t.document_year ? t.document_year : ''} - ${t.document_name}` : '';
            html += `<div class="search-result-item-enhanced d-flex justify-content-between align-items-center gap-3">
                <div class="small flex-grow-1 min-w-0">
                    <div class="d-flex align-items-center flex-wrap mb-1">${renderCleanTableTitleHtml(t.table_name)}</div>
                    <div class="text-muted d-flex align-items-center gap-2 flex-wrap" style="font-size:0.75rem;">
                        <span>${escHtml(docInfo)}</span>
                        ${t.bab_num ? `<span class="badge bg-light text-secondary border px-1.5 py-0.5">Bab ${t.bab_num}</span>` : ''}
                    </div>
                </div>
                <div class="d-flex gap-1.5 flex-shrink-0 flex-wrap">
                    <button onclick="openTableSnippet(${t.id}); clearTableSearch(); return false;" class="btn btn-sm btn-outline-info px-2 py-1" style="font-size:0.72rem;">Snippet</button>
                    <button onclick="openTimeSeriesForTable(${t.id}, '${(t.table_name || '').replace(/'/g, "\\'")}'); clearTableSearch(); return false;" class="btn btn-sm btn-outline-warning px-2 py-1" style="font-size:0.72rem;color:#b45309;border-color:#fcd34d;">Tren</button>
                    <button onclick="openTable(${t.id}); clearTableSearch(); return false;" class="btn btn-sm btn-outline-primary px-2.5 py-1" style="font-size:0.72rem;">Lihat</button>
                    <button onclick="openTableForEdit(${t.id}); clearTableSearch(); return false;" class="btn btn-sm btn-primary px-2.5 py-1 shadow-xs" style="font-size:0.72rem;">Edit</button>
                </div>
            </div>`;
        });

        container.innerHTML = html;
    } catch (e) {
        container.innerHTML = `<div class="p-2 text-danger small bg-danger-subtle rounded border border-danger-subtle"><i class="bi bi-exclamation-triangle me-1"></i> Error: ${e.message}</div>`;
    }
}



async function navigateBab(direction) {

    const babs = Object.keys(window.__babGroups || {}).map(Number).sort((a,b) => a-b);

    if (babs.length === 0) return;

    const current = viewState.selectedBabNum;

    let idx = current !== null ? babs.indexOf(current) : -1;

    if (direction === 'prev') {

        idx = idx > 0 ? idx - 1 : babs.length - 1;

    } else {

        idx = idx < babs.length - 1 ? idx + 1 : 0;

    }

    viewState.selectedBabNum = babs[idx];

    await populateDocumentList();

}



// ===== MASTER KOLOM =====

let masterColumnsData = null;



async function loadMasterColumnsPage() {

    await renderMasterColumns();

}



async function renderMasterColumns() {

    try {

        const res = await fetch(`${API_BASE}/master/columns`);

        if (!res.ok) throw new Error('Gagal memuat master columns');

        masterColumnsData = await res.json();

    } catch (e) {

        document.getElementById('master-columns-body').innerHTML = `<tr><td colspan="4" class="text-danger text-center">Error: ${e.message}</td></tr>`;

        return;

    }

    

    const d = masterColumnsData;

    const tbody = document.getElementById('master-columns-body');

    const empty = document.getElementById('master-columns-empty');

    const count = document.getElementById('master-columns-count');

    

    if (!d.columns || d.columns.length === 0) {

        tbody.innerHTML = '';

        if (empty) empty.style.display = 'block';

        if (count) count.textContent = '0 entri';

        return;

    }

    if (empty) empty.style.display = 'none';

    if (count) count.textContent = `${d.columns.length} entri dari dokumen ${d.version || ''}`;

    

    const filter = (document.getElementById('master-column-search')?.value || '').toLowerCase();

    const showEmptyOnly = document.getElementById('filter-empty-columns')?.value === 'empty';

    

    let filtered = filter ? d.columns.filter(c => c.standard.toLowerCase().includes(filter)) : d.columns;

    if (showEmptyOnly) {

        filtered = filtered.filter(c => c.count === 0);

    }

    

    // Update empty count

    const emptyCount = d.columns.filter(c => c.count === 0).length;

    const emptyCountEl = document.getElementById('master-columns-empty-count');

    if (emptyCountEl) {

        if (emptyCount > 0) {

            emptyCountEl.textContent = `(${emptyCount} kolom kosong)`;

            emptyCountEl.style.display = 'inline';

        } else {

            emptyCountEl.style.display = 'none';

        }

    }

    

    if (filtered.length === 0) {

        tbody.innerHTML = `<tr><td colspan="5" class="text-muted text-center">Tidak ada hasil untuk "${filter || 'kolom kosong'}"</td></tr>`;

        return;

    }

    

    let html = '';

    filtered.forEach(col => {

        const countHtml = col.count > 0 

            ? `<span style="cursor:pointer; color:#4f46e5; text-decoration:underline; font-weight:600;" onclick="showTablesUsingColumn('${col.standard.replace(/'/g, "\\'")}')">${col.count}</span>` 

            : `<span style="color:#ef4444; font-weight:600;">0</span>`;

        const unitDisplay = col.unit ? `<span style="color:#059669; font-weight:500;">${col.unit}</span>` : '<span style="color:#cbd5e1;">-</span>';

        const rowStyle = col.count === 0 ? 'style="background:#fef2f2;"' : '';

        html += `<tr ${rowStyle}>
            <td class="text-center text-muted" style="font-size:0.76rem;">${col.id}</td>
            <td class="fw-semibold text-dark" id="mc-name-${col.id}">${col.standard}</td>
            <td class="text-center" style="font-size:0.76rem;" id="mc-unit-${col.id}">${unitDisplay}</td>
            <td class="text-center" style="font-size:0.76rem;">${countHtml}</td>
            <td class="text-center">
                <button onclick="editMasterColumn(${col.id})" class="btn btn-sm btn-outline-secondary py-0.5 px-2" style="font-size:0.72rem; border-radius:5px;">Edit</button>
                <button onclick="deleteMasterColumn(${col.id})" class="btn btn-sm btn-outline-danger py-0.5 px-2" style="font-size:0.72rem; border-radius:5px;">Hapus</button>
            </td>
        </tr>`;

    });

    tbody.innerHTML = html;

}



function switchDataTabelTab(tab) {
    // Legacy function — tabs merged into unified search. No-op.
}



function toggleTabelSubmenu() {

    const sub = document.getElementById('tabel-submenu');

    const icon = document.getElementById('tabel-submenu-icon');

    if (!sub) return;

    const open = sub.style.display !== 'none';

    sub.style.display = open ? 'none' : 'block';

    if (icon) icon.classList.toggle('open', !open);

}



function navigateDataTabelTab(tab, element) {

    if (!checkRoleAccess('tabel')) return;

    document.querySelectorAll('.page-section').forEach(el => el.classList.remove('active'));

    document.querySelectorAll('.sidebar .nav-link').forEach(el => el.classList.remove('active'));

    const page = document.getElementById('page-tabel');

    if (page) page.classList.add('active');

    const parent = document.getElementById('nav-tabel');

    if (parent) parent.classList.add('active');

    const mc = document.querySelector('.main-content');

    if (mc) mc.scrollTop = 0;

    // Set dropdown to the requested tab type
    const sel = document.getElementById('search-type-select');
    const input = document.getElementById('search-table-input');
    const resultsDiv = document.getElementById('unified-search-results');
    const docList = document.getElementById('document-list-container');

    // Reset to default state: show publication cards, hide search results
    if (resultsDiv) { resultsDiv.innerHTML = ''; resultsDiv.style.display = 'none'; }
    if (docList) docList.style.display = '';
    if (input) input.value = '';
    const clearBtn = document.getElementById('search-clear-btn');
    if (clearBtn) clearBtn.style.display = 'none';

    if (sel && (tab === 'kolom' || tab === 'baris' || tab === 'publikasi')) {
        const type = (tab === 'publikasi') ? 'tabel' : tab;
        sel.value = type;
        onSearchTypeChange();
        if (input && type !== 'tabel') input.focus();
    }

    if (typeof populateDocumentList === 'function') populateDocumentList();

}



function switchAdminTab(tab) {

    const tabs = { backup: 'tab-admin-backup', db: 'tab-admin-db', master: 'tab-admin-master', header: 'tab-admin-header', data: 'tab-admin-data' };

    Object.keys(tabs).forEach(key => {

        const el = document.getElementById(tabs[key]);

        if (el) el.style.display = key === tab ? '' : 'none';

    });

    if (tab === 'backup') {

        if (typeof loadAdminBackups === 'function') loadAdminBackups();

        const cEl = document.getElementById('admin-backup-collapse');

        if (cEl) cEl.classList.add('show');

        const bIcon = document.getElementById('admin-backup-icon');

        if (bIcon) bIcon.textContent = '▼';

    }

    if (tab === 'db' && typeof loadAdminTables === 'function') loadAdminTables();

    if (tab === 'master' && typeof renderMasterColumns === 'function') renderMasterColumns();

    if (tab === 'header' && typeof loadHeaderAnomaliesPage === 'function') loadHeaderAnomaliesPage();

    if (tab === 'data') {

        switchDataAnomaliSubTab('ts');

    }

}



function navigateSistemTab(tab, element) {
    const mobileSidebar = document.querySelector('.sidebar.mobile-open');
    if (mobileSidebar && typeof toggleMobileSidebar === 'function') toggleMobileSidebar();

    if (!checkRoleAccess('admin')) return;

    document.querySelectorAll('.page-section').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.nav-link').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.popover-item').forEach(el => el.classList.remove('active'));

    const page = document.getElementById('page-sistem');
    if (page) page.classList.add('active');

    const parent = document.getElementById('nav-sistem');
    if (parent) parent.classList.add('active');

    // 1. Aktifkan item subnav di dalam sidebar
    const subnavEl = document.getElementById(`nav-sistem-${tab}`);
    if (subnavEl) subnavEl.classList.add('active');

    // 2. Aktifkan item di popover flyout
    const popoverEl = document.getElementById(`popover-sistem-${tab}`) || 
                      document.querySelector(`#flyout-sistem-submenu [data-tab="${tab}"]`) || 
                      (element && element.classList.contains('popover-item') ? element : null);
    if (popoverEl) popoverEl.classList.add('active');

    // 3. Pastikan submenu accordion terbuka & icon berputar (agar langsung terlihat saat sidebar dibuka)
    const sub = document.getElementById('sistem-submenu');
    const icon = document.getElementById('sistem-submenu-icon');
    if (sub) sub.style.display = 'block';
    if (icon) icon.classList.add('open');

    // Tutup floating popover jika sedang melayang
    document.querySelectorAll('.sidebar-floating-popover').forEach(p => {
        p.classList.remove('popover-visible');
        p.style.display = '';
        p.style.position = '';
        p.style.top = '';
        p.style.left = '';
        if (p._originalParent && p.parentNode !== p._originalParent) {
            p._originalParent.appendChild(p);
        }
    });

    const mc = document.querySelector('.main-content');
    if (mc) mc.scrollTop = 0;

    switchSistemTab(tab);
}



function switchSistemTab(tab) {

    const tabs = { maintenance: 'tab-sistem-maintenance', logs: 'tab-sistem-logs', cache: 'tab-sistem-cache' };

    Object.keys(tabs).forEach(key => {

        const el = document.getElementById(tabs[key]);

        if (el) el.style.display = key === tab ? '' : 'none';

    });

    if (tab === 'maintenance') {
        _initMaintenanceFlatpickr();
        if (typeof loadMaintenanceStatus === 'function') loadMaintenanceStatus();
    }

    if (tab === 'logs' && typeof loadActivityLogs === 'function') loadActivityLogs();

}



// ===================== SISTEM: MODE PEMELIHARAAN =====================

let _maintenanceFlatpickr = null;
let _maintenanceRepositionAttached = false;

function _updateMaintenanceMinDate(fp) {
    if (!fp) return;
    const minD = new Date(Date.now() + 3 * 60 * 1000); // minimal 3 menit ke depan
    fp.set('minDate', minD);
}

function _repositionMaintenanceFlatpickr(fp) {
    if (!fp || !fp.calendarContainer || !fp.element) return;
    const input = fp.element;
    const cal = fp.calendarContainer;
    const rect = input.getBoundingClientRect();
    const calHeight = Math.max(380, cal.offsetHeight || 380);
    const calWidth = Math.max(360, cal.offsetWidth || 360);
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth;

    cal.style.position = 'fixed';
    cal.style.zIndex = '99999';

    // Vertical positioning: cek ruang bawah vs ruang atas
    const spaceBelow = viewportHeight - rect.bottom;
    const spaceAbove = rect.top;

    // Jika ruang bawah < 395px (tidak cukup untuk seluruh kalender + time picker) dan ruang atas cukup:
    // Otomatis buka ke ATAS input agar jam & menit tidak terpotong taskbar/layar
    if (spaceBelow < calHeight + 15 && spaceAbove >= 240) {
        const targetTop = Math.max(10, rect.top - calHeight - 6);
        cal.style.top = targetTop + 'px';
        cal.classList.add('arrowBottom');
        cal.classList.remove('arrowTop');
    } else {
        // Tampilkan di bawah input
        cal.style.top = (rect.bottom + 6) + 'px';
        cal.classList.add('arrowTop');
        cal.classList.remove('arrowBottom');
    }

    // Horizontal positioning: sejajar dengan input, tapi pastikan dalam viewport
    if (viewportWidth < 576) {
        // Layar mobile: tengahkan
        cal.style.left = '50%';
        cal.style.transform = 'translateX(-50%)';
    } else {
        cal.style.transform = 'none';
        let left = rect.left;
        if (left + calWidth > viewportWidth - 16) {
            left = Math.max(16, viewportWidth - calWidth - 16);
        }
        cal.style.left = left + 'px';
    }
}

function updateMaintenanceDurationPreview(selectedDates) {
    const box = document.getElementById('maintenance-estimate-box');
    const textEl = document.getElementById('maintenance-estimate-text');
    if (!box || !textEl) return;

    const date = (selectedDates && selectedDates.length) ? selectedDates[0] :
                 (_maintenanceFlatpickr && _maintenanceFlatpickr.selectedDates && _maintenanceFlatpickr.selectedDates.length ? _maintenanceFlatpickr.selectedDates[0] : null);

    if (!date) {
        box.style.display = 'none';
        return;
    }

    const diffMs = date.getTime() - Date.now();
    if (diffMs <= 0) {
        box.style.display = 'flex';
        box.className = 'alert alert-danger border py-1.5 px-2.5 mb-2 rounded-2 d-flex align-items-center gap-2';
        textEl.textContent = 'Waktu selesai sudah lewat dari waktu sekarang. Silakan pilih waktu ke depan.';
        return;
    }

    const totalMinutes = Math.round(diffMs / (60 * 1000));
    let durStr = '';
    if (totalMinutes < 60) {
        durStr = `${totalMinutes} menit`;
    } else {
        const hours = Math.floor(totalMinutes / 60);
        const mins = totalMinutes % 60;
        durStr = mins > 0 ? `${hours} jam ${mins} menit` : `${hours} jam`;
    }

    const timeFormatted = date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const isToday = (new Date()).toDateString() === date.toDateString();
    const dayLabel = isToday ? 'Hari ini' : date.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' });

    box.style.display = 'flex';
    box.className = 'alert alert-primary border py-1.5 px-2.5 mb-2 rounded-2 d-flex align-items-center gap-2';
    textEl.innerHTML = `Durasi pemeliharaan: <strong>~${durStr}</strong> (selesai <strong>${dayLabel} pukul ${timeFormatted} WIB</strong>)`;
}
window.updateMaintenanceDurationPreview = updateMaintenanceDurationPreview;

function setMaintenancePreset(preset) {
    if (!_maintenanceFlatpickr) {
        _initMaintenanceFlatpickr();
    }
    if (!_maintenanceFlatpickr) return;

    const toggle = document.getElementById('maintenance-toggle');
    const dtGroup = document.getElementById('maintenance-datetime-group');
    if (toggle && !toggle.checked) {
        toggle.checked = true;
        if (dtGroup) dtGroup.style.display = 'block';
    }

    let targetDate = new Date();
    if (preset === 'tomorrow_morning') {
        targetDate.setDate(targetDate.getDate() + 1);
        targetDate.setHours(8, 0, 0, 0);
    } else if (typeof preset === 'number') {
        targetDate = new Date(Date.now() + preset * 60 * 1000);
    }

    _updateMaintenanceMinDate(_maintenanceFlatpickr);
    _maintenanceFlatpickr.setDate(targetDate, true);
    updateMaintenanceDurationPreview([targetDate]);
}
window.setMaintenancePreset = setMaintenancePreset;

function _initMaintenanceFlatpickr() {
    if (_maintenanceFlatpickr) return;
    const el = document.getElementById('maintenance-end-input');
    if (!el) return;
    if (typeof flatpickr === 'undefined') {
        el.placeholder = 'Error: Date picker gagal dimuat. Muat ulang halaman.';
        el.disabled = true;
        return;
    }
    _maintenanceFlatpickr = flatpickr(el, {
        enableTime: true,
        dateFormat: 'd/m/Y H:i',
        minuteIncrement: 5,
        locale: 'id',
        minDate: new Date(Date.now() + 3 * 60 * 1000),
        defaultDate: new Date(Date.now() + 60 * 60 * 1000),
        time_24hr: true,
        monthSelectorType: 'static',
        disableMobile: true,
        onOpen: function(selectedDates, dateStr, instance) {
            _updateMaintenanceMinDate(instance);
            _repositionMaintenanceFlatpickr(instance);
        },
        onChange: function(selectedDates, dateStr, instance) {
            updateMaintenanceDurationPreview(selectedDates);
        },
        onValueUpdate: function(selectedDates, dateStr, instance) {
            updateMaintenanceDurationPreview(selectedDates);
        },
        position: function(fp, inputElement) {
            _repositionMaintenanceFlatpickr(fp);
        }
    });

    if (!_maintenanceRepositionAttached) {
        _maintenanceRepositionAttached = true;
        const mainContent = document.querySelector('.main-content');
        if (mainContent) {
            mainContent.addEventListener('scroll', function() {
                if (_maintenanceFlatpickr && _maintenanceFlatpickr.isOpen) {
                    _repositionMaintenanceFlatpickr(_maintenanceFlatpickr);
                }
            }, { passive: true });
        }
        window.addEventListener('resize', function() {
            if (_maintenanceFlatpickr && _maintenanceFlatpickr.isOpen) {
                _repositionMaintenanceFlatpickr(_maintenanceFlatpickr);
            }
        }, { passive: true });
    }
}

let currentMaintenanceMode = '0';
let currentMaintenanceEnd = '';
let _userTogglingMaintenance = false;

async function loadMaintenanceStatus() {
    try {
        const res = await fetch(`${API_BASE}/auth/maintenance`, { credentials: 'same-origin' });
        if (!res.ok) throw new Error('Gagal memuat status');
        const data = await res.json();
        currentMaintenanceMode = data.mode || '0';
        currentMaintenanceEnd = data.end_time || '';
        renderMaintenanceStatus();
        if (!window._maintenancePolling) {
            window._maintenancePolling = setInterval(loadMaintenanceStatus, 30000);
        }
    } catch (e) {
        const badge = document.getElementById('maintenance-status-badge');
        if (badge) {
            badge.className = 'badge bg-danger';
            badge.textContent = 'Gagal memuat';
        }
    }
}

function renderMaintenanceStatus() {
    const badge = document.getElementById('maintenance-status-badge');
    const toggle = document.getElementById('maintenance-toggle');
    const dtGroup = document.getElementById('maintenance-datetime-group');
    const endInfo = document.getElementById('maintenance-end-info');
    const endDisplay = document.getElementById('maintenance-end-display');
    const isActive = currentMaintenanceMode === '1';

    if (badge) {
        badge.className = isActive ? 'badge bg-success' : 'badge bg-secondary';
        badge.textContent = isActive ? 'Aktif' : 'Nonaktif';
    }

    if (toggle) toggle.checked = isActive;
    if (dtGroup && !_userTogglingMaintenance) dtGroup.style.display = isActive ? 'block' : 'none';
    if (endInfo) endInfo.style.display = isActive && currentMaintenanceEnd ? 'block' : 'none';

    if (endDisplay && currentMaintenanceEnd) {
        try {
            const d = new Date(currentMaintenanceEnd);
            endDisplay.textContent = d.toLocaleString('id-ID', { dateStyle: 'full', timeStyle: 'short' });
        } catch (e) {
            endDisplay.textContent = currentMaintenanceEnd;
        }
    }

    // Set flatpickr date if maintenance is active and has end time
    if (_maintenanceFlatpickr && isActive && currentMaintenanceEnd) {
        try {
            const endDateObj = new Date(currentMaintenanceEnd);
            _maintenanceFlatpickr.setDate(endDateObj, true);
            updateMaintenanceDurationPreview([endDateObj]);
        } catch(e) {}
    }

    if (toggle) {
        toggle.onchange = function () {
            _userTogglingMaintenance = true;
            dtGroup.style.display = this.checked ? 'block' : 'none';
            if (this.checked && _maintenanceFlatpickr) {
                _updateMaintenanceMinDate(_maintenanceFlatpickr);
                const curSel = _maintenanceFlatpickr.selectedDates;
                if (!curSel || !curSel.length || curSel[0].getTime() <= Date.now() + 2 * 60 * 1000) {
                    const defDate = new Date(Date.now() + 60 * 60 * 1000);
                    _maintenanceFlatpickr.setDate(defDate, true);
                    updateMaintenanceDurationPreview([defDate]);
                } else {
                    updateMaintenanceDurationPreview(curSel);
                }
                _maintenanceFlatpickr.redraw();
            } else if (!this.checked) {
                const box = document.getElementById('maintenance-estimate-box');
                if (box) box.style.display = 'none';
            }
            _userTogglingMaintenance = false;
        };
    }

}



async function saveMaintenanceMode() {

    const toggle = document.getElementById('maintenance-toggle');

    const endInput = document.getElementById('maintenance-end-input');

    const mode = toggle.checked ? '1' : '0';

    let endTime = '';

    if (mode === '1') {

        if (_maintenanceFlatpickr) {
            const selectedDates = _maintenanceFlatpickr.selectedDates;
            endTime = selectedDates && selectedDates.length ? selectedDates[0].toISOString() : '';
        } else {
            endTime = endInput ? endInput.value : '';
            if (endTime) endTime = new Date(endTime).toISOString();
        }

        if (!endTime) {
            Swal.fire({ title: 'Peringatan', text: 'Waktu selesai harus diisi saat mengaktifkan maintenance mode.', icon: 'warning', confirmButtonColor: '#2563eb' });
            return;
        }

        const targetMs = new Date(endTime).getTime();
        if (targetMs - Date.now() < 2 * 60 * 1000) {
            Swal.fire({
                title: 'Waktu Terlalu Singkat',
                text: 'Waktu selesai pemeliharaan minimal 3–5 menit ke depan dari waktu sekarang agar tidak langsung kedaluwarsa saat berpindah halaman.',
                icon: 'warning',
                confirmButtonColor: '#2563eb'
            });
            return;
        }

    }

    try {

        const res = await fetch(`${API_BASE}/auth/maintenance`, {

            method: 'POST',

            credentials: 'same-origin',

            headers: { 'Content-Type': 'application/json' },

            body: JSON.stringify({ mode, end_time: endTime })

        });

        const data = await res.json();

        if (!res.ok) throw new Error(data.detail || 'Gagal menyimpan');

        currentMaintenanceMode = mode;

        currentMaintenanceEnd = endTime;

        renderMaintenanceStatus();

        // Cross-tab: notify other tabs to reload (maintenance status changed)
        try { localStorage.setItem('sipedas_maintenance_event', JSON.stringify({ mode, ts: Date.now() })); } catch(e) {}

        Swal.fire({ title: 'Tersimpan!', text: data.message || 'Maintenance mode berhasil diupdate.', icon: 'success', confirmButtonColor: '#2563eb', timer: 2000 });

    } catch (e) {

        Swal.fire({ title: 'Gagal', text: e.message, icon: 'error', confirmButtonColor: '#2563eb' });

    }

}



// ===================== SISTEM: LOG AKTIVITAS =====================



let sistemLogsPage = 1;

const sistemLogsLimit = 20;

/* Detail log dibaca manusiawi (tanpa kurung/kutip JSON mentah).
