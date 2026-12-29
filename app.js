(() => {
  "use strict";

  const DB_NAME = "siamdeck-local";
  const DB_VERSION = 1;
  const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
  const mainView = document.getElementById("mainView");
  const modalRoot = document.getElementById("modalRoot");
  const toastEl = document.getElementById("toast");
  const restoreFile = document.getElementById("restoreFile");

  let db;
  let folders = [];
  let cards = [];
  let activeFolderId = null;
  let study = null;
  let searchTerm = "";
  let draft = null;
  let pendingImport = null;
  let deferredInstallPrompt = null;
  let toastTimer = null;

  const folderColors = [
    ["#edf1ff", "#4263eb"], ["#e9f7f1", "#16845b"],
    ["#fff2e6", "#c77718"], ["#f4edff", "#8755c7"],
    ["#e9f5fb", "#277da1"], ["#fff0f2", "#cf5264"]
  ];

  const icons = {
    folder: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H10l2 2h6.5A2.5 2.5 0 0 1 21 9.5v8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/></svg>',
    cards: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4" width="14" height="16" rx="2"/><path d="M8 8h8M8 12h5M3 7v13a1 1 0 0 0 1 1h12"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 1 4 17.5z"/><path d="M4 6h13M8 8h8M8 12h7"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m14 5 5 5M4 20l4.2-.9L19 8.3a2.1 2.1 0 0 0-3-3L5.2 16.1z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6M9 12h11"/></svg>',
    image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m21 15-5-5L5 20"/></svg>'
  };

  function uid() {
    return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() :
      "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
  }
  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[ch]));
  }
  function plural(n, word) { return `${n} ${word}${n === 1 ? "" : "s"}`; }
  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2600);
  }

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains("folders")) database.createObjectStore("folders", { keyPath: "id" });
        if (!database.objectStoreNames.contains("cards")) database.createObjectStore("cards", { keyPath: "id" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  function storeRequest(storeName, mode, method, value) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const request = value === undefined ? store[method]() : store[method](value);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async function getAll(storeName) { return (await storeRequest(storeName, "readonly", "getAll")) || []; }
  async function put(storeName, value) { return storeRequest(storeName, "readwrite", "put", value); }
  async function remove(storeName, key) { return storeRequest(storeName, "readwrite", "delete", key); }
  async function clearStore(storeName) { return storeRequest(storeName, "readwrite", "clear"); }

  async function refreshData() {
    [folders, cards] = await Promise.all([getAll("folders"), getAll("cards")]);
    folders.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    cards.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  }
  function folderCards(folderId) { return cards.filter(card => card.folderId === folderId); }
  function getActiveFolder() { return folders.find(folder => folder.id === activeFolderId); }

  function render() {
    if (study) renderStudy();
    else if (activeFolderId && getActiveFolder()) renderFolder();
    else { activeFolderId = null; renderHome(); }
    updateConnectionStatus();
  }

  function renderHome() {
    const totalCards = cards.length;
    mainView.innerHTML = `
      <section class="hero">
        <div>
          <div class="eyebrow">Your learning space</div>
          <h1>Keep what matters, close at hand.</h1>
          <p class="subtext">Create topic folders, add picture-and-text cards, and study anywhere.</p>
        </div>
        <button class="button button-primary" data-action="create-folder">${icons.plus} New folder</button>
      </section>
      <div class="section-heading">
        <div><h2>Your folders</h2><p class="subtext">${plural(folders.length, "folder")} · ${plural(totalCards, "flashcard")}</p></div>
      </div>
      ${folders.length ? `<section class="folder-grid">${folders.map((folder, index) => {
        const count = folderCards(folder.id).length;
        const tint = folderColors[index % folderColors.length];
        return `<article class="folder-card" style="--folder-tint:${tint[0]};--folder-color:${tint[1]}">
          <div class="folder-menu">
            <button class="icon-button" data-action="edit-folder" data-id="${esc(folder.id)}" aria-label="Rename folder">${icons.edit}</button>
            <button class="icon-button" data-action="delete-folder" data-id="${esc(folder.id)}" aria-label="Delete folder">${icons.trash}</button>
          </div>
          <button class="folder-open" data-action="open-folder" data-id="${esc(folder.id)}">
            <span class="folder-icon">${icons.folder}</span>
            <div class="folder-name">${esc(folder.name)}</div>
            <div class="folder-count">${plural(count, "flashcard")}</div>
          </button>
        </article>`;
      }).join("")}</section>` : `
        <section class="empty-state">
          <div class="empty-art">${icons.folder}</div>
          <h2>Your library starts here</h2>
          <p>Create your first folder, such as Books, Vocabulary or General Knowledge. Then add flashcards to it.</p>
          <button class="button button-primary" data-action="create-folder">${icons.plus} Create your first folder</button>
        </section>`}
    `;
  }

  function renderFolder() {
    const folder = getActiveFolder();
    if (!folder) { activeFolderId = null; renderHome(); return; }
    const all = folderCards(folder.id);
    const filtered = all.filter(card => {
      const text = `${card.frontText || ""} ${card.backText || ""}`.toLowerCase();
      return text.includes(searchTerm.toLowerCase());
    });
    mainView.innerHTML = `
      <div class="toolbar"><button class="back-link" data-action="home">${icons.back} All folders</button></div>
      <section class="folder-title-row">
        <div class="title-group"><div class="eyebrow">Folder</div><h1>${esc(folder.name)}</h1><p class="subtext">${plural(all.length, "flashcard")}</p></div>
        <div class="toolbar">
          <button class="button button-quiet" data-action="edit-folder" data-id="${esc(folder.id)}">Rename</button>
          <button class="button button-quiet" data-action="study">${all.length ? "Study folder" : "Study"}</button>
          <button class="button button-primary" data-action="create-card">${icons.plus} Add card</button>
        </div>
      </section>
      ${all.length ? `
        <div class="toolbar">
          <div class="search-box">${icons.search}<input id="cardSearch" type="search" placeholder="Search this folder…" value="${esc(searchTerm)}" aria-label="Search flashcards"></div>
          <span class="subtext">${filtered.length} shown</span>
        </div>
        ${filtered.length ? `<section class="card-list">${filtered.map(card => `
          <article class="flashcard-tile">
            <button class="folder-open" data-action="study-card" data-id="${esc(card.id)}" aria-label="Study this card">
              <div class="tile-preview">${card.frontImage ? `<img src="${esc(card.frontImage)}" alt="Front of flashcard">` : `<div class="tile-placeholder">${icons.cards}<span>${card.frontText ? esc(card.frontText.slice(0, 90)) : "Text or image card"}</span></div>`}</div>
              <div class="tile-body"><div class="tile-text">${esc(card.frontText || (card.frontImage ? "Image flashcard" : "Untitled card"))}</div><div class="tile-meta">${card.backImage || card.backText ? "Front and back ready" : "Add details to the back"}</div></div>
            </button>
            <div class="tile-actions">
              <button class="button button-quiet" data-action="edit-card" data-id="${esc(card.id)}">Edit</button>
              <button class="button button-quiet" data-action="delete-card" data-id="${esc(card.id)}">Delete</button>
            </div>
          </article>`).join("")}</section>` : `<div class="empty-state"><h3>No matching cards</h3><p>Try another search word.</p></div>`}
      ` : `
        <section class="empty-state">
          <div class="empty-art">${icons.cards}</div>
          <h2>No flashcards yet</h2>
          <p>Add your first card. You can put text, a picture, or both on either side.</p>
          <button class="button button-primary" data-action="create-card">${icons.plus} Add your first card</button>
        </section>`}
    `;
  }

  function renderStudy() {
    const current = study.cards[study.index];
    if (!current) { study = null; render(); return; }
    const isBack = study.flipped;
    const image = isBack ? current.backImage : current.frontImage;
    const text = isBack ? current.backText : current.frontText;
    const side = isBack ? "Back" : "Front";
    const progress = ((study.index + 1) / study.cards.length) * 100;
    mainView.innerHTML = `
      <div class="study-wrap">
        <div class="study-top">
          <button class="back-link" data-action="study-back">${icons.back} Exit study</button>
          <span class="study-counter">${study.index + 1} / ${study.cards.length}</span>
        </div>
        <div class="study-progress"><span style="width:${progress}%"></span></div>
        <button class="study-card" data-action="flip-card" aria-label="Flip flashcard to reveal the ${isBack ? "front" : "back"}">
          <span class="study-side-label">${side}</span>
          ${image ? `<img src="${esc(image)}" alt="${side} of flashcard">` : ""}
          ${text ? `<div class="study-card-text">${esc(text)}</div>` : ""}
          ${!image && !text ? `<div class="study-card-text" style="color:#9aa5b8">No content on this side</div>` : ""}
          <span class="study-hint">Tap card to ${isBack ? "see front" : "reveal back"}</span>
        </button>
        <div class="study-controls">
          <button class="button button-quiet" data-action="previous-card" ${study.index === 0 ? "disabled" : ""}>Previous</button>
          <button class="button button-primary" data-action="flip-card">${isBack ? "Show front" : "Reveal answer"}</button>
          <button class="button button-quiet" data-action="next-card" ${study.index === study.cards.length - 1 ? "disabled" : ""}>Next</button>
        </div>
      </div>
    `;
  }

  function openFolderEditor(folder = null) {
    draft = { type: "folder", id: folder?.id || null, name: folder?.name || "" };
    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-action="backdrop-close">
        <section class="modal" role="dialog" aria-modal="true" aria-labelledby="folderModalTitle">
          <div class="modal-header"><div><div class="eyebrow">Organize your library</div><h2 id="folderModalTitle">${folder ? "Rename folder" : "Create a folder"}</h2></div><button class="icon-button" data-action="close-modal" aria-label="Close">${icons.close}</button></div>
          <div class="field"><label for="folderName">Folder name</label><input id="folderName" type="text" maxlength="80" placeholder="e.g. Books, Vocabulary, History" value="${esc(draft.name)}" autocomplete="off"></div>
          <div class="modal-actions"><button class="button button-quiet" data-action="close-modal">Cancel</button><button class="button button-primary" data-action="save-folder">${folder ? "Save changes" : "Create folder"}</button></div>
        </section>
      </div>`;
    document.getElementById("folderName").focus();
  }

  function openCardEditor(card = null) {
    draft = {
      type: "card", id: card?.id || null, folderId: activeFolderId,
      frontText: card?.frontText || "", frontImage: card?.frontImage || "",
      backText: card?.backText || "", backImage: card?.backImage || ""
    };
    renderCardEditor();
  }
  function renderCardEditor() {
    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-action="backdrop-close">
        <section class="modal" role="dialog" aria-modal="true" aria-labelledby="cardModalTitle">
          <div class="modal-header"><div><div class="eyebrow">${esc(getActiveFolder()?.name || "Flashcard")}</div><h2 id="cardModalTitle">${draft.id ? "Edit flashcard" : "Create flashcard"}</h2></div><button class="icon-button" data-action="close-modal" aria-label="Close">${icons.close}</button></div>
          <div class="editor-grid">
            <section class="side-editor">
              <h3>Front <span class="study-side-label">Question / prompt</span></h3>
              <div class="field"><label for="frontText">Text (optional)</label><textarea id="frontText" maxlength="3000" placeholder="Add a title, word, question or note…">${esc(draft.frontText)}</textarea></div>
              <label class="upload-box">＋ Add front picture<input id="frontImageFile" type="file" accept="image/*"></label>
              <img id="frontImagePreview" class="image-preview" alt="Front image preview" ${draft.frontImage ? `src="${esc(draft.frontImage)}"` : "hidden"}>
              <button class="button button-quiet button-small" data-action="clear-front-image" style="margin-top:7px" ${draft.frontImage ? "" : "hidden"}>Remove picture</button>
            </section>
            <section class="side-editor">
              <h3>Back <span class="study-side-label">Answer / details</span></h3>
              <div class="field"><label for="backText">Text (optional)</label><textarea id="backText" maxlength="3000" placeholder="Add the answer, definition or details…">${esc(draft.backText)}</textarea></div>
              <label class="upload-box">＋ Add back picture<input id="backImageFile" type="file" accept="image/*"></label>
              <img id="backImagePreview" class="image-preview" alt="Back image preview" ${draft.backImage ? `src="${esc(draft.backImage)}"` : "hidden"}>
              <button class="button button-quiet button-small" data-action="clear-back-image" style="margin-top:7px" ${draft.backImage ? "" : "hidden"}>Remove picture</button>
            </section>
          </div>
          <p class="helper">Each side can contain text, a picture, or both. Pictures are saved on this device. For best results, use images under 10 MB each.</p>
          <div class="modal-actions"><button class="button button-quiet" data-action="close-modal">Cancel</button><button class="button button-primary" data-action="save-card">Save flashcard</button></div>
        </section>
      </div>`;
  }

  function closeModal() { modalRoot.innerHTML = ""; draft = null; pendingImport = null; }

  async function readImage(file) {
    if (!file || !file.type.startsWith("image/")) throw new Error("Please choose an image file.");
    if (file.size > MAX_IMAGE_BYTES) throw new Error("Please choose an image smaller than 10 MB.");
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("Could not read this image."));
      reader.readAsDataURL(file);
    });
  }

  async function saveFolder() {
    const name = document.getElementById("folderName")?.value.trim();
    if (!name) { showToast("Please enter a folder name."); return; }
    const existing = folders.find(f => f.name.toLowerCase() === name.toLowerCase() && f.id !== draft.id);
    if (existing) { showToast("A folder with that name already exists."); return; }
    const wasEditing = Boolean(draft.id);
    const record = draft.id
      ? { ...folders.find(f => f.id === draft.id), name, updatedAt: Date.now() }
      : { id: uid(), name, createdAt: Date.now(), updatedAt: Date.now() };
    await put("folders", record);
    closeModal();
    await refreshData();
    activeFolderId = record.id;
    searchTerm = "";
    render();
    showToast(wasEditing ? "Folder updated." : "Folder created.");
  }

  async function saveCard() {
    const frontText = document.getElementById("frontText")?.value.trim() || "";
    const backText = document.getElementById("backText")?.value.trim() || "";
    if (!frontText && !backText && !draft.frontImage && !draft.backImage) {
      showToast("Add text or a picture to at least one side."); return;
    }
    const now = Date.now();
    const old = draft.id ? cards.find(c => c.id === draft.id) : null;
    const record = {
      id: draft.id || uid(), folderId: draft.folderId,
      frontText, frontImage: draft.frontImage || "",
      backText, backImage: draft.backImage || "",
      createdAt: old?.createdAt || now, updatedAt: now
    };
    await put("cards", record);
    closeModal();
    await refreshData();
    render();
    showToast(old ? "Flashcard updated." : "Flashcard saved.");
  }

  async function deleteFolder(id) {
    const folder = folders.find(f => f.id === id);
    if (!folder) return;
    const count = folderCards(id).length;
    if (!confirm(`Delete "${folder.name}" and its ${plural(count, "flashcard")}? This cannot be undone. Export a backup first if you may need them.`)) return;
    await remove("folders", id);
    for (const card of cards.filter(c => c.folderId === id)) await remove("cards", card.id);
    await refreshData();
    activeFolderId = null;
    render();
    showToast("Folder deleted.");
  }
  async function deleteCard(id) {
    const card = cards.find(c => c.id === id);
    if (!card || !confirm("Delete this flashcard? This cannot be undone.")) return;
    await remove("cards", id);
    await refreshData();
    render();
    showToast("Flashcard deleted.");
  }

  function beginStudy(cardId = null) {
    const list = folderCards(activeFolderId);
    if (!list.length) { showToast("Add a flashcard before starting study."); return; }
    const start = cardId ? Math.max(0, list.findIndex(c => c.id === cardId)) : 0;
    study = { cards: list, index: start, flipped: false };
    renderStudy();
  }

  function exportBackup() {
    const payload = {
      app: "SiamDeck",
      version: 1,
      exportedAt: new Date().toISOString(),
      folders,
      cards
    };
    const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `SiamDeck-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast("Backup downloaded. Keep it somewhere safe.");
  }

  function validateBackup(data) {
    if (!data || data.app !== "SiamDeck" || data.version !== 1 || !Array.isArray(data.folders) || !Array.isArray(data.cards)) {
      throw new Error("This file is not a supported SiamDeck backup.");
    }
    const folderIds = new Set(data.folders.map(f => f && f.id));
    for (const folder of data.folders) {
      if (!folder || typeof folder.id !== "string" || typeof folder.name !== "string") throw new Error("The backup contains an invalid folder.");
    }
    for (const card of data.cards) {
      if (!card || typeof card.id !== "string" || !folderIds.has(card.folderId)) throw new Error("The backup contains a card with a missing folder.");
      for (const key of ["frontText", "backText", "frontImage", "backImage"]) {
        if (card[key] !== undefined && typeof card[key] !== "string") throw new Error("The backup contains invalid card content.");
      }
    }
    return data;
  }

  function openImportChoice(data) {
    pendingImport = data;
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <section class="modal" role="dialog" aria-modal="true" aria-labelledby="restoreTitle">
          <div class="modal-header"><div><div class="eyebrow">Restore backup</div><h2 id="restoreTitle">How should we restore it?</h2></div><button class="icon-button" data-action="close-modal" aria-label="Close">${icons.close}</button></div>
          <p class="subtext" style="margin-bottom:15px">Found ${plural(data.folders.length, "folder")} and ${plural(data.cards.length, "flashcard")} in this backup.</p>
          <div class="restore-options">
            <button class="restore-option" data-action="merge-import"><strong>Merge with this device</strong><span>Add the backup as new folders. Your current folders and cards will stay as they are.</span></button>
            <button class="restore-option" data-action="replace-import"><strong>Replace everything</strong><span>Delete the current local collection and restore only what is in this backup.</span></button>
          </div>
          <div class="modal-actions"><button class="button button-quiet" data-action="close-modal">Cancel</button></div>
        </section>
      </div>`;
  }

  async function applyImport(mode) {
    if (!pendingImport) return;
    const data = pendingImport;
    if (mode === "replace") {
      if (!confirm("Replace all folders and flashcards currently saved on this device? Export a backup first if you want to keep them.")) return;
      await clearStore("folders");
      await clearStore("cards");
      for (const folder of data.folders) await put("folders", folder);
      for (const card of data.cards) await put("cards", card);
    } else {
      const idMap = new Map();
      for (const folder of data.folders) {
        const newId = uid();
        idMap.set(folder.id, newId);
        await put("folders", { ...folder, id: newId, name: `${folder.name} (imported)`, createdAt: Date.now(), updatedAt: Date.now() });
      }
      for (const card of data.cards) {
        await put("cards", { ...card, id: uid(), folderId: idMap.get(card.folderId), createdAt: Date.now(), updatedAt: Date.now() });
      }
    }
    closeModal();
    await refreshData();
    activeFolderId = null;
    study = null;
    render();
    showToast("Backup restored successfully.");
  }

  async function handleRestoreFile(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const data = validateBackup(JSON.parse(text));
      openImportChoice(data);
    } catch (error) {
      showToast(error.message || "Could not read this backup.");
    } finally {
      restoreFile.value = "";
    }
  }

  function updateConnectionStatus() {
    const online = navigator.onLine;
    const dot = document.getElementById("statusDot");
    const status = document.getElementById("statusText");
    const offline = document.getElementById("offlineText");
    if (dot) dot.classList.toggle("offline", !online);
    if (status) status.textContent = "Saved on this device";
    if (offline) offline.textContent = online ? "Online · local-first" : "Offline · ready to study";
  }

  mainView.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const action = button.dataset.action;
    const id = button.dataset.id;
    try {
      switch (action) {
        case "create-folder": openFolderEditor(); break;
        case "open-folder": activeFolderId = id; searchTerm = ""; render(); break;
        case "home": activeFolderId = null; searchTerm = ""; render(); break;
        case "edit-folder": openFolderEditor(folders.find(f => f.id === id)); break;
        case "delete-folder": await deleteFolder(id); break;
        case "create-card": openCardEditor(); break;
        case "edit-card": openCardEditor(cards.find(c => c.id === id)); break;
        case "delete-card": await deleteCard(id); break;
        case "study": beginStudy(); break;
        case "study-card": beginStudy(id); break;
        case "study-back": study = null; render(); break;
        case "flip-card": if (study) { study.flipped = !study.flipped; renderStudy(); } break;
        case "previous-card": if (study && study.index > 0) { study.index--; study.flipped = false; renderStudy(); } break;
        case "next-card": if (study && study.index < study.cards.length - 1) { study.index++; study.flipped = false; renderStudy(); } break;
      }
    } catch (error) {
      console.error(error);
      showToast("Something went wrong. Please try again.");
    }
  });

  mainView.addEventListener("input", (event) => {
    if (event.target.id === "cardSearch") {
      const position = event.target.selectionStart;
      searchTerm = event.target.value;
      renderFolder();
      const input = document.getElementById("cardSearch");
      input.focus();
      input.setSelectionRange(position, position);
    }
  });

  modalRoot.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const action = button.dataset.action;
    try {
      if (action === "close-modal") closeModal();
      if (action === "backdrop-close" && event.target === button) closeModal();
      if (action === "save-folder") await saveFolder();
      if (action === "save-card") await saveCard();
      if (action === "clear-front-image" && draft?.type === "card") { draft.frontImage = ""; renderCardEditor(); }
      if (action === "clear-back-image" && draft?.type === "card") { draft.backImage = ""; renderCardEditor(); }
      if (action === "merge-import") await applyImport("merge");
      if (action === "replace-import") await applyImport("replace");
    } catch (error) {
      console.error(error);
      showToast(error.message || "Could not save changes.");
    }
  });

  modalRoot.addEventListener("change", async (event) => {
    if (!draft || draft.type !== "card") return;
    if (event.target.id === "frontImageFile" || event.target.id === "backImageFile") {
      const side = event.target.id.startsWith("front") ? "front" : "back";
      try {
        const image = await readImage(event.target.files[0]);
        draft[side + "Image"] = image;
        renderCardEditor();
        showToast("Picture added.");
      } catch (error) { showToast(error.message); }
    }
  });

  document.getElementById("backupBtn").addEventListener("click", exportBackup);
  document.getElementById("restoreBtn").addEventListener("click", () => restoreFile.click());
  restoreFile.addEventListener("change", event => handleRestoreFile(event.target.files[0]));

  window.addEventListener("online", updateConnectionStatus);
  window.addEventListener("offline", updateConnectionStatus);

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    deferredInstallPrompt = event;
    const installBtn = document.getElementById("installBtn");
    installBtn.hidden = false;
  });
  document.getElementById("installBtn").addEventListener("click", async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    document.getElementById("installBtn").hidden = true;
  });

  async function init() {
    try {
      if (!("indexedDB" in window)) throw new Error("This browser does not support local app storage.");
      db = await openDatabase();
      await refreshData();
      render();
      if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
        navigator.serviceWorker.register("./sw.js").catch(err => console.warn("Offline caching could not be enabled:", err));
      }
    } catch (error) {
      mainView.innerHTML = `<section class="empty-state"><h2>Could not open SiamDeck</h2><p>${esc(error.message || "Please open this app in a modern browser.")}</p></section>`;
    }
  }
  init();
})();
