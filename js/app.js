/**
 * ============================================================================
 * js/app.js — Logika SPA Instan (0 ms), Chart.js, RBAC & Ekspor Laporan
 * ============================================================================
 */
(function () {
  const STATE = {
    user: null,
    boot: null,
    activeView: 'dashboard',
    filterCabor: 'ALL',
    filterPeriode: 'ALL',
    charts: {},
    migrasiReady: false
  };

  const SERIES_COLORS = ['#2EBD6B', '#8B5CF6', '#F97316', '#14B8A6', '#E11D74', '#FACC15', '#38BDF8', '#A3E635'];

  const VIEW_TITLES = {
    dashboard: 'Dashboard RAB',
    rab: 'Rincian RAB',
    rencana: 'Rencana Biaya Cabor',
    permintaan: 'Permintaan Dana Kegiatan',
    kegiatan: 'Kegiatan Cabor',
    pengurus: 'Informasi Kepengurusan',
    admin: 'Panel Admin'
  };

  const SUMBER_PEMASUKAN = [
    'Iuran Anggota Bulanan (Lumpsum)',
    'Dana Pembinaan Kantor',
    'Sponsor',
    'Hibah',
    'Lainnya'
  ];

  const DAFTAR_CABOR_FALLBACK = [
    'Sepeda', 'Basket', 'Bulutangkis', 'Catur, Domino', 'Sepak Bola',
    'Atletik', 'Menembak, Memanah', 'Akuatik', 'Senam', 'Musik',
    'Seni', 'Tenis Meja', 'Tenis Lapangan & Padel', 'Bola Voli',
    'Beladiri', 'Billiar', 'Esports, Permainan Lainnya'
  ];

  // ==========================================================================
  // UTILITAS FORMAT & UI
  // ==========================================================================
  function $(id) { return document.getElementById(id); }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatRp(num) {
    const n = Number(num) || 0;
    return 'Rp ' + Math.round(n).toLocaleString('id-ID');
  }

  function todayIso() {
    return new Date().toISOString().slice(0, 10);
  }

  function toast(msg, type) {
    const box = $('toast-container');
    const el = document.createElement('div');
    el.className = 'toast ' + (type || 'info');
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(function () { el.remove(); }, 4000);
  }

  function hasRole(roles) {
    if (!STATE.user) return false;
    if (STATE.user.isAdmin) return true;
    const list = STATE.user.peranList || [];
    return roles.some(function (r) { return list.indexOf(r) > -1; });
  }

  function setLoadingBtn(btn, loading, text) {
    if (!btn) return;
    if (loading) {
      btn.dataset.origText = btn.textContent;
      btn.disabled = true;
      btn.textContent = text || 'Memproses...';
    } else {
      btn.disabled = false;
      btn.textContent = btn.dataset.origText || text || 'Simpan';
    }
  }

  function openModal(title, html) {
    $('modal-title').textContent = title;
    $('modal-body').innerHTML = html;
    $('modal-backdrop').classList.remove('hidden');
  }

  function closeModal() {
    $('modal-backdrop').classList.add('hidden');
    $('modal-body').innerHTML = '';
  }

  function populateSelectCabor(selectEl, includeAll, allLabel) {
    if (!selectEl) return;
    const list = (STATE.boot && STATE.boot.daftarCabor) || DAFTAR_CABOR_FALLBACK;
    let html = includeAll ? '<option value="ALL">' + esc(allLabel || 'Semua Cabor') + '</option>' : '';
    list.forEach(function (c) {
      html += '<option value="' + esc(c) + '">' + esc(c) + '</option>';
    });
    selectEl.innerHTML = html;
  }

  // ==========================================================================
  // INISIALISASI & EVENT LISTENERS
  // ==========================================================================
  document.addEventListener('DOMContentLoaded', function () {
    populateSelectCabor($('reg-cabor'), true, '- Tidak Ada / Umum -');
    $('reg-cabor').options[0].value = '';

    bindAuthEvents();
    bindNavigationEvents();
    bindActionEvents();

    const token = window.BaporsAPI.getToken();
    const savedUser = window.BaporsAPI.getSavedUser();
    if (token && savedUser) {
      STATE.user = savedUser;
      enterApp();
    } else {
      showAuthScreen();
    }
  });

  function showAuthScreen() {
    $('auth-screen').classList.remove('hidden');
    $('app-shell').classList.add('hidden');
  }

  function enterApp() {
    $('auth-screen').classList.add('hidden');
    $('app-shell').classList.remove('hidden');
    applyUserProfileUI();

    // 1. Render instan dari cache lokal (SWR) agar 0 ms delay
    const cached = window.BaporsAPI.readBootCache();
    if (cached && cached.data) {
      STATE.boot = cached.data;
      populateSelectCabor($('filter-cabor'), true, 'Semua Cabor');
      renderAll();
      $('sync-status').textContent = 'Menyinkronkan data terbaru...';
    }

    // 2. Sinkronisasi latar belakang dengan server GAS
    refreshBootData(false);
  }

  async function refreshBootData(showNotif) {
    const syncEl = $('sync-status');
    syncEl.textContent = 'Menyinkronkan...';
    try {
      const res = await window.BaporsAPI.call('boot.dashboard', {});
      STATE.boot = res.data;
      if (res.data && res.data.user) {
        STATE.user = res.data.user;
        applyUserProfileUI();
      }
      window.BaporsAPI.writeBootCache(res.data);
      populateSelectCabor($('filter-cabor'), true, 'Semua Cabor');
      $('filter-cabor').value = STATE.filterCabor;
      renderAll();
      syncEl.textContent = 'Sinkron (' + res.ms + ' ms' + (res.data.cached ? ' • cache' : '') + ')';
      if (showNotif) toast('Data berhasil disegarkan.', 'success');
    } catch (err) {
      syncEl.textContent = 'Gagal sinkronisasi';
      if (err.code === 401) {
        toast('Sesi berakhir. Silakan login kembali.', 'warning');
        window.BaporsAPI.clearSession();
        showAuthScreen();
      } else {
        toast(err.message, 'error');
      }
    }
  }

  function applyUserProfileUI() {
    const u = STATE.user || {};
    $('user-name').textContent = u.nama || u.email || 'Pengguna';
    $('user-role').textContent = (u.isAdmin ? 'Admin • ' : '') + (u.peranList || []).join(', ');
    $('user-avatar').textContent = (u.nama || u.email || 'U').charAt(0).toUpperCase();

    // RBAC visibilitas menu & tombol input
    $('nav-admin').classList.toggle('hidden', !u.isAdmin);
    const canInput = hasRole(['Pengurus']);
    document.querySelectorAll('.role-pengurus').forEach(function (el) {
      el.classList.toggle('hidden', !canInput);
    });
  }

  // ==========================================================================
  // EVENT HANDLERS: AUTH, NAVIGASI, FILTER, EKSPOR
  // ==========================================================================
  function bindAuthEvents() {
    document.querySelectorAll('.auth-tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.auth-tab').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        const tab = btn.dataset.authTab;
        $('form-login').classList.toggle('hidden', tab !== 'login');
        $('form-register').classList.toggle('hidden', tab !== 'register');
        $('form-darurat').classList.add('hidden');
      });
    });

    $('btn-toggle-darurat').addEventListener('click', function () {
      $('form-login').classList.add('hidden');
      $('form-darurat').classList.remove('hidden');
    });

    $('btn-back-login').addEventListener('click', function () {
      $('form-darurat').classList.add('hidden');
      $('form-login').classList.remove('hidden');
    });

    $('form-login').addEventListener('submit', async function (e) {
      e.preventDefault();
      const btn = $('btn-login-submit');
      setLoadingBtn(btn, true, 'Memeriksa akun...');
      try {
        const res = await window.BaporsAPI.call('auth.login', {
          mode: 'email',
          email: $('login-email').value.trim()
        }, { withToken: false });
        window.BaporsAPI.setSession(res.data.token, res.data.user);
        STATE.user = res.data.user;
        toast('Selamat datang, ' + (res.data.user.nama || res.data.user.email), 'success');
        enterApp();
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        setLoadingBtn(btn, false);
      }
    });

    $('form-darurat').addEventListener('submit', async function (e) {
      e.preventDefault();
      const btn = $('btn-darurat-submit');
      setLoadingBtn(btn, true, 'Memverifikasi...');
      try {
        const res = await window.BaporsAPI.call('auth.login', {
          mode: 'darurat',
          username: $('darurat-user').value.trim(),
          password: $('darurat-pass').value
        }, { withToken: false });
        window.BaporsAPI.setSession(res.data.token, res.data.user);
        STATE.user = res.data.user;
        toast('Login Mode Darurat berhasil.', 'warning');
        enterApp();
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        setLoadingBtn(btn, false);
      }
    });

    $('form-register').addEventListener('submit', async function (e) {
      e.preventDefault();
      const btn = $('btn-reg-submit');
      setLoadingBtn(btn, true, 'Mengirim...');
      try {
        const res = await window.BaporsAPI.call('auth.requestUser', {
          nip: $('reg-nip').value.trim(),
          nama: $('reg-nama').value.trim(),
          jabatan: $('reg-jabatan').value.trim(),
          cabor: $('reg-cabor').value,
          email: $('reg-email').value.trim()
        }, { withToken: false });
        toast(res.message || 'Pengajuan akun terkirim.', 'success');
        $('form-register').reset();
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        setLoadingBtn(btn, false);
      }
    });

    $('btn-logout').addEventListener('click', function () {
      window.BaporsAPI.clearSession();
      STATE.user = null;
      STATE.boot = null;
      showAuthScreen();
      toast('Anda telah keluar.', 'info');
    });
  }

  function bindNavigationEvents() {
    document.querySelectorAll('.nav-item').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchView(btn.dataset.view);
        closeMobileSidebar();
      });
    });

    $('btn-open-sidebar').addEventListener('click', function () {
      $('sidebar').classList.add('open');
      $('sidebar-backdrop').classList.remove('hidden');
    });
    $('btn-close-sidebar').addEventListener('click', closeMobileSidebar);
    $('sidebar-backdrop').addEventListener('click', closeMobileSidebar);

    $('filter-cabor').addEventListener('change', function (e) {
      STATE.filterCabor = e.target.value;
      renderAll();
    });

    $('filter-periode').addEventListener('change', function (e) {
      STATE.filterPeriode = e.target.value;
      renderAll();
    });

    $('btn-refresh').addEventListener('click', function () {
      refreshBootData(true);
    });

    $('search-pengurus').addEventListener('input', renderPengurus);
    $('search-admin-user').addEventListener('input', renderAdminPanel);
    $('btn-close-modal').addEventListener('click', closeModal);
    $('modal-backdrop').addEventListener('click', function (e) {
      if (e.target === $('modal-backdrop')) closeModal();
    });
  }

  function closeMobileSidebar() {
    $('sidebar').classList.remove('open');
    $('sidebar-backdrop').classList.add('hidden');
  }

  function switchView(view) {
    STATE.activeView = view;
    document.querySelectorAll('.nav-item').forEach(function (b) {
      b.classList.toggle('active', b.dataset.view === view);
    });
    document.querySelectorAll('.view-section').forEach(function (sec) {
      sec.classList.toggle('hidden', sec.id !== 'view-' + view);
    });
    $('page-title').textContent = VIEW_TITLES[view] || 'Dashboard';
  }

  function bindActionEvents() {
    $('btn-open-modal-pemasukan').addEventListener('click', openModalPemasukan);
    $('btn-open-modal-rencana').addEventListener('click', openModalRencana);
    $('btn-open-modal-permintaan').addEventListener('click', openModalPermintaan);
    $('btn-open-modal-kegiatan').addEventListener('click', openModalKegiatan);

    // Unduh grafik sebagai PNG
    document.querySelectorAll('[data-download-chart]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const id = btn.dataset.downloadChart;
        const canvas = $(id);
        if (!canvas) return;
        const link = document.createElement('a');
        link.download = id + '_' + todayIso() + '.png';
        link.href = canvas.toDataURL('image/png', 1.0);
        link.click();
      });
    });

    // Ekspor Excel & PDF
    document.querySelectorAll('[data-export-excel]').forEach(function (btn) {
      btn.addEventListener('click', function () { exportTableExcel(btn.dataset.exportExcel); });
    });
    document.querySelectorAll('[data-export-pdf]').forEach(function (btn) {
      btn.addEventListener('click', function () { exportTablePdf(btn.dataset.exportPdf); });
    });

    // Form Admin Update SK
    $('form-update-sk').addEventListener('submit', async function (e) {
      e.preventDefault();
      try {
        const res = await window.BaporsAPI.call('admin.updateSk', {
          nomorSk: $('admin-sk-nomor').value.trim(),
          tanggal: $('admin-sk-tanggal').value,
          tautanPdf: $('admin-sk-pdf').value.trim()
        });
        toast(res.message || 'SK diperbarui.', 'success');
        refreshBootData(false);
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    // Migrasi Dry-Run & Eksekusi
    $('btn-migrasi-dry').addEventListener('click', function () { runMigrasi(true); });
    $('btn-migrasi-exec').addEventListener('click', function () { runMigrasi(false); });
  }

  // ==========================================================================
  // FILTER DATA DI MEMORI (INSTAN 0 MS)
  // ==========================================================================
  function matchFilter(cabor, tanggalOrTahun) {
    if (STATE.filterCabor !== 'ALL' && String(cabor || '') !== STATE.filterCabor) return false;
    if (STATE.filterPeriode !== 'ALL') {
      const str = String(tanggalOrTahun || '');
      if (str.indexOf(STATE.filterPeriode) !== 0) return false;
    }
    return true;
  }

  function renderAll() {
    if (!STATE.boot) return;
    renderDashboard();
    renderRabTables();
    renderRencanaTable();
    renderPermintaanTable();
    renderKegiatanTable();
    renderPengurus();
    if (STATE.user && STATE.user.isAdmin) renderAdminPanel();
  }

  // ==========================================================================
  // RENDER VIEW 1: DASHBOARD RAB & 5 PANEL GRAFIK
  // ==========================================================================
  function renderDashboard() {
    const pemasukan = (STATE.boot.rabPemasukan || []).filter(function (r) { return matchFilter(r.Cabor, r.Tanggal); });
    const pengeluaran = (STATE.boot.rabPengeluaran || []).filter(function (r) { return matchFilter(r.Cabor, r.Tanggal); });
    const permintaan = (STATE.boot.permintaanDana || []).filter(function (r) { return matchFilter(r.Cabor, r.Tanggal); });
    const rencana = (STATE.boot.rencanaCabor || []).filter(function (r) { return matchFilter(r.Cabor, r.Tahun); });

    const totalIn = pemasukan.reduce(function (s, r) { return s + (Number(r.Jumlah) || 0); }, 0);
    const totalOut = pengeluaran.reduce(function (s, r) { return s + (Number(r.Jumlah) || 0); }, 0);
    const saldo = totalIn - totalOut;
    const pendingList = permintaan.filter(function (r) { return String(r.Status) === 'Menunggu'; });
    const totalPending = pendingList.reduce(function (s, r) { return s + (Number(r.Jumlah) || 0); }, 0);

    $('kpi-pemasukan').textContent = formatRp(totalIn);
    $('kpi-pemasukan-sub').textContent = pemasukan.length + ' transaksi';
    $('kpi-pengeluaran').textContent = formatRp(totalOut);
    $('kpi-pengeluaran-sub').textContent = pengeluaran.length + ' transaksi';
    $('kpi-saldo').textContent = formatRp(saldo);
    $('kpi-menunggu').textContent = String(pendingList.length);
    $('kpi-menunggu-sub').textContent = formatRp(totalPending);

    const badgePending = $('badge-pending');
    badgePending.textContent = String(pendingList.length);
    badgePending.classList.toggle('hidden', pendingList.length === 0);

    renderChartTren(pemasukan, pengeluaran);
    renderChartCaborBar(pengeluaran);
    renderChartKomposisi(pengeluaran);
    renderChartTopCabor(rencana, pengeluaran);
    renderChartRealisasi(rencana, pengeluaran);
  }

  function destroyChart(id) {
    if (STATE.charts[id]) {
      STATE.charts[id].destroy();
      delete STATE.charts[id];
    }
  }

  function toggleEmpty(id, isEmpty) {
    const el = $('empty-' + id);
    if (el) el.classList.toggle('hidden', !isEmpty);
  }

  function renderChartTren(pemasukan, pengeluaran) {
    const id = 'chart-tren';
    destroyChart(id);
    const mapIn = {};
    const mapOut = {};
    const months = {};

    pemasukan.forEach(function (r) {
      const m = String(r.Tanggal || '').slice(0, 7);
      if (!m) return;
      months[m] = true;
      mapIn[m] = (mapIn[m] || 0) + (Number(r.Jumlah) || 0);
    });
    pengeluaran.forEach(function (r) {
      const m = String(r.Tanggal || '').slice(0, 7);
      if (!m) return;
      months[m] = true;
      mapOut[m] = (mapOut[m] || 0) + (Number(r.Jumlah) || 0);
    });

    const labels = Object.keys(months).sort();
    toggleEmpty(id, labels.length === 0);
    if (!labels.length || typeof Chart === 'undefined') return;

    STATE.charts[id] = new Chart($(id), {
      type: 'line',
      data: {
        labels: labels,
        datasets: [
          {
            label: 'Pemasukan',
            data: labels.map(function (m) { return mapIn[m] || 0; }),
            borderColor: '#2EBD6B',
            backgroundColor: 'rgba(46, 189, 107, 0.15)',
            tension: 0.35,
            fill: true
          },
          {
            label: 'Pengeluaran',
            data: labels.map(function (m) { return mapOut[m] || 0; }),
            borderColor: '#8B5CF6',
            backgroundColor: 'rgba(139, 92, 246, 0.15)',
            tension: 0.35,
            fill: true
          }
        ]
      },
      options: baseChartOptions()
    });
  }

  function renderChartCaborBar(pengeluaran) {
    const id = 'chart-cabor-bar';
    destroyChart(id);
    const byCabor = {};
    pengeluaran.forEach(function (r) {
      const c = r.Cabor || 'Umum';
      byCabor[c] = (byCabor[c] || 0) + (Number(r.Jumlah) || 0);
    });
    const labels = Object.keys(byCabor);
    toggleEmpty(id, labels.length === 0);
    if (!labels.length || typeof Chart === 'undefined') return;

    STATE.charts[id] = new Chart($(id), {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [{
          label: 'Pengeluaran',
          data: labels.map(function (c) { return byCabor[c]; }),
          backgroundColor: labels.map(function (_, i) { return SERIES_COLORS[i % SERIES_COLORS.length]; }),
          borderRadius: 6
        }]
      },
      options: baseChartOptions(true)
    });
  }

  function renderChartKomposisi(pengeluaran) {
    const id = 'chart-komposisi';
    destroyChart(id);
    const byCabor = {};
    pengeluaran.forEach(function (r) {
      const c = r.Cabor || 'Umum';
      byCabor[c] = (byCabor[c] || 0) + (Number(r.Jumlah) || 0);
    });
    const sorted = Object.keys(byCabor).map(function (k) { return [k, byCabor[k]]; })
      .sort(function (a, b) { return b[1] - a[1]; });
    toggleEmpty(id, sorted.length === 0);
    if (!sorted.length || typeof Chart === 'undefined') return;

    const top5 = sorted.slice(0, 5);
    const rest = sorted.slice(5).reduce(function (s, item) { return s + item[1]; }, 0);
    if (rest > 0) top5.push(['Lainnya', rest]);

    STATE.charts[id] = new Chart($(id), {
      type: 'doughnut',
      data: {
        labels: top5.map(function (x) { return x[0]; }),
        datasets: [{
          data: top5.map(function (x) { return x[1]; }),
          backgroundColor: SERIES_COLORS,
          borderWidth: 0
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom', labels: { color: '#A0A4AE', boxWidth: 10, font: { size: 11 } } },
          tooltip: {
            callbacks: {
              label: function (ctx) { return ctx.label + ': ' + formatRp(ctx.parsed); }
            }
          }
        }
      }
    });
  }

  function renderChartTopCabor(rencana, pengeluaran) {
    const id = 'chart-top-cabor';
    destroyChart(id);
    const src = rencana.length ? rencana : pengeluaran;
    const byCabor = {};
    src.forEach(function (r) {
      const c = r.Cabor || 'Umum';
      byCabor[c] = (byCabor[c] || 0) + (Number(r.Jumlah) || 0);
    });
    const sorted = Object.keys(byCabor).map(function (k) { return [k, byCabor[k]]; })
      .sort(function (a, b) { return b[1] - a[1]; }).slice(0, 6);
    toggleEmpty(id, sorted.length === 0);
    if (!sorted.length || typeof Chart === 'undefined') return;

    const opts = baseChartOptions(true);
    opts.indexAxis = 'y';
    STATE.charts[id] = new Chart($(id), {
      type: 'bar',
      data: {
        labels: sorted.map(function (x) { return x[0]; }),
        datasets: [{
          label: rencana.length ? 'Rencana Anggaran' : 'Pengeluaran',
          data: sorted.map(function (x) { return x[1]; }),
          backgroundColor: '#14B8A6',
          borderRadius: 6
        }]
      },
      options: opts
    });
  }

  function renderChartRealisasi(rencana, pengeluaran) {
    const id = 'chart-realisasi';
    destroyChart(id);
    const totalRencana = rencana.reduce(function (s, r) { return s + (Number(r.Jumlah) || 0); }, 0);
    const totalOut = pengeluaran.reduce(function (s, r) { return s + (Number(r.Jumlah) || 0); }, 0);
    const pct = totalRencana > 0 ? Math.min(999, Math.round((totalOut / totalRencana) * 100)) : 0;

    $('realisasi-persen').textContent = pct + '%';
    $('realisasi-detail').textContent = formatRp(totalOut) + ' dari ' + formatRp(totalRencana);

    const mapOut = {};
    pengeluaran.forEach(function (r) {
      const m = String(r.Tanggal || '').slice(0, 7);
      if (m) mapOut[m] = (mapOut[m] || 0) + (Number(r.Jumlah) || 0);
    });
    const labels = Object.keys(mapOut).sort();
    toggleEmpty(id, labels.length === 0);
    if (!labels.length || typeof Chart === 'undefined') return;

    STATE.charts[id] = new Chart($(id), {
      type: 'line',
      data: {
        labels: labels,
        datasets: [{
          label: 'Realisasi',
          data: labels.map(function (m) { return mapOut[m]; }),
          borderColor: '#F5B82E',
          backgroundColor: 'rgba(245, 184, 46, 0.15)',
          tension: 0.4,
          fill: true
        }]
      },
      options: baseChartOptions(true)
    });
  }

  function baseChartOptions(hideLegend) {
    return {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: !hideLegend,
          position: 'bottom',
          labels: { color: '#A0A4AE', boxWidth: 10, font: { size: 11 } }
        },
        tooltip: {
          callbacks: {
            label: function (ctx) {
              const val = ctx.parsed && (typeof ctx.parsed.y === 'number' ? ctx.parsed.y : ctx.parsed.x);
              return (ctx.dataset.label || '') + ': ' + formatRp(val);
            }
          }
        }
      },
      scales: {
        x: { grid: { color: '#3A3D48' }, ticks: { color: '#A0A4AE', font: { size: 11 } } },
        y: { grid: { color: '#3A3D48' }, ticks: { color: '#A0A4AE', font: { size: 11 } } }
      }
    };
  }

  // ==========================================================================
  // RENDER TABEL: RAB, RENCANA, PERMINTAAN, KEGIATAN, PENGURUS, ADMIN
  // ==========================================================================
  function renderRabTables() {
    const inList = (STATE.boot.rabPemasukan || []).filter(function (r) { return matchFilter(r.Cabor, r.Tanggal); });
    const outList = (STATE.boot.rabPengeluaran || []).filter(function (r) { return matchFilter(r.Cabor, r.Tanggal); });

    $('table-rab-pemasukan').querySelector('tbody').innerHTML = inList.length
      ? inList.map(function (r) {
          return '<tr><td>' + esc(r.Tanggal) + '</td><td>' + esc(r.Uraian) + '</td><td>' + esc(r.Cabor) +
            '</td><td>' + esc(r.Sumber) + '</td><td class="text-right">' + formatRp(r.Jumlah) + '</td></tr>';
        }).join('')
      : '<tr><td colspan="5" class="text-muted">Belum ada data pemasukan.</td></tr>';

    $('table-rab-pengeluaran').querySelector('tbody').innerHTML = outList.length
      ? outList.map(function (r) {
          return '<tr><td>' + esc(r.Tanggal) + '</td><td>' + esc(r.ID_Permintaan || '-') + '</td><td>' + esc(r.Cabor) +
            '</td><td>' + esc(r.Uraian) + '</td><td class="text-right">' + formatRp(r.Jumlah) + '</td></tr>';
        }).join('')
      : '<tr><td colspan="5" class="text-muted">Belum ada data pengeluaran.</td></tr>';
  }

  function renderRencanaTable() {
    const list = (STATE.boot.rencanaCabor || []).filter(function (r) { return matchFilter(r.Cabor, r.Tahun); });
    $('table-rencana').querySelector('tbody').innerHTML = list.length
      ? list.map(function (r) {
          return '<tr><td>' + esc(r.Tahun) + '</td><td>' + esc(r.Cabor) + '</td><td>' + esc(r.Uraian) +
            '</td><td><span class="badge badge-info">' + esc(r.Status) + '</span></td>' +
            '<td class="text-right">' + formatRp(r.Jumlah) + '</td></tr>';
        }).join('')
      : '<tr><td colspan="5" class="text-muted">Belum ada rencana anggaran cabor.</td></tr>';
  }

  function renderPermintaanTable() {
    const list = (STATE.boot.permintaanDana || []).filter(function (r) { return matchFilter(r.Cabor, r.Tanggal); });
    const isBendahara = hasRole(['Bendahara']);
    const myEmail = (STATE.user && STATE.user.email || '').toLowerCase();

    const tbody = $('table-permintaan').querySelector('tbody');
    tbody.innerHTML = list.length
      ? list.map(function (r) {
          const st = String(r.Status || 'Menunggu');
          const badgeClass = st === 'Disetujui' ? 'badge-success' : st === 'Ditolak' ? 'badge-danger' : 'badge-warning';
          const isSelf = String(r.Email_Pemohon || '').toLowerCase() === myEmail;
          let aksiHtml = '-';
          if (isBendahara && st === 'Menunggu') {
            aksiHtml = isSelf
              ? '<span class="text-muted">Pengajuan sendiri</span>'
              : '<button class="btn btn-success btn-sm" data-decide-ok="' + esc(r.ID) + '">Setujui</button> ' +
                '<button class="btn btn-danger btn-sm" data-decide-no="' + esc(r.ID) + '">Tolak</button>';
          }
          return '<tr><td>' + esc(r.Tanggal) + '</td><td>' + esc(r.Pemohon) + '</td><td>' + esc(r.Cabor) +
            '</td><td>' + esc(r.Uraian) + '</td><td class="text-right">' + formatRp(r.Jumlah) + '</td>' +
            '<td><span class="badge ' + badgeClass + '">' + esc(st) + '</span></td>' +
            '<td>' + esc(r.Bendahara_Penyetuju || '-') + (r.Catatan ? ' • ' + esc(r.Catatan) : '') + '</td>' +
            '<td>' + aksiHtml + '</td></tr>';
        }).join('')
      : '<tr><td colspan="8" class="text-muted">Belum ada permintaan dana.</td></tr>';

    tbody.querySelectorAll('[data-decide-ok]').forEach(function (b) {
      b.addEventListener('click', function () { openModalDecide(b.dataset.decideOk, 'Disetujui'); });
    });
    tbody.querySelectorAll('[data-decide-no]').forEach(function (b) {
      b.addEventListener('click', function () { openModalDecide(b.dataset.decideNo, 'Ditolak'); });
    });
  }

  function renderKegiatanTable() {
    const list = (STATE.boot.kegiatan || []).filter(function (r) { return matchFilter(r.Cabor, r.Tanggal); });
    $('table-kegiatan').querySelector('tbody').innerHTML = list.length
      ? list.map(function (r) {
          const bukti = r.Tautan_Bukti
            ? '<a href="' + esc(r.Tautan_Bukti) + '" target="_blank" rel="noopener" class="btn btn-outline btn-sm">Lihat</a>'
            : '-';
          return '<tr><td>' + esc(r.Tanggal) + '</td><td>' + esc(r.Cabor) + '</td><td>' + esc(r.Nama_Kegiatan) +
            '</td><td>' + esc(r.Lokasi || '-') + '</td><td>' + esc(r.Peserta || '-') + '</td>' +
            '<td class="text-right">' + formatRp(r.Realisasi_Biaya) + '</td><td>' + bukti + '</td></tr>';
        }).join('')
      : '<tr><td colspan="7" class="text-muted">Belum ada kegiatan tercatat.</td></tr>';
  }

  function renderPengurus() {
    const sk = (STATE.boot.skInfo && STATE.boot.skInfo[0]) || {};
    $('sk-nomor').textContent = sk.Nomor_SK || 'KEP-999/KBC.0801/2026';
    $('sk-tanggal').textContent = sk.Tanggal || '11 November 2026';
    const pdfBtn = $('sk-pdf-link');
    if (sk.Tautan_PDF) {
      pdfBtn.href = sk.Tautan_PDF;
      pdfBtn.classList.remove('hidden');
    } else {
      pdfBtn.classList.add('hidden');
    }

    const q = ($('search-pengurus').value || '').toLowerCase();
    const list = (STATE.boot.pengurus || []).filter(function (u) {
      if (STATE.filterCabor !== 'ALL' && String(u.Cabor || '') !== STATE.filterCabor) return false;
      if (!q) return true;
      return (String(u.Nama) + ' ' + String(u.NIP) + ' ' + String(u.Cabor) + ' ' + String(u.Jabatan)).toLowerCase().indexOf(q) > -1;
    });

    $('table-pengurus').querySelector('tbody').innerHTML = list.map(function (u) {
      return '<tr><td>' + esc(u.NIP) + '</td><td>' + esc(u.Nama) + '</td><td>' + esc(u.Jabatan) +
        '</td><td>' + esc(u.Cabor) + '</td><td><span class="badge badge-info">' + esc(u.Peran) +
        '</span></td><td><span class="badge badge-success">' + esc(u.Status_Aktif) + '</span></td></tr>';
    }).join('');
  }

  function renderAdminPanel() {
    const reqs = STATE.boot.requestUsers || [];
    const pendingReqs = reqs.filter(function (r) { return r.Status === 'Menunggu'; });
    const badgeReq = $('badge-req-user');
    badgeReq.textContent = String(pendingReqs.length);
    badgeReq.classList.toggle('hidden', pendingReqs.length === 0);

    const tbodyReq = $('table-req-user').querySelector('tbody');
    tbodyReq.innerHTML = reqs.length
      ? reqs.map(function (r) {
          const aksi = r.Status === 'Menunggu'
            ? '<button class="btn btn-success btn-sm" data-req-ok="' + esc(r.ID) + '">Setujui</button> ' +
              '<button class="btn btn-danger btn-sm" data-req-no="' + esc(r.ID) + '">Tolak</button>'
            : esc(r.Catatan_Admin || '-');
          return '<tr><td>' + esc(r.Tanggal) + '</td><td>' + esc(r.NIP) + '</td><td>' + esc(r.Nama) +
            '</td><td>' + esc(r.Jabatan) + ' (' + esc(r.Cabor) + ')</td><td>' + esc(r.Email) +
            '</td><td><span class="badge badge-warning">' + esc(r.Status) + '</span></td><td>' + aksi + '</td></tr>';
        }).join('')
      : '<tr><td colspan="7" class="text-muted">Tidak ada pengajuan user baru.</td></tr>';

    tbodyReq.querySelectorAll('[data-req-ok]').forEach(function (b) {
      b.addEventListener('click', function () { decideRequestUser(b.dataset.reqOk, 'Disetujui'); });
    });
    tbodyReq.querySelectorAll('[data-req-no]').forEach(function (b) {
      b.addEventListener('click', function () { decideRequestUser(b.dataset.reqNo, 'Ditolak'); });
    });

    // Isi form SK
    const sk = (STATE.boot.skInfo && STATE.boot.skInfo[0]) || {};
    $('admin-sk-nomor').value = sk.Nomor_SK || 'KEP-999/KBC.0801/2026';
    $('admin-sk-tanggal').value = sk.Tanggal || '2026-11-11';
    $('admin-sk-pdf').value = sk.Tautan_PDF || '';

    // Kelola USER
    const q = ($('search-admin-user').value || '').toLowerCase();
    const users = (STATE.boot.pengurus || []).filter(function (u) {
      return !q || (String(u.Nama) + ' ' + String(u.NIP) + ' ' + String(u.Email)).toLowerCase().indexOf(q) > -1;
    }).slice(0, 100);

    const tbodyUsr = $('table-admin-users').querySelector('tbody');
    tbodyUsr.innerHTML = users.map(function (u, idx) {
      return '<tr><td>' + esc(u.NIP) + '</td><td>' + esc(u.Nama) + '</td><td>' + esc(u.Jabatan) + ' / ' + esc(u.Cabor) + '</td>' +
        '<td><select id="adm-peran-' + idx + '">' +
        ['Admin', 'Pembina', 'Ketua', 'Pengurus', 'Bendahara', 'User Lainnya'].map(function (p) {
          return '<option value="' + p + '"' + (u.Peran === p ? ' selected' : '') + '>' + p + '</option>';
        }).join('') + '</select></td>' +
        '<td><input type="email" id="adm-email-' + idx + '" value="' + esc(u.Email || '') + '" placeholder="email@gmail.com" /></td>' +
        '<td><select id="adm-status-' + idx + '"><option value="AKTIF"' + (u.Status_Aktif === 'AKTIF' ? ' selected' : '') + '>AKTIF</option><option value="NONAKTIF"' + (u.Status_Aktif !== 'AKTIF' ? ' selected' : '') + '>NONAKTIF</option></select></td>' +
        '<td><button class="btn btn-primary btn-sm" data-save-user="' + idx + '" data-nip="' + esc(u.NIP) + '" data-jab="' + esc(u.Jabatan) + '">Simpan</button></td></tr>';
    }).join('');

    tbodyUsr.querySelectorAll('[data-save-user]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        const i = btn.dataset.saveUser;
        setLoadingBtn(btn, true, '...');
        try {
          const res = await window.BaporsAPI.call('admin.updateUser', {
            nip: btn.dataset.nip,
            jabatan: btn.dataset.jab,
            peran: $('adm-peran-' + i).value,
            email: $('adm-email-' + i).value.trim(),
            statusAktif: $('adm-status-' + i).value
          });
          toast(res.message || 'User diperbarui.', 'success');
          refreshBootData(false);
        } catch (err) {
          toast(err.message, 'error');
        } finally {
          setLoadingBtn(btn, false, 'Simpan');
        }
      });
    });
  }

  // ==========================================================================
  // MODAL FORM INPUT & AKSI SUBMIT
  // ==========================================================================
  function caborOptionsHtml(includeUmum) {
    const list = (STATE.boot && STATE.boot.daftarCabor) || DAFTAR_CABOR_FALLBACK;
    let html = includeUmum ? '<option value="Umum / Kas BAPORS">Umum / Kas BAPORS</option>' : '';
    list.forEach(function (c) { html += '<option value="' + esc(c) + '">' + esc(c) + '</option>'; });
    return html;
  }

  function openModalPemasukan() {
    openModal('Input Pemasukan RAB',
      '<form id="m-form-in">' +
      '<div class="form-group"><label>Tanggal</label><input type="date" id="in-tgl" required value="' + todayIso() + '" /></div>' +
      '<div class="form-group"><label>Sumber Pemasukan</label><select id="in-sumber">' +
      SUMBER_PEMASUKAN.map(function (s) { return '<option value="' + esc(s) + '">' + esc(s) + '</option>'; }).join('') +
      '</select></div>' +
      '<div class="form-group"><label>Cabor / Pos</label><select id="in-cabor">' + caborOptionsHtml(true) + '</select></div>' +
      '<div class="form-group"><label>Uraian</label><input type="text" id="in-uraian" required placeholder="Contoh: Iuran Anggota Bulan November 2026" /></div>' +
      '<div class="form-group"><label>Jumlah (Rp)</label><input type="number" id="in-jumlah" required min="1" step="1" /></div>' +
      '<button type="submit" class="btn btn-primary btn-block">Simpan Pemasukan</button></form>'
    );
    $('m-form-in').addEventListener('submit', async function (e) {
      e.preventDefault();
      const btn = e.target.querySelector('button[type="submit"]');
      setLoadingBtn(btn, true, 'Menyimpan...');
      try {
        const res = await window.BaporsAPI.call('rab.addPemasukan', {
          tanggal: $('in-tgl').value,
          sumber: $('in-sumber').value,
          cabor: $('in-cabor').value,
          uraian: $('in-uraian').value.trim(),
          jumlah: Number($('in-jumlah').value)
        });
        toast(res.message, 'success');
        closeModal();
        refreshBootData(false);
      } catch (err) {
        toast(err.message, 'error');
        setLoadingBtn(btn, false);
      }
    });
  }

  function openModalRencana() {
    openModal('Tambah Rencana Anggaran Cabor',
      '<form id="m-form-rnc">' +
      '<div class="form-row-2"><div class="form-group"><label>Tahun</label><input type="number" id="rnc-tahun" required value="2026" /></div>' +
      '<div class="form-group"><label>Cabor</label><select id="rnc-cabor">' + caborOptionsHtml(false) + '</select></div></div>' +
      '<div class="form-group"><label>Uraian Rencana</label><input type="text" id="rnc-uraian" required placeholder="Contoh: Sewa Lapangan & Shuttlecock Q4" /></div>' +
      '<div class="form-group"><label>Anggaran (Rp)</label><input type="number" id="rnc-jumlah" required min="1" /></div>' +
      '<button type="submit" class="btn btn-primary btn-block">Simpan Rencana</button></form>'
    );
    $('m-form-rnc').addEventListener('submit', async function (e) {
      e.preventDefault();
      const btn = e.target.querySelector('button[type="submit"]');
      setLoadingBtn(btn, true, 'Menyimpan...');
      try {
        const res = await window.BaporsAPI.call('rencana.save', {
          tahun: Number($('rnc-tahun').value),
          cabor: $('rnc-cabor').value,
          uraian: $('rnc-uraian').value.trim(),
          jumlah: Number($('rnc-jumlah').value),
          status: 'Direncanakan'
        });
        toast(res.message, 'success');
        closeModal();
        refreshBootData(false);
      } catch (err) {
        toast(err.message, 'error');
        setLoadingBtn(btn, false);
      }
    });
  }

  function openModalPermintaan() {
    openModal('Ajukan Permintaan Dana Kegiatan',
      '<form id="m-form-pd">' +
      '<div class="form-row-2"><div class="form-group"><label>Tanggal</label><input type="date" id="pd-tgl" required value="' + todayIso() + '" /></div>' +
      '<div class="form-group"><label>Cabor</label><select id="pd-cabor">' + caborOptionsHtml(false) + '</select></div></div>' +
      '<div class="form-group"><label>Uraian Keperluan</label><input type="text" id="pd-uraian" required placeholder="Contoh: Konsumsi Latihan Rutin" /></div>' +
      '<div class="form-group"><label>Jumlah Dana (Rp)</label><input type="number" id="pd-jumlah" required min="1" /></div>' +
      '<button type="submit" class="btn btn-primary btn-block">Kirim ke Bendahara</button></form>'
    );
    $('m-form-pd').addEventListener('submit', async function (e) {
      e.preventDefault();
      const btn = e.target.querySelector('button[type="submit"]');
      setLoadingBtn(btn, true, 'Mengirim...');
      try {
        const res = await window.BaporsAPI.call('permintaan.create', {
          tanggal: $('pd-tgl').value,
          cabor: $('pd-cabor').value,
          uraian: $('pd-uraian').value.trim(),
          jumlah: Number($('pd-jumlah').value)
        });
        toast(res.message, 'success');
        closeModal();
        refreshBootData(false);
      } catch (err) {
        toast(err.message, 'error');
        setLoadingBtn(btn, false);
      }
    });
  }

  function openModalDecide(id, keputusan) {
    const wajib = keputusan === 'Ditolak';
    openModal(keputusan === 'Disetujui' ? 'Setujui Permintaan Dana' : 'Tolak Permintaan Dana',
      '<form id="m-form-dec">' +
      '<p class="text-muted">ID Permintaan: <strong>' + esc(id) + '</strong></p>' +
      '<div class="form-group mt-8"><label>Catatan Bendahara ' + (wajib ? '(Wajib)' : '(Opsional)') + '</label>' +
      '<textarea id="dec-catatan" rows="3" ' + (wajib ? 'required' : '') + ' placeholder="Masukkan catatan..."></textarea></div>' +
      '<button type="submit" class="btn ' + (wajib ? 'btn-danger' : 'btn-success') + ' btn-block">Konfirmasi ' + keputusan + '</button></form>'
    );
    $('m-form-dec').addEventListener('submit', async function (e) {
      e.preventDefault();
      const btn = e.target.querySelector('button[type="submit"]');
      setLoadingBtn(btn, true, 'Memproses...');
      try {
        const res = await window.BaporsAPI.call('permintaan.decide', {
          id: id,
          keputusan: keputusan,
          catatan: $('dec-catatan').value.trim()
        });
        toast(res.message, 'success');
        closeModal();
        refreshBootData(false);
      } catch (err) {
        toast(err.message, 'error');
        setLoadingBtn(btn, false);
      }
    });
  }

  function openModalKegiatan() {
    openModal('Catat Realisasi Kegiatan',
      '<form id="m-form-keg">' +
      '<div class="form-row-2"><div class="form-group"><label>Tanggal</label><input type="date" id="keg-tgl" required value="' + todayIso() + '" /></div>' +
      '<div class="form-group"><label>Cabor</label><select id="keg-cabor">' + caborOptionsHtml(false) + '</select></div></div>' +
      '<div class="form-group"><label>Nama Kegiatan</label><input type="text" id="keg-nama" required /></div>' +
      '<div class="form-row-2"><div class="form-group"><label>Lokasi</label><input type="text" id="keg-lokasi" /></div>' +
      '<div class="form-group"><label>Peserta</label><input type="text" id="keg-peserta" placeholder="Contoh: 18 Pegawai" /></div></div>' +
      '<div class="form-group"><label>Realisasi Biaya (Rp)</label><input type="number" id="keg-biaya" min="0" value="0" /></div>' +
      '<div class="form-group"><label>Unggah Bukti / Kuitansi (Opsional, maks 5 MB)</label><input type="file" id="keg-file" accept="image/*,.pdf" /></div>' +
      '<button type="submit" class="btn btn-primary btn-block">Simpan Kegiatan</button></form>'
    );
    $('m-form-keg').addEventListener('submit', async function (e) {
      e.preventDefault();
      const btn = e.target.querySelector('button[type="submit"]');
      setLoadingBtn(btn, true, 'Mengunggah...');
      try {
        const payload = {
          tanggal: $('keg-tgl').value,
          cabor: $('keg-cabor').value,
          namaKegiatan: $('keg-nama').value.trim(),
          lokasi: $('keg-lokasi').value.trim(),
          peserta: $('keg-peserta').value.trim(),
          realisasiBiaya: Number($('keg-biaya').value || 0)
        };
        const fileInput = $('keg-file');
        if (fileInput.files && fileInput.files[0]) {
          const f = fileInput.files[0];
          if (f.size > 5 * 1024 * 1024) throw new Error('Ukuran file maksimal 5 MB.');
          payload.fileName = f.name;
          payload.fileMime = f.type || 'application/octet-stream';
          payload.fileBase64 = await readFileBase64(f);
        }
        const res = await window.BaporsAPI.call('kegiatan.create', payload);
        toast(res.message, 'success');
        closeModal();
        refreshBootData(false);
      } catch (err) {
        toast(err.message, 'error');
        setLoadingBtn(btn, false);
      }
    });
  }

  function readFileBase64(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error('Gagal membaca berkas.')); };
      reader.readAsDataURL(file);
    });
  }

  async function decideRequestUser(id, keputusan) {
    const peran = keputusan === 'Disetujui' ? (prompt('Tetapkan Peran (Pengurus / Bendahara / User Lainnya):', 'Pengurus') || 'User Lainnya') : '';
    const catatan = prompt('Catatan Admin (opsional):', '') || '';
    try {
      const res = await window.BaporsAPI.call('admin.decideUser', { id: id, keputusan: keputusan, peran: peran, catatan: catatan });
      toast(res.message, 'success');
      refreshBootData(false);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function runMigrasi(dryRun) {
    const src = $('migrasi-source').value.trim();
    if (!src) return toast('Masukkan URL atau ID spreadsheet sumber.', 'warning');
    const out = $('migrasi-output');
    out.classList.remove('hidden');
    out.textContent = dryRun ? 'Memindai spreadsheet sumber (Dry-Run)...' : 'Menjalankan migrasi data...';
    try {
      const res = await window.BaporsAPI.call('migrasi.run', { sourceIdOrUrl: src, dryRun: dryRun });
      out.textContent = JSON.stringify(res.data, null, 2);
      if (dryRun) {
        $('btn-migrasi-exec').disabled = false;
        toast('Simulasi Dry-Run selesai. Periksa hasil lalu klik Eksekusi Migrasi.', 'info');
      } else {
        $('btn-migrasi-exec').disabled = true;
        toast('Migrasi selesai dan cache diperbarui.', 'success');
        refreshBootData(false);
      }
    } catch (err) {
      out.textContent = 'ERROR: ' + err.message;
      toast(err.message, 'error');
    }
  }

  // ==========================================================================
  // EKSPOR LAPORAN EXCEL & PDF
  // ==========================================================================
  function exportTableExcel(key) {
    const tbl = $('table-' + key);
    if (!tbl || typeof XLSX === 'undefined') return toast('Library Excel belum siap.', 'warning');
    const wb = XLSX.utils.table_to_book(tbl, { sheet: key });
    XLSX.writeFile(wb, 'BAPORS_' + key + '_' + todayIso() + '.xlsx');
  }

  function exportTablePdf(key) {
    const tbl = $('table-' + key);
    if (!tbl || !window.jspdf) return toast('Library PDF belum siap.', 'warning');
    const doc = new window.jspdf.jsPDF({ orientation: 'landscape' });
    doc.text('BAPORS Bea Cukai Halim — ' + key.toUpperCase(), 14, 14);
    doc.autoTable({ html: tbl, startY: 20, styles: { fontSize: 8 } });
    doc.save('BAPORS_' + key + '_' + todayIso() + '.pdf');
  }
})();