/*
  ===== Simulated file system =====
  Files are metadata only (name, size, type, timestamps) — uploading never
  touches real bytes, it just reads File.name / File.size off whatever was
  picked or dropped. Everything lives in localStorage, scoped per user.
*/

// CLONE: auth guard removed — no real session needed
const currentUser = getCurrentUser() || { email: "demo@dropbox.com", name: "Demo User" };

const FILES_KEY = `dbclone_files_${currentUser?.email}`;
const PROGRESS_KEY = `dbclone_progress_${currentUser?.email}`;
const STORAGE_CAP_BYTES = 2 * 1024 * 1024 * 1024;

let state = {
  view: "all",       // 'all' | 'photos' | 'shared' | 'requests' | 'trash'
  starredTab: false,  // 'Starred' tab within the All files view
  folderId: null,
  selected: new Set(),
  mode: "grid",
  query: "",
};

function uid() { return Math.random().toString(36).slice(2, 10); }
function getFiles() { return JSON.parse(localStorage.getItem(FILES_KEY) || "[]"); }
function saveFiles(files) { localStorage.setItem(FILES_KEY, JSON.stringify(files)); }

// ---------- DOM ----------
const grid = document.getElementById("file-grid");
const dropzone = document.getElementById("dropzone");
const emptyGeneric = document.getElementById("empty-generic");
const pageTitle = document.getElementById("page-title");
const backBtn = document.getElementById("back-btn");
const tabsRow = document.querySelector(".tabs-row");
const selectionBar = document.getElementById("selection-bar");
const selectionCount = document.getElementById("selection-count");
const toastEl = document.getElementById("toast");

const ICONS = { folder: "📁", pdf: "📕", doc: "📘", image: "🖼️", sheet: "📗", text: "📄", default: "📄" };
function iconFor(node) { return node.type === "folder" ? ICONS.folder : (ICONS[node.mime] || ICONS.default); }

function mimeFromName(name) {
  const ext = name.split(".").pop().toLowerCase();
  if (["jpg", "jpeg", "png", "gif", "webp", "heic"].includes(ext)) return "image";
  if (ext === "pdf") return "pdf";
  if (["doc", "docx"].includes(ext)) return "doc";
  if (["xls", "xlsx", "csv"].includes(ext)) return "sheet";
  if (["txt", "md"].includes(ext)) return "text";
  return "default";
}

function formatBytes(bytes) {
  if (!bytes) return "0 KB";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0, val = bytes;
  while (val >= 1024 && i < units.length - 1) { val /= 1024; i++; }
  return `${val.toFixed(val < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
}
function formatDate(ts) { return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); }

function toast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (toastEl.hidden = true), 2200);
}
function demoToast() { toast("This is a demo — nothing real happens here."); }

// ---------- render ----------
function render() {
  const files = getFiles();
  updateChrome(files);

  let visible = [];
  let showDropzoneOption = false;

  if (state.query.trim()) {
    const q = state.query.trim().toLowerCase();
    visible = files.filter(f => !f.trashed && f.name.toLowerCase().includes(q));
    pageTitle.textContent = `Results for "${state.query.trim()}"`;
    backBtn.hidden = true;
    tabsRow.style.display = "none";
  } else if (state.view === "trash") {
    visible = files.filter(f => f.trashed);
    pageTitle.textContent = "Deleted files";
    backBtn.hidden = true;
    tabsRow.style.display = "none";
  } else if (state.view === "photos") {
    visible = files.filter(f => !f.trashed && f.mime === "image");
    pageTitle.textContent = "Photos";
    backBtn.hidden = true;
    tabsRow.style.display = "none";
  } else if (state.view === "shared") {
    visible = [];
    pageTitle.textContent = "Shared";
    backBtn.hidden = true;
    tabsRow.style.display = "none";
  } else if (state.view === "requests") {
    visible = [];
    pageTitle.textContent = "File requests";
    backBtn.hidden = true;
    tabsRow.style.display = "none";
  } else if (state.starredTab) {
    visible = files.filter(f => !f.trashed && f.starred);
    pageTitle.textContent = "All files";
    backBtn.hidden = true;
    tabsRow.style.display = "flex";
    showDropzoneOption = false;
  } else {
    visible = files.filter(f => f.parentId === state.folderId && !f.trashed);
    const folder = files.find(f => f.id === state.folderId);
    pageTitle.textContent = folder ? folder.name : "All files";
    backBtn.hidden = !folder;
    tabsRow.style.display = "flex";
    showDropzoneOption = true;
  }

  visible.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "folder" ? -1 : 1));

  renderContent(visible, showDropzoneOption, files);
  renderSelection();
  renderQuickAccess(files);
  renderGetStarted(files);
}

function updateChrome(files) {
  document.getElementById("tab-recents").classList.toggle("active", !state.starredTab);
  document.getElementById("tab-starred").classList.toggle("active", state.starredTab);
  document.querySelectorAll(".side-item").forEach(b => b.classList.toggle("active", b.dataset.view === state.view));
}

function renderContent(items, allowDropzone, allFiles) {
  const hasNothingToShow = items.length === 0;

  if (hasNothingToShow && allowDropzone) {
    dropzone.hidden = false;
    grid.hidden = true;
    emptyGeneric.hidden = true;
    return;
  }

  dropzone.hidden = true;

  if (hasNothingToShow) {
    grid.hidden = true;
    emptyGeneric.hidden = false;
    emptyGeneric.textContent = state.view === "trash" ? "Trash is empty."
      : state.view === "shared" ? "You haven't shared anything yet."
      : state.view === "requests" ? "You haven't requested any files yet."
      : state.view === "photos" ? "No photos yet — upload some images to see them here."
      : state.starredTab ? "Nothing starred yet. Select a file and hit Star to pin it here."
      : "Nothing here.";
    return;
  }

  emptyGeneric.hidden = true;
  grid.hidden = false;
  grid.classList.toggle("list-mode", state.mode === "list");
  grid.innerHTML = "";

  items.forEach(node => {
    const card = document.createElement("div");
    card.className = "file-card" + (state.selected.has(node.id) ? " selected" : "");

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "file-checkbox";
    checkbox.checked = state.selected.has(node.id);
    checkbox.addEventListener("click", (e) => { e.stopPropagation(); toggleSelect(node.id); });

    const icon = document.createElement("div");
    icon.className = "file-icon";
    icon.textContent = iconFor(node);

    const meta = document.createElement("div");
    meta.className = "file-meta";
    const name = document.createElement("div");
    name.className = "file-name";
    name.textContent = node.name;
    const sub = document.createElement("div");
    sub.className = "file-sub";
    sub.textContent = node.type === "folder" ? formatDate(node.modified) : `${formatBytes(node.size)} · ${formatDate(node.modified)}`;
    meta.appendChild(name);
    meta.appendChild(sub);

    card.appendChild(checkbox);
    card.appendChild(icon);
    card.appendChild(meta);

    if (node.starred) {
      const star = document.createElement("span");
      star.className = "star-flag";
      star.textContent = "★";
      card.appendChild(star);
    }

    card.addEventListener("click", () => {
      if (node.type === "folder" && state.view === "all" && !state.starredTab) {
        state.folderId = node.id;
        state.selected.clear();
        render();
      } else {
        toggleSelect(node.id);
      }
    });

    grid.appendChild(card);
  });
}

function renderSelection() {
  const n = state.selected.size;
  selectionBar.classList.toggle("visible", n > 0);
  selectionCount.textContent = `${n} selected`;

  const starBtn = document.getElementById("action-star");
  const renameBtn = document.getElementById("action-rename");
  const deleteBtn = document.getElementById("action-delete");

  if (state.view === "trash") {
    starBtn.textContent = "Restore";
    renameBtn.hidden = true;
    deleteBtn.textContent = "Delete forever";
  } else {
    starBtn.textContent = "Star";
    renameBtn.hidden = false;
    deleteBtn.textContent = "Delete";
  }
}

function renderQuickAccess(files) {
  const starredBody = document.getElementById("starred-body");
  const starred = files.filter(f => !f.trashed && f.starred);
  starredBody.innerHTML = starred.length
    ? starred.map(f => `<div class="qa-file" data-id="${f.id}"><span>${iconFor(f)}</span><span>${escapeHtml(f.name)}</span></div>`).join("")
    : `<p class="hint-text">Nothing starred yet.</p>`;

  starredBody.querySelectorAll(".qa-file").forEach(el => {
    el.addEventListener("click", () => {
      const node = files.find(f => f.id === el.dataset.id);
      if (!node) return;
      state.view = "all";
      state.starredTab = false;
      state.query = "";
      document.getElementById("search-input").value = "";
      state.folderId = node.type === "folder" ? node.id : node.parentId;
      state.selected = new Set(node.type === "folder" ? [] : [node.id]);
      render();
    });
  });
}

function renderGetStarted(files) {
  const hasItems = files.some(f => !f.trashed);
  const hasStar = files.some(f => !f.trashed && f.starred);
  const pct = (hasItems ? 50 : 0) + (hasStar ? 50 : 0);
  document.getElementById("gs-pct").textContent = `${pct}%`;
}

function escapeHtml(s) {
  const d = document.createElement("div");
  d.textContent = s;
  return d.innerHTML;
}

function toggleSelect(id) {
  state.selected.has(id) ? state.selected.delete(id) : state.selected.add(id);
  render();
}

// ---------- mutations ----------
function addFolder(name) {
  const files = getFiles();
  files.push({ id: uid(), name: name || "Untitled folder", type: "folder", parentId: state.folderId, size: 0, starred: false, trashed: false, modified: Date.now() });
  saveFiles(files);
  render();
  toast("Folder created");
}

function addUploadedFiles(fileList) {
  const files = getFiles();
  Array.from(fileList).forEach(f => {
    files.push({ id: uid(), name: f.name, type: "file", mime: mimeFromName(f.name), parentId: state.folderId, size: f.size, starred: false, trashed: false, modified: Date.now() });
  });
  saveFiles(files);
  render();
  toast(`${fileList.length} file${fileList.length > 1 ? "s" : ""} uploaded`);
}

function applyToSelected(fn) {
  const files = getFiles();
  files.forEach(f => { if (state.selected.has(f.id)) fn(f); });
  saveFiles(files);
  state.selected.clear();
  render();
}

// ---------- sidebar / rail ----------
document.querySelectorAll(".side-item").forEach(btn => {
  btn.addEventListener("click", () => {
    state.view = btn.dataset.view;
    state.starredTab = false;
    state.folderId = null;
    state.selected.clear();
    state.query = "";
    document.getElementById("search-input").value = "";
    render();
  });
});

document.querySelectorAll('.rail-item[data-rail="all"]').forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".rail-item").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.view = "all"; state.starredTab = false; state.folderId = null; state.selected.clear();
    render();
  });
});
document.querySelector('.rail-item[data-rail="activity"]').addEventListener("click", () => toast("Activity feed isn't wired up in this demo."));
document.querySelector('.rail-item[data-rail="more"]').addEventListener("click", () => toast("Nothing more to see here — it's a demo."));
document.getElementById("rail-cast").addEventListener("click", demoToast);
document.getElementById("rail-help").addEventListener("click", demoToast);
document.getElementById("collapse-btn").addEventListener("click", () => {
  document.getElementById("sidebar").classList.toggle("collapsed-hidden");
  document.getElementById("sidebar").style.display =
    document.getElementById("sidebar").style.display === "none" ? "flex" : "none";
});

document.getElementById("back-btn").addEventListener("click", () => {
  const files = getFiles();
  const folder = files.find(f => f.id === state.folderId);
  state.folderId = folder ? folder.parentId : null;
  state.selected.clear();
  render();
});

document.getElementById("tab-recents").addEventListener("click", () => { state.starredTab = false; render(); });
document.getElementById("tab-starred").addEventListener("click", () => { state.starredTab = true; state.selected.clear(); render(); });

document.getElementById("settings-icon").addEventListener("click", demoToast);
document.getElementById("invite-btn").addEventListener("click", demoToast);
document.getElementById("upgrade-btn").addEventListener("click", () => toast("This is a demo — no real plans to upgrade to."));
document.getElementById("install-btn").addEventListener("click", demoToast);
document.getElementById("dz-gdrive").addEventListener("click", demoToast);
document.getElementById("dz-onedrive").addEventListener("click", demoToast);
document.getElementById("qa-add").addEventListener("click", () => toast("Pin folders here — demo only for now."));

// ---------- collapsibles ----------
document.querySelectorAll(".collapsible").forEach(btn => {
  btn.addEventListener("click", () => {
    btn.classList.toggle("open");
    document.getElementById(btn.dataset.target).classList.toggle("open");
  });
});

document.querySelector(".gs-row").addEventListener("click", () => {
  document.querySelector(".get-started-card").classList.toggle("collapsed");
  document.querySelector(".gs-sub").style.display =
    document.querySelector(".gs-sub").style.display === "none" ? "block" : "none";
});

// ---------- upload ----------
const fileInput = document.getElementById("file-input");
function openFilePicker() { fileInput.click(); }
document.getElementById("upload-btn").addEventListener("click", openFilePicker);
document.getElementById("dz-upload-link").addEventListener("click", openFilePicker);
fileInput.addEventListener("change", (e) => {
  if (e.target.files.length) addUploadedFiles(e.target.files);
  fileInput.value = "";
});

["dragenter", "dragover"].forEach(evt => document.addEventListener(evt, (e) => {
  e.preventDefault();
  if (state.view === "all" && !state.starredTab) dropzone.classList.add("drag-active");
}));
["dragleave", "drop"].forEach(evt => document.addEventListener(evt, (e) => {
  e.preventDefault();
  if (evt === "drop" && e.dataTransfer.files.length && state.view === "all" && !state.starredTab) addUploadedFiles(e.dataTransfer.files);
  dropzone.classList.remove("drag-active");
}));

// ---------- view toggle ----------
document.getElementById("view-grid").addEventListener("click", () => setMode("grid"));
document.getElementById("view-list").addEventListener("click", () => setMode("list"));
function setMode(mode) {
  state.mode = mode;
  document.getElementById("view-grid").classList.toggle("active", mode === "grid");
  document.getElementById("view-list").classList.toggle("active", mode === "list");
  render();
}

// ---------- search ----------
document.getElementById("search-input").addEventListener("input", (e) => { state.query = e.target.value; render(); });

// ---------- +New dropdown ----------
const newDropdown = document.getElementById("new-dropdown");
document.getElementById("new-btn").addEventListener("click", (e) => {
  e.stopPropagation();
  const r = e.currentTarget.getBoundingClientRect();
  newDropdown.style.top = `${r.bottom + 6}px`;
  newDropdown.style.left = `${r.left}px`;
  newDropdown.style.position = "fixed";
  newDropdown.hidden = !newDropdown.hidden;
});
document.addEventListener("click", () => { newDropdown.hidden = true; });
document.getElementById("dd-new-folder").addEventListener("click", () => openModal("New folder", "Untitled folder", addFolder));
document.getElementById("dd-upload").addEventListener("click", openFilePicker);

// ---------- new folder / rename modal ----------
const overlay = document.getElementById("modal-overlay");
const modalInput = document.getElementById("modal-input");
let modalConfirmCb = null;
document.getElementById("new-folder-btn").addEventListener("click", () => openModal("New folder", "Untitled folder", addFolder));
document.getElementById("dz-new-folder").addEventListener("click", () => openModal("New folder", "Untitled folder", addFolder));
document.getElementById("modal-cancel").addEventListener("click", closeModal);
document.getElementById("modal-confirm").addEventListener("click", () => { modalConfirmCb?.(modalInput.value.trim()); closeModal(); });
function openModal(title, placeholder, onConfirm) {
  document.getElementById("modal-title").textContent = title;
  modalInput.value = "";
  modalInput.placeholder = placeholder;
  modalConfirmCb = onConfirm;
  overlay.hidden = false;
  modalInput.focus();
}
function closeModal() { overlay.hidden = true; modalConfirmCb = null; }

// ---------- selection actions ----------
document.getElementById("action-star").addEventListener("click", () => {
  if (state.view === "trash") { applyToSelected(f => (f.trashed = false)); toast("Restored"); }
  else { applyToSelected(f => (f.starred = !f.starred)); toast("Updated"); }
});
document.getElementById("action-rename").addEventListener("click", () => {
  if (state.selected.size !== 1) { toast("Select exactly one item to rename"); return; }
  const files = getFiles();
  const target = files.find(f => state.selected.has(f.id));
  openModal("Rename", target.name, (val) => { if (!val) return; applyToSelected(f => (f.name = val)); toast("Renamed"); });
});
document.getElementById("action-delete").addEventListener("click", () => {
  if (state.view === "trash") {
    const files = getFiles().filter(f => !state.selected.has(f.id));
    saveFiles(files);
    state.selected.clear();
    render();
    toast("Deleted forever");
  } else {
    applyToSelected(f => (f.trashed = true));
    toast("Moved to trash");
  }
});

// ---------- init ----------
function initials(name) {
  const parts = (name || "You").trim().split(/\s+/);
  return parts.length > 1 ? (parts[0][0] + parts[1][0]).toUpperCase() : parts[0].slice(0, 2).toUpperCase();
}
const av = initials(currentUser?.name);
document.getElementById("user-avatar").textContent = av;
document.getElementById("user-avatar-2").textContent = av;

render();
