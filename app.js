const supabaseClient = window.supabase.createClient(
  SUPABASE_CONFIG.URL,
  SUPABASE_CONFIG.KEY
);

// Metadata Deskripsi & Ikon Tiap Bucket
const BUCKET_META = {
  "bucket-akademik": { desc: "Penyimpanan data mahasiswa", icon: "🎓" },
  "bucket-dosen": { desc: "Penyimpanan data dosen", icon: "👨‍🏫" },
  "bucket-materi": { desc: "Penyimpanan materi perkuliahan", icon: "📚" },
  "bucket-administrasi": { desc: "Dokumen administrasi", icon: "🗂️" },
  "bucket-arsip": { desc: "Penyimpanan arsip akademik", icon: "🏛️" }
};

let buckets = [];
let bucketDetails = {};
let globalAllFiles = [];
let currentBucket = null;
let currentPath = "";
let modalMode = "bucket";

// DOM Elements
const viewOverview = document.getElementById("view-overview");
const viewExplorer = document.getElementById("view-explorer");
const navOverviewBtn = document.getElementById("nav-overview");
const pageKickerEl = document.getElementById("page-kicker");
const pageTitleEl = document.getElementById("page-title");
const bucketListEl = document.getElementById("bucket-list");
const bucketCardsGridEl = document.getElementById("bucket-cards-grid");
const totalStorageInfoEl = document.getElementById("total-storage-info");
const statBucketsEl = document.getElementById("stat-buckets");
const statFoldersEl = document.getElementById("stat-folders");
const statFilesEl = document.getElementById("stat-files");

const breadcrumbEl = document.getElementById("breadcrumb");
const explorerActionsEl = document.getElementById("explorer-actions");
const dropZoneEl = document.getElementById("drop-zone");
const dropZoneTextEl = document.getElementById("drop-zone-text");
const explorerContentEl = document.getElementById("explorer-content");
const searchInputEl = document.getElementById("search-input");
const statusBannerEl = document.getElementById("status-banner");
const fileInputEl = document.getElementById("file-input");

// Modal DOM
const modalOverlayEl = document.getElementById("modal-overlay");
const modalTitleEl = document.getElementById("modal-title");
const modalDescEl = document.getElementById("modal-desc");
const modalInputEl = document.getElementById("modal-input");

function formatBytes(bytes) {
  if (!bytes || bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}

function showStatus(msg, isError = false) {
  if (!statusBannerEl) return;
  statusBannerEl.textContent = msg;
  statusBannerEl.className = isError ? "status-toast error" : "status-toast";
  setTimeout(() => statusBannerEl.classList.add("hidden"), 4000);
}

// Rekursif ambil seluruh file & folder di dalam bucket
async function scanBucketRecursive(bucketName, prefix) {
  let items = [];
  const { data, error } = await supabaseClient.storage
    .from(bucketName)
    .list(prefix, { limit: 100 });

  if (error || !data) return items;

  for (const item of data) {
    const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
    if (item.id === null) {
      items.push({ ...item, bucketName, fullPath, isFolder: true });
      const children = await scanBucketRecursive(bucketName, fullPath);
      items = items.concat(children);
    } else {
      items.push({ ...item, bucketName, fullPath, isFolder: false });
    }
  }
  return items;
}

// Muat Semua Data Cloud
window.refreshAll = async function (isManual = false) {
  const btnRefresh = document.getElementById("btn-refresh");
  if (btnRefresh) {
    btnRefresh.disabled = true;
    btnRefresh.textContent = "⏳";
  }

  try {
    const { data, error } = await supabaseClient.storage.listBuckets();
    if (error) {
      showStatus("Gagal memuat data Supabase: " + error.message, true);
      return;
    }

    buckets = data || [];
    bucketDetails = {};
    globalAllFiles = [];

    let totalFolders = 0;
    let totalFiles = 0;
    let totalSize = 0;

    for (const b of buckets) {
      const scanned = await scanBucketRecursive(b.name, "");
      const folders = scanned.filter((i) => i.isFolder);
      const files = scanned.filter((i) => !i.isFolder && !i.name.endsWith(".keep"));
      const size = files.reduce((sum, f) => sum + (f.metadata?.size || 0), 0);

      bucketDetails[b.name] = {
        foldersCount: folders.length,
        filesCount: files.length,
        totalSize: size
      };

      totalFolders += folders.length;
      totalFiles += files.length;
      totalSize += size;
      globalAllFiles = globalAllFiles.concat(files);
    }

    statBucketsEl.textContent = buckets.length;
    statFoldersEl.textContent = totalFolders;
    statFilesEl.textContent = totalFiles;
    totalStorageInfoEl.textContent = `Terpakai: ${formatBytes(totalSize)} (${buckets.length} bucket)`;

    renderSidebarBuckets();
    renderOverviewCards();

    if (currentBucket) {
      await loadFolderContents();
    }

    if (isManual) {
      showStatus("Data cloud berhasil disinkronkan!");
    }
  } finally {
    if (btnRefresh) {
      btnRefresh.disabled = false;
      btnRefresh.textContent = "↻";
    }
  }
};

function renderSidebarBuckets() {
  bucketListEl.innerHTML = "";
  buckets.forEach((b) => {
    const meta = BUCKET_META[b.name] || { icon: "📦" };
    const stat = bucketDetails[b.name] || { filesCount: 0 };
    const li = document.createElement("li");
    li.className = "bucket-nav-item" + (currentBucket === b.name ? " active" : "");
    li.innerHTML = `
      <div class="bucket-nav-left">
        <span>${meta.icon}</span>
        <span>${b.name}</span>
      </div>
      <span class="bucket-badge-count">${stat.filesCount}</span>
    `;
    li.onclick = () => selectBucket(b.name);
    bucketListEl.appendChild(li);
  });
}

function renderOverviewCards() {
  bucketCardsGridEl.innerHTML = "";
  buckets.forEach((b) => {
    const meta = BUCKET_META[b.name] || {
      desc: "Penyimpanan objek cloud",
      icon: "📦"
    };
    const stat = bucketDetails[b.name] || {
      foldersCount: 0,
      filesCount: 0,
      totalSize: 0
    };

    const card = document.createElement("div");
    card.className = "bucket-card";
    card.onclick = () => selectBucket(b.name);
    card.innerHTML = `
      <div>
        <div class="bucket-card-top">
          <div class="bucket-card-icon">${meta.icon}</div>
          <span class="bucket-size-pill">${formatBytes(stat.totalSize)}</span>
        </div>
        <div class="bucket-card-title">${b.name}</div>
        <div class="bucket-card-desc">${meta.desc}</div>
      </div>
      <div class="bucket-card-footer">
        <span>${stat.foldersCount} Folder • ${stat.filesCount} File</span>
        <span>Buka →</span>
      </div>
    `;
    bucketCardsGridEl.appendChild(card);
  });
}

// Kontrol Drawer Menu Mobile (HP)
window.openMobileMenu = function () {
  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("mobile-backdrop");
  if (sidebar) sidebar.classList.add("open");
  if (backdrop) backdrop.classList.remove("hidden");
};

window.closeMobileMenu = function () {
  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("mobile-backdrop");
  if (sidebar) sidebar.classList.remove("open");
  if (backdrop) backdrop.classList.add("hidden");
};

// Navigasi ke Dashboard Overview
window.showOverview = function () {
  closeMobileMenu();
  currentBucket = null;
  currentPath = "";
  searchInputEl.value = "";
  navOverviewBtn.classList.add("active");
  pageKickerEl.textContent = "ACADEMIC CLOUD PORTAL • UNPAM";
  pageTitleEl.textContent = "Dashboard Akademik";
  viewOverview.classList.remove("hidden");
  viewExplorer.classList.add("hidden");
  renderSidebarBuckets();
};

// Pilih & Masuk ke Bucket
window.selectBucket = async function (bucketName) {
  closeMobileMenu();
  currentBucket = bucketName;
  currentPath = "";
  searchInputEl.value = "";
  navOverviewBtn.classList.remove("active");
  pageKickerEl.textContent = "STORAGE BUCKET / EXPLORER";
  pageTitleEl.textContent = bucketName;

  viewOverview.classList.add("hidden");
  viewExplorer.classList.remove("hidden");
  explorerActionsEl.classList.remove("hidden");
  dropZoneEl.classList.remove("hidden");

  renderSidebarBuckets();
  await loadFolderContents();
};

// Muat Isi Folder
async function loadFolderContents() {
  if (!currentBucket) return;

  updateBreadcrumb();
  const displayPath = currentPath ? `${currentBucket}/${currentPath}/` : `${currentBucket}/`;
  dropZoneTextEl.innerHTML = `Seret file ke sini untuk mengunggah ke <strong>${displayPath}</strong>`;

  const { data, error } = await supabaseClient.storage
    .from(currentBucket)
    .list(currentPath, { limit: 100, sortBy: { column: "name", order: "asc" } });

  if (error) {
    showStatus("Gagal memuat folder: " + error.message, true);
    return;
  }

  const items = (data || []).filter((item) => item.name !== ".keep");
  renderExplorerTable(items, false);
}

function renderExplorerTable(items, isGlobalSearch) {
  if (!items || items.length === 0) {
    explorerContentEl.innerHTML = `
      <div class="empty-state">
        ${
          isGlobalSearch
            ? "Tidak ditemukan dokumen yang cocok dengan kata kunci pencarian."
            : "Folder ini masih kosong. Klik <strong>Unggah file</strong> atau <strong>Folder baru</strong>."
        }
      </div>
    `;
    return;
  }

  let rows = "";
  items.forEach((item) => {
    const isFolder = item.id === null || item.isFolder;
    const bName = item.bucketName || currentBucket;
    const itemPath = item.fullPath || (currentPath ? `${currentPath}/${item.name}` : item.name);
    const sizeText = isFolder ? "-" : formatBytes(item.metadata?.size || 0);
    const typeText = isFolder ? "Folder" : item.name.split(".").pop().toUpperCase();
    const locBadge = isGlobalSearch
      ? `<div style="font-size:11px;color:#64748b;margin-top:2px;">Lokasi: ${bName}/${itemPath}</div>`
      : "";

    if (isFolder) {
      rows += `
        <tr>
          <td>
            <span class="folder-link" onclick="openFolder('${itemPath}')">📁 ${item.name}</span>
          </td>
          <td>${typeText}</td>
          <td>${sizeText}</td>
          <td>
            <div class="action-links">
              <button class="link-btn" onclick="openFolder('${itemPath}')">Buka</button>
              <button class="link-btn delete" onclick="deleteFolder('${itemPath}')">Hapus</button>
            </div>
          </td>
        </tr>
      `;
    } else {
      const { data: pub } = supabaseClient.storage.from(bName).getPublicUrl(itemPath);
      rows += `
        <tr>
          <td>
            <div style="font-weight:600;color:#0f172a;">📄 ${item.name}</div>
            ${locBadge}
          </td>
          <td><span style="background:#f1f5f9;padding:3px 8px;border-radius:6px;font-size:11px;font-weight:700;">${typeText}</span></td>
          <td>${sizeText}</td>
          <td>
            <div class="action-links">
              <a href="${pub.publicUrl}" target="_blank" class="link-btn">Lihat / Unduh</a>
              <button class="link-btn delete" onclick="deleteFile('${bName}', '${itemPath}')">Hapus</button>
            </div>
          </td>
        </tr>
      `;
    }
  });

  explorerContentEl.innerHTML = `
    <table class="item-table">
      <thead>
        <tr>
          <th>Nama Dokumen / Folder</th>
          <th>Tipe</th>
          <th>Ukuran</th>
          <th>Aksi</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

function updateBreadcrumb() {
  let html = `<span class="crumb-link" onclick="showOverview()">Overview</span> <span>/</span> <span class="crumb-link" onclick="openFolder('')">${currentBucket}</span>`;
  if (currentPath) {
    const parts = currentPath.split("/");
    let accum = "";
    parts.forEach((p) => {
      accum = accum ? `${accum}/${p}` : p;
      const target = accum;
      html += ` <span>/</span> <span class="crumb-link" onclick="openFolder('${target}')">${p}</span>`;
    });
  }
  breadcrumbEl.innerHTML = html;
}

window.openFolder = async function (path) {
  currentPath = path;
  searchInputEl.value = "";
  await loadFolderContents();
};

// Modal Buat Bucket / Folder
function openBucketModal() {
  closeMobileMenu();
  modalMode = "bucket";
  modalTitleEl.textContent = "Buat Bucket Storage Baru";
  modalDescEl.textContent = "Gunakan huruf kecil & tanda hubung (contoh: bucket-akademik)";
  modalInputEl.value = "";
  modalOverlayEl.classList.remove("hidden");
  modalInputEl.focus();
}

document.getElementById("btn-sidebar-buat").onclick = openBucketModal;
document.getElementById("btn-hero-buat").onclick = openBucketModal;

document.getElementById("btn-folder-baru").onclick = () => {
  if (!currentBucket) return;
  modalMode = "folder";
  modalTitleEl.textContent = "Buat Folder Baru";
  modalDescEl.textContent = "Contoh: Data_Mahasiswa, RPS, Materi_Pengajaran";
  modalInputEl.value = "";
  modalOverlayEl.classList.remove("hidden");
  modalInputEl.focus();
};

document.getElementById("btn-modal-cancel").onclick = () =>
  modalOverlayEl.classList.add("hidden");

document.getElementById("btn-modal-confirm").onclick = async () => {
  const val = modalInputEl.value.trim();
  if (!val) return;
  modalOverlayEl.classList.add("hidden");

  if (modalMode === "bucket") {
    const clean = val.toLowerCase().replace(/[^a-z0-9-]/g, "-");
    const { error } = await supabaseClient.storage.createBucket(clean, { public: true });
    if (error) return showStatus("Gagal membuat bucket: " + error.message, true);
    showStatus(`Bucket "${clean}" berhasil dibuat!`);
    await refreshAll(false);
    selectBucket(clean);
  } else {
    const clean = val.replace(/[^a-zA-Z0-9_-]/g, "_");
    const keepPath = currentPath ? `${currentPath}/${clean}/.keep` : `${clean}/.keep`;
    const { error } = await supabaseClient.storage
      .from(currentBucket)
      .upload(keepPath, new Blob(["folder"], { type: "text/plain" }), { upsert: true });
    if (error) return showStatus("Gagal membuat folder: " + error.message, true);
    showStatus(`Folder "${clean}" berhasil dibuat!`);
    await refreshAll(false);
  }
};

// Tombol Auto-Setup 5 Bucket & Folder Standar
document.getElementById("btn-auto-setup").onclick = async () => {
  showStatus("Memeriksa & menyiapkan 5 bucket beserta struktur folder standar...");
  const standardStructure = {
    "bucket-akademik": ["Data_Mahasiswa", "Data_Nilai", "Kartu_Rencana_Studi", "Transkrip_Nilai"],
    "bucket-dosen": ["Data_Dosen", "RPS", "Materi_Pengajaran"],
    "bucket-materi": ["Cloud_Computing", "Modul_Praktikum"],
    "bucket-administrasi": ["Surat_Keterangan", "Jadwal_Kuliah"],
    "bucket-arsip": ["Arsip_2025", "Arsip_2026"]
  };

  for (const [bName, folders] of Object.entries(standardStructure)) {
    if (!buckets.some((b) => b.name === bName)) {
      await supabaseClient.storage.createBucket(bName, { public: true });
    }
    for (const fName of folders) {
      await supabaseClient.storage
        .from(bName)
        .upload(`${fName}/.keep`, new Blob(["folder"], { type: "text/plain" }), { upsert: true });
    }
  }
  showStatus("Seluruh 5 Bucket & Folder standar siap digunakan!");
  await refreshAll(false);
};

// Upload File
document.getElementById("btn-unggah-file").onclick = () => fileInputEl.click();
fileInputEl.onchange = async (e) => {
  if (e.target.files.length > 0) {
    await uploadFiles(e.target.files);
    fileInputEl.value = "";
  }
};

dropZoneEl.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropZoneEl.classList.add("dragover");
});
dropZoneEl.addEventListener("dragleave", () => dropZoneEl.classList.remove("dragover"));
dropZoneEl.addEventListener("drop", async (e) => {
  e.preventDefault();
  dropZoneEl.classList.remove("dragover");
  if (e.dataTransfer.files.length > 0) await uploadFiles(e.dataTransfer.files);
});

async function uploadFiles(files) {
  if (!currentBucket) return;
  showStatus(`Mengunggah ${files.length} dokumen ke cloud...`);
  for (const file of files) {
    const safeName = file.name.replace(/\s+/g, "_");
    const path = currentPath ? `${currentPath}/${safeName}` : safeName;
    const { error } = await supabaseClient.storage
      .from(currentBucket)
      .upload(path, file, { upsert: true });
    if (error) return showStatus(`Gagal unggah ${file.name}: ${error.message}`, true);
  }
  showStatus("Dokumen berhasil diunggah ke Supabase Cloud!");
  await refreshAll(false);
}

// Hapus File, Folder, Bucket
window.deleteFile = async function (bName, filePath) {
  if (!confirm(`Hapus dokumen "${filePath}"?`)) return;
  const { error } = await supabaseClient.storage.from(bName).remove([filePath]);
  if (error) return showStatus("Gagal hapus: " + error.message, true);
  showStatus("Dokumen berhasil dihapus.");
  await refreshAll(false);
};

window.deleteFolder = async function (folderPath) {
  if (!confirm(`Hapus folder "${folderPath}" beserta isinya?`)) return;
  const scanned = await scanBucketRecursive(currentBucket, folderPath);
  const paths = scanned.filter((i) => !i.isFolder).map((i) => i.fullPath);
  if (paths.length > 0) await supabaseClient.storage.from(currentBucket).remove(paths);
  showStatus("Folder berhasil dihapus.");
  await refreshAll(false);
};

document.getElementById("btn-hapus-bucket").onclick = async () => {
  if (!currentBucket) return;
  if (!confirm(`Hapus bucket "${currentBucket}" beserta semua isinya?`)) return;
  await supabaseClient.storage.emptyBucket(currentBucket);
  const { error } = await supabaseClient.storage.deleteBucket(currentBucket);
  if (error) return showStatus("Gagal hapus bucket: " + error.message, true);
  showStatus(`Bucket "${currentBucket}" berhasil dihapus.`);
  showOverview();
  await refreshAll(false);
};

// Pencarian Global Real-Time
searchInputEl.addEventListener("input", (e) => {
  const kw = e.target.value.trim().toLowerCase();
  if (!kw) {
    if (currentBucket) loadFolderContents();
    else showOverview();
    return;
  }

  navOverviewBtn.classList.remove("active");
  pageKickerEl.textContent = "GLOBAL SEARCH / CLOUD INDEX";
  pageTitleEl.textContent = `Hasil Pencarian: "${e.target.value}"`;
  viewOverview.classList.add("hidden");
  viewExplorer.classList.remove("hidden");
  explorerActionsEl.classList.add("hidden");
  dropZoneEl.classList.add("hidden");
  breadcrumbEl.innerHTML = `<span class="crumb-link" onclick="showOverview()">← Kembali ke Dashboard Overview</span>`;

  const matches = globalAllFiles.filter((f) => f.name.toLowerCase().includes(kw));
  renderExplorerTable(matches, true);
});

// Event listener tombol Refresh
const btnRefreshEl = document.getElementById("btn-refresh");
if (btnRefreshEl) {
  btnRefreshEl.addEventListener("click", () => refreshAll(true));
}

// Inisialisasi awal
refreshAll(false);
