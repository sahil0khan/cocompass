"use strict";

const STORAGE_KEY = "medical-record-keeper-v1";
const ATTACHMENT_DB_NAME = "my-health-book-attachments";
const ATTACHMENT_STORE_NAME = "record-files";
try {
  localStorage.removeItem("medical-record-keeper-pin-v1");
} catch (error) {
  console.error("Could not remove the obsolete PIN verifier:", error);
}

function todayISO() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function tomorrowISO() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

const sampleData = {
  settings: { fontSize: "normal", highContrast: false },
  activeProfileId: "alex",
  profiles: [
    {
      id: "alex",
      name: "Alex Morgan",
      age: "68",
      weight: "72",
      height: "175",
      bloodGroup: "O+",
      emergencyContact: "Jamie Morgan",
      emergencyPhone: "112",
      profilePicture: "",
      conditions: [],
      records: [
        { date: "2026-11-18", title: "Blood pressure check", detail: "Blood pressure was 124/82 at the clinic." },
        { date: "2026-10-30", title: "Last visit", detail: "Routine visit with Dr. Lee. Follow-up in three months." },
        { date: "2026-10-05", title: "Medicine list", detail: "Take one vitamin tablet with breakfast." }
      ],
      todos: [
        { id: "todo-1", title: "Take morning vitamin", date: todayISO(), time: "09:00", priority: "normal", done: false },
        { id: "todo-2", title: "Clinic appointment", date: todayISO(), time: "14:30", priority: "high", done: false },
        { id: "todo-3", title: "Pick up prescription", date: tomorrowISO(), time: "11:00", priority: "low", done: false }
      ]
    }
  ]
};

const byId = (id) => document.getElementById(id);
const root = document.documentElement;

function normalizeData(parsed) {
  parsed.settings = { ...sampleData.settings, ...(parsed.settings || {}) };
  parsed.profiles.forEach((profile) => {
    if (typeof profile.profilePicture !== "string") profile.profilePicture = "";
    if (!Array.isArray(profile.conditions)) profile.conditions = [];
    if (!Array.isArray(profile.records)) profile.records = [];
    profile.records.forEach((record) => {
      if (!Array.isArray(record.attachments)) record.attachments = [];
    });
    if (!Array.isArray(profile.todos)) profile.todos = [];
    profile.todos.forEach((todo) => {
      if (!["high", "normal", "low"].includes(todo.priority)) todo.priority = "normal";
    });
  });
  return parsed;
}

function loadData() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return structuredClone(sampleData);
    const parsed = JSON.parse(saved);
    if (!parsed || !Array.isArray(parsed.profiles) || parsed.profiles.length === 0) {
      throw new Error("Saved health data is not in the expected format.");
    }
    return normalizeData(parsed);
  } catch (error) {
    console.error("Could not load saved health data:", error);
    return structuredClone(sampleData);
  }
}

let data = null;
let activeProfile = null;
let editingRecord = null;
let currentSearchQuery = "";
let attachmentDatabasePromise = null;
let attachmentRemovals = new Set();
let recordSaveInProgress = false;
let doctorProfileId = null;
let pendingProfilePicture = null;
let pendingDoctorPatientPhoto = "";

function showNotice(message) {
  const notice = byId("reminder-message");
  notice.textContent = message;
  notice.hidden = !message;
}

function enterApp(role) {
  if (!data) data = loadData();
  document.body.classList.remove("role-selecting", "role-patient", "role-doctor");
  document.body.classList.add(`role-${role}`);
  document.body.dataset.role = role;
  byId("role-picker").hidden = true;
  setActiveProfile();
  showPage(role === "doctor" ? "doctor" : "home");
}

function saveData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    showNotice("");
    return true;
  } catch (error) {
    console.error("Could not save health data:", error);
    showNotice("Your change could not be saved. Check that this device has storage available.");
    return false;
  }
}

function openAttachmentDatabase() {
  if (!window.indexedDB) {
    return Promise.reject(new Error("This browser does not support local file storage."));
  }
  if (!attachmentDatabasePromise) {
    attachmentDatabasePromise = new Promise((resolve, reject) => {
      let request;
      try {
        request = window.indexedDB.open(ATTACHMENT_DB_NAME, 1);
      } catch (error) {
        attachmentDatabasePromise = null;
        reject(error);
        return;
      }
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(ATTACHMENT_STORE_NAME)) {
          request.result.createObjectStore(ATTACHMENT_STORE_NAME, { keyPath: "id" });
        }
      };
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => {
          database.close();
          attachmentDatabasePromise = null;
        };
        resolve(database);
      };
      request.onerror = () => {
        attachmentDatabasePromise = null;
        reject(request.error || new Error("Could not open local file storage."));
      };
    });
  }
  return attachmentDatabasePromise;
}

function withAttachmentStore(mode, action) {
  return openAttachmentDatabase().then((database) => new Promise((resolve, reject) => {
    let transaction;
    let result;
    try {
      transaction = database.transaction(ATTACHMENT_STORE_NAME, mode);
      result = action(transaction.objectStore(ATTACHMENT_STORE_NAME));
    } catch (error) {
      if (transaction) transaction.abort();
      reject(error);
      return;
    }
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error || new Error("Could not update local file storage."));
    transaction.onabort = () => reject(transaction.error || new Error("The local file storage transaction was cancelled."));
  }));
}

function makeAttachmentId() {
  return `attachment-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function storeAttachmentFiles(files) {
  if (!files.length) return Promise.resolve([]);
  const attachments = files.map((file) => {
    const extension = file.name.toLowerCase().split(".").pop();
    const type = file.type || (extension === "pdf" ? "application/pdf" : extension === "png" ? "image/png" : "image/jpeg");
    return {
      id: makeAttachmentId(),
      name: file.name,
      type,
      size: file.size,
      blob: file
    };
  });
  return withAttachmentStore("readwrite", (store) => {
    attachments.forEach((attachment) => store.put(attachment));
    return attachments.map(({ blob, ...metadata }) => metadata);
  });
}

function getStoredAttachment(id) {
  return openAttachmentDatabase().then((database) => new Promise((resolve, reject) => {
    const transaction = database.transaction(ATTACHMENT_STORE_NAME, "readonly");
    const request = transaction.objectStore(ATTACHMENT_STORE_NAME).get(id);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error || new Error("Could not read the saved file."));
    transaction.onabort = () => reject(transaction.error || new Error("Could not read the saved file."));
  }));
}

function deleteStoredAttachments(ids) {
  if (!ids.length) return Promise.resolve();
  return withAttachmentStore("readwrite", (store) => {
    ids.forEach((id) => store.delete(id));
  });
}

function clearStoredAttachments() {
  return withAttachmentStore("readwrite", (store) => store.clear());
}

async function openRecordAttachment(attachment, download) {
  const previewWindow = download ? null : window.open("about:blank", "_blank");
  if (previewWindow) previewWindow.opener = null;
  try {
    const stored = await getStoredAttachment(attachment.id);
    if (!stored || !(stored.blob instanceof Blob)) {
      throw new Error("The saved attachment is missing from this browser.");
    }
    const url = URL.createObjectURL(stored.blob);
    if (previewWindow && !previewWindow.closed) {
      previewWindow.location.href = url;
    } else {
      const link = document.createElement("a");
      link.href = url;
      link.download = attachment.name;
      document.body.append(link);
      link.click();
      link.remove();
      if (!download) showNotice("The preview was blocked, so the file was downloaded instead.");
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (error) {
    if (previewWindow && !previewWindow.closed) previewWindow.close();
    console.error("Could not open saved record attachment:", error);
    showNotice(`Could not open "${attachment.name}". The file may be missing; try uploading it again.`);
  }
}

function initials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase();
}

const MAX_PROFILE_PHOTO_BYTES = 5 * 1024 * 1024;

function isValidPhotoDataUrl(value) {
  return typeof value === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value);
}

function renderAvatar(element, name, photoDataUrl, fallbackInitials = "?") {
  if (!element) return;
  element.replaceChildren();
  element.style.backgroundImage = "";
  if (isValidPhotoDataUrl(photoDataUrl)) {
    const img = document.createElement("img");
    img.className = "avatar-image";
    img.src = photoDataUrl;
    img.alt = "";
    element.append(img);
    element.classList.add("has-photo");
  } else {
    element.classList.remove("has-photo");
    element.textContent = initials(name || "") || fallbackInitials;
  }
}

function processProfilePhotoFile(file, onSuccess, onError) {
  if (!file) return;
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size <= 0 || file.size > MAX_PROFILE_PHOTO_BYTES) {
    onError("Choose a JPG, PNG, or WebP image under 5 MB.");
    return;
  }
  const reader = new FileReader();
  reader.onerror = () => onError("Could not read that image file. Try another photo.");
  reader.onload = () => {
    const image = new Image();
    image.onerror = () => onError("That file could not be loaded as an image.");
    image.onload = () => {
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 400 / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext("2d");
      if (!context) {
        onError("Your browser could not process this image.");
        return;
      }
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      onSuccess(canvas.toDataURL("image/jpeg", 0.82));
    };
    image.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function bindPhotoPicker({ inputId, previewId, removeId, summaryId, getName, fallbackInitials, onSelect, onRemove, selectedMessage, removedMessage }) {
  const input = byId(inputId);
  const preview = byId(previewId);
  const removeButton = byId(removeId);
  const summary = byId(summaryId);

  input.addEventListener("change", () => {
    const file = input.files[0];
    if (!file) return;
    processProfilePhotoFile(
      file,
      (dataUrl) => {
        onSelect(dataUrl);
        renderAvatar(preview, getName(), dataUrl, fallbackInitials);
        removeButton.hidden = false;
        summary.textContent = selectedMessage;
      },
      (message) => {
        summary.textContent = message;
        input.value = "";
      }
    );
  });

  removeButton.addEventListener("click", () => {
    onRemove();
    input.value = "";
    renderAvatar(preview, getName(), "", fallbackInitials);
    removeButton.hidden = true;
    summary.textContent = removedMessage;
  });
}

function formatDate(dateString) {
  if (!dateString) return "Date not set";
  const date = new Date(`${dateString}T12:00:00`);
  if (Number.isNaN(date.getTime())) return "Date not set";
  return new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" }).format(date);
}

function applySettings() {
  const settings = data.settings || sampleData.settings;
  root.dataset.fontSize = settings.fontSize || "normal";
  root.classList.toggle("high-contrast", Boolean(settings.highContrast));
  byId("font-size").value = settings.fontSize || "normal";
  byId("high-contrast").checked = Boolean(settings.highContrast);
}

function renderProfile() {
  byId("home-heading").textContent = activeProfile.name;
  byId("chat-greeting").textContent = `Hi ${activeProfile.name.split(/\s+/)[0]}! How are you today? I can chat or look through the health notes saved on this device.`;
  byId("profile-age").textContent = activeProfile.age ? `${activeProfile.age} years` : "Not added";
  byId("profile-weight").textContent = activeProfile.weight ? `${activeProfile.weight} kg` : "Not added";
  byId("profile-height").textContent = activeProfile.height ? `${activeProfile.height} cm` : "Not added";
  byId("profile-blood").textContent = activeProfile.bloodGroup || "Not added";
  byId("settings-name").textContent = activeProfile.name;
  byId("settings-age").textContent = activeProfile.age ? `${activeProfile.age} years` : "Not added";
  byId("settings-weight").textContent = activeProfile.weight ? `${activeProfile.weight} kg` : "Not added";
  byId("settings-height").textContent = activeProfile.height ? `${activeProfile.height} cm` : "Not added";
  byId("settings-blood").textContent = activeProfile.bloodGroup || "Not added";
  byId("emergency-blood").textContent = activeProfile.bloodGroup || "Not added";
  byId("profile-contact").textContent = activeProfile.emergencyContact || "Not added";
  byId("settings-contact").textContent = activeProfile.emergencyContact || "Not added";

  const phone = (activeProfile.emergencyPhone || "112").trim();
  byId("profile-phone").textContent = phone;
  byId("settings-phone").textContent = phone;
  byId("sos-contact").textContent = activeProfile.emergencyContact || "Emergency services";
  byId("emergency-call").href = `tel:${phone.replace(/[^\d+]/g, "") || "112"}`;
  const hasPhoto = isValidPhotoDataUrl(activeProfile.profilePicture);
  ["profile-avatar", "settings-avatar"].forEach((id) => {
    renderAvatar(byId(id), activeProfile.name, activeProfile.profilePicture);
  });
  byId("home-edit-photo").textContent = hasPhoto ? "Change photo" : "Add photo";
  renderConditions();
  renderRecords();
}

function createRecordEntry(record, allowActions) {
  const article = document.createElement("article");
  article.className = "record-entry";

  const copy = document.createElement("div");
  copy.className = "record-copy";
  const title = document.createElement("strong");
  title.textContent = record.title;
  const date = document.createElement("time");
  date.dateTime = record.date || "";
  date.textContent = formatDate(record.date);
  const detail = document.createElement("p");
  detail.textContent = record.detail || "No details added.";
  copy.append(title, date, detail);
  if (record.attachments && record.attachments.length) {
    const section = document.createElement("section");
    section.className = "record-attachments";
    const heading = document.createElement("strong");
    heading.textContent = "Attached files";
    const list = document.createElement("ul");
    list.className = "record-attachment-list";
    record.attachments.forEach((attachment) => {
      const item = document.createElement("li");
      item.className = "record-attachment";
      const name = document.createElement("span");
      name.className = "record-attachment-name";
      name.textContent = attachment.name;
      const actions = document.createElement("div");
      actions.className = "record-attachment-actions";
      [
        { label: "View", download: false },
        { label: "Download", download: true }
      ].forEach(({ label, download }) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "edit-button";
        button.textContent = label;
        button.setAttribute("aria-label", `${label} attached file: ${attachment.name}`);
        button.addEventListener("click", () => {
          void openRecordAttachment(attachment, download);
        });
        actions.append(button);
      });
      item.append(name, actions);
      list.append(item);
    });
    section.append(heading, list);
    copy.append(section);
  }
  article.append(copy);

  if (allowActions) {
    const controls = document.createElement("div");
    controls.className = "record-controls";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "edit-button";
    edit.textContent = "Edit";
    edit.setAttribute("aria-label", `Edit medical record: ${record.title}`);
    edit.addEventListener("click", () => openRecordDialog(record));

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "delete-button";
    remove.textContent = "Delete";
    remove.setAttribute("aria-label", `Delete medical record: ${record.title}`);
    remove.addEventListener("click", () => deleteRecord(record));
    controls.append(edit, remove);
    article.append(controls);
  }

  return article;
}

function renderRecordAttachmentEditor(record) {
  const section = byId("existing-attachments-section");
  const list = byId("existing-attachments");
  list.replaceChildren();
  const attachments = record && Array.isArray(record.attachments) ? record.attachments : [];
  section.hidden = attachments.length === 0;
  attachments.forEach((attachment) => {
    const item = document.createElement("li");
    item.className = "existing-attachment";
    const name = document.createElement("span");
    name.className = "record-attachment-name";
    name.textContent = attachment.name;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "edit-button";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", `Remove attachment: ${attachment.name}`);
    remove.addEventListener("click", () => {
      if (attachmentRemovals.has(attachment.id)) {
        attachmentRemovals.delete(attachment.id);
        item.classList.remove("will-remove");
        remove.textContent = "Remove";
        remove.setAttribute("aria-label", `Remove attachment: ${attachment.name}`);
      } else {
        attachmentRemovals.add(attachment.id);
        item.classList.add("will-remove");
        remove.textContent = "Undo";
        remove.setAttribute("aria-label", `Keep attachment: ${attachment.name}`);
      }
    });
    item.append(name, remove);
    list.append(item);
  });
}

function renderRecords() {
  const feed = byId("main-record-list");
  feed.replaceChildren();
  if (!activeProfile.records.length) {
    const empty = document.createElement("p");
    empty.className = "empty-message";
    empty.textContent = "No medical records yet. Add one whenever you’re ready.";
    feed.append(empty);
  } else {
    [...activeProfile.records]
      .sort((first, second) => (second.date || "").localeCompare(first.date || ""))
      .forEach((record) => feed.append(createRecordEntry(record, true)));
  }

  renderSearchResults(currentSearchQuery);
}

function renderSearchResults(query) {
  const results = byId("search-results");
  const summary = byId("search-summary");
  results.replaceChildren();
  const normalized = normalizeSearchText(query);
  if (!normalized) {
    summary.textContent = "Your saved records will appear here.";
    return;
  }

  const terms = normalized.split(/\s+/).filter(Boolean);
  const matches = activeProfile.records.filter((record) => {
    const fileNames = (record.attachments || []).map((attachment) => attachment.name).join(" ");
    const content = normalizeSearchText(`${record.title} ${record.detail || ""} ${record.date || ""} ${fileNames}`);
    return content.includes(normalized) || terms.every((term) => content.includes(term));
  }).sort((first, second) => (second.date || "").localeCompare(first.date || ""));

  summary.textContent = matches.length
    ? `${matches.length} record${matches.length === 1 ? "" : "s"} found.`
    : "No matching records yet. Try another word or date.";
  matches.forEach((record) => results.append(createRecordEntry(record, true)));
}

function deleteRecord(record) {
  if (!window.confirm(`Delete "${record.title}" from your medical records?`)) return;
  const attachmentIds = (record.attachments || []).map((attachment) => attachment.id);
  const previousRecords = activeProfile.records;
  activeProfile.records = previousRecords.filter((entry) => entry !== record);
  if (!saveData()) {
    activeProfile.records = previousRecords;
    renderRecords();
    return;
  }
  renderRecords();
  void deleteStoredAttachments(attachmentIds).catch((error) => {
    console.error("Could not remove attachments for deleted record:", error);
    showNotice("The record was deleted, but its files could not be removed from this browser.");
  });
}

function renderConditions() {
  const list = byId("condition-list");
  list.replaceChildren();
  if (!activeProfile.conditions.length) {
    const empty = document.createElement("li");
    empty.className = "empty-message";
    empty.textContent = "No previous conditions added.";
    list.append(empty);
    return;
  }

  activeProfile.conditions.forEach((condition) => {
    const item = document.createElement("li");
    item.className = "condition-chip";
    const name = document.createElement("span");
    name.textContent = condition.name;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "condition-remove";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `Delete previous condition: ${condition.name}`);
    remove.addEventListener("click", () => {
      if (!window.confirm(`Remove "${condition.name}" from previous conditions?`)) return;
      const previousConditions = activeProfile.conditions;
      activeProfile.conditions = previousConditions.filter((entry) => entry.id !== condition.id);
      if (!saveData()) {
        activeProfile.conditions = previousConditions;
      }
      renderConditions();
    });
    item.append(name, remove);
    list.append(item);
  });
}

function priorityRank(todo) {
  return { high: 0, normal: 1, low: 2 }[todo.priority] ?? 1;
}

function renderTodos() {
  const list = byId("todo-list");
  list.replaceChildren();

  const sortedTodos = [...activeProfile.todos].sort((first, second) => {
    if (Boolean(first.done) !== Boolean(second.done)) return Number(first.done) - Number(second.done);
    return priorityRank(first) - priorityRank(second) || `${first.date} ${first.time}`.localeCompare(`${second.date} ${second.time}`);
  });
  const todayTodos = activeProfile.todos.filter((todo) => todo.date === todayISO());
  const doneToday = todayTodos.filter((todo) => todo.done).length;
  byId("today-summary").textContent = todayTodos.length
    ? `Today, ${doneToday} of ${todayTodos.length} done`
    : "A gentle nudge list for the things you want to remember.";

  if (!sortedTodos.length) {
    const empty = document.createElement("li");
    empty.className = "empty-message";
    empty.textContent = "Nothing on your list yet. Add a to-do when you’re ready.";
    list.append(empty);
    return;
  }

  sortedTodos.forEach((todo) => {
    const item = document.createElement("li");
    item.className = `todo-item priority-${todo.priority || "normal"}${todo.done ? " is-done" : ""}`;

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = Boolean(todo.done);
    checkbox.setAttribute("aria-label", `Mark ${todo.title} ${todo.done ? "not done" : "done"}`);
    checkbox.addEventListener("change", () => {
      const previousValue = todo.done;
      todo.done = checkbox.checked;
      if (!saveData()) {
        todo.done = previousValue;
        renderTodos();
        return;
      }
      renderTodos();
      showNotice(todo.done ? `Done: ${todo.title}` : `Added back to your list: ${todo.title}`);
    });
    const copy = document.createElement("div");
    copy.className = "todo-copy";
    const title = document.createElement("strong");
    title.textContent = todo.title;
    const priority = document.createElement("span");
    priority.className = `priority-label priority-text-${todo.priority || "normal"}`;
    priority.textContent = `${(todo.priority || "normal").toUpperCase()} PRIORITY`;
    const time = document.createElement("time");
    time.dateTime = `${todo.date || ""}T${todo.time || ""}`;
    time.textContent = `${formatDate(todo.date)}${todo.time ? ` · ${todo.time}` : ""}`;
    copy.append(title, priority, time);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "delete-button";
    remove.textContent = "Delete";
    remove.setAttribute("aria-label", `Delete to-do: ${todo.title}`);
    remove.addEventListener("click", () => {
      if (!window.confirm(`Delete "${todo.title}" from your list?`)) return;
      const previousTodos = activeProfile.todos;
      activeProfile.todos = previousTodos.filter((entry) => entry.id !== todo.id);
      if (!saveData()) {
        activeProfile.todos = previousTodos;
        renderTodos();
        return;
      }
      renderTodos();
    });

    item.append(checkbox, copy, remove);
    list.append(item);
  });
}

function render() {
  renderProfile();
  renderTodos();
  applySettings();
}

function isSupportedRecordFile(file) {
  const name = file.name.toLowerCase();
  const type = (file.type || "").toLowerCase();
  const isJpeg = /\.(jpg|jpeg)$/.test(name) && (!type || type === "image/jpeg");
  const isPng = /\.png$/.test(name) && (!type || type === "image/png");
  const isPdf = /\.pdf$/.test(name) && (!type || type === "application/pdf");
  return file.size > 0 && (isJpeg || isPng || isPdf);
}

function showRecordAttachmentError(error) {
  console.error("Could not save record attachments:", error);
  byId("record-error").textContent = error && error.name === "QuotaExceededError"
    ? "There is not enough browser storage for these files. Try smaller files or remove old attachments."
    : "The files could not be stored in this browser. Check available storage and try again.";
  byId("record-error").hidden = false;
}

function showPage(pageName) {
  const role = document.body.dataset.role;
  if ((role === "doctor" && pageName !== "doctor") || (role === "patient" && pageName === "doctor")) return;
  document.querySelectorAll(".page-view").forEach((view) => {
    view.hidden = view.id !== `${pageName}-view`;
  });
  document.querySelectorAll(".nav-button").forEach((button) => {
    if (button.dataset.page === pageName) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  if (pageName === "doctor") renderDoctorWorkspace();
  window.scrollTo(0, 0);
}

function showRolePicker() {
  document.body.classList.remove("role-patient", "role-doctor");
  document.body.classList.add("role-selecting");
  delete document.body.dataset.role;
  document.querySelectorAll(".page-view").forEach((view) => { view.hidden = true; });
  document.querySelectorAll(".nav-button").forEach((button) => button.removeAttribute("aria-current"));
  byId("role-picker").hidden = false;
  if (byId("side-menu").open) byId("side-menu").close();
  window.scrollTo(0, 0);
}

function selectRole(role) {
  if (role !== "patient" && role !== "doctor") return;
  enterApp(role);
}

function normalizeSearchText(value) {
  return value.toLocaleLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

const conversationalWords = new Set(["a", "added", "all", "about", "are", "can", "do", "have", "health", "i", "is", "medical", "me", "my", "of", "please", "previous", "saved", "show", "tell", "the", "what", "you"]);

function formatRecordForChat(record) {
  const detail = record.detail ? ` — ${record.detail}` : "";
  return `• ${record.title} · ${formatDate(record.date)}${detail}`;
}

function getAssistantResponse(query) {
  const normalized = normalizeSearchText(query);
  const terms = normalized.split(/\s+/).filter((term) => term && !conversationalWords.has(term));
  const recordOnlyRequest = (terms.length === 0 && /\b(?:records?|history)\b/.test(normalized))
    || (terms.length === 1 && ["record", "records", "history"].includes(terms[0]));
  const conditionOnlyRequest = terms.length === 1 && ["condition", "conditions"].includes(terms[0]);
  const todoOnlyRequest = terms.length === 1 && ["reminder", "reminders", "todo", "todos", "task", "tasks"].includes(terms[0]);

  if (recordOnlyRequest) {
    return activeProfile.records.length
      ? `Here are your saved medical records:\n${activeProfile.records.map(formatRecordForChat).join("\n")}`
      : "There are no medical records saved yet. You can add one in the Medical records section.";
  }

  if (conditionOnlyRequest) {
    return activeProfile.conditions.length
      ? `Here are your previous conditions:\n${activeProfile.conditions.map((condition) => `• ${condition.name}`).join("\n")}`
      : "You haven’t added any previous conditions yet.";
  }

  if (todoOnlyRequest) {
    return activeProfile.todos.length
      ? `You have ${activeProfile.todos.length} to-do${activeProfile.todos.length === 1 ? "" : "s"} saved. Your high-priority items are shown first in the list below.`
      : "Your to-do list is empty. Add a reminder or task whenever you like.";
  }

  const matches = [];
  activeProfile.records.forEach((record) => {
    const content = normalizeSearchText(`${record.title} ${record.detail || ""} ${record.date || ""}`);
    if (terms.some((term) => content.includes(term))) matches.push(formatRecordForChat(record));
  });
  activeProfile.conditions.forEach((condition) => {
    if (terms.some((term) => normalizeSearchText(condition.name).includes(term))) matches.push(`• Previous condition: ${condition.name}`);
  });

  if (matches.length) return `I found these saved notes that may help:\n${matches.join("\n")}`;
  return "I couldn’t find a matching note in your saved records or previous conditions. Try a different keyword, or add the information to your health book.";
}

function addChatMessage(role, text) {
  const message = document.createElement("div");
  message.className = `chat-message ${role === "user" ? "user-message" : "assistant-message"}`;
  const label = document.createElement("span");
  label.className = "message-label";
  label.textContent = role === "user" ? "You" : "Health companion";
  const body = document.createElement("p");
  body.textContent = text;
  message.append(label, body);
  const chatLog = byId("chat-log");
  chatLog.append(message);
  chatLog.scrollTo({ top: chatLog.scrollHeight, behavior: "smooth" });
}

function resetChat() {
  const greeting = document.createElement("div");
  greeting.className = "chat-message assistant-message";
  const label = document.createElement("span");
  label.className = "message-label";
  label.textContent = "Health companion";
  const body = document.createElement("p");
  body.id = "chat-greeting";
  greeting.append(label, body);
  byId("chat-log").replaceChildren(greeting);
}

function openRecordDialog(record) {
  editingRecord = record || null;
  attachmentRemovals = new Set();
  byId("record-dialog-title").textContent = editingRecord ? "Edit medical record" : "Add a medical record";
  byId("record-submit").textContent = editingRecord ? "Save changes" : "Save record";
  byId("record-title").value = editingRecord ? editingRecord.title : "";
  byId("record-date").value = editingRecord ? editingRecord.date : todayISO();
  byId("record-detail").value = editingRecord ? editingRecord.detail || "" : "";
  byId("record-files").value = "";
  byId("record-file-summary").textContent = "";
  renderRecordAttachmentEditor(editingRecord);
  byId("record-error").hidden = true;
  byId("record-dialog").showModal();
  byId("record-title").focus();
}

function openTodoDialog() {
  byId("todo-title").value = "";
  byId("todo-date").value = todayISO();
  byId("todo-time").value = "09:00";
  byId("todo-priority").value = "normal";
  byId("todo-error").hidden = true;
  byId("todo-dialog").showModal();
  byId("todo-title").focus();
}

function openProfileEditor(section) {
  byId("profile-dialog-title").textContent = document.body.dataset.role === "doctor"
    ? "Edit patient profile"
    : "Edit your details";
  pendingProfilePicture = null;
  byId("edit-name").value = activeProfile.name;
  byId("edit-age").value = activeProfile.age || "";
  byId("edit-weight").value = activeProfile.weight || "";
  byId("edit-height").value = activeProfile.height || "";
  byId("edit-blood").value = activeProfile.bloodGroup || "";
  byId("edit-contact").value = activeProfile.emergencyContact || "";
  byId("edit-phone").value = activeProfile.emergencyPhone || "";
  byId("profile-photo-input").value = "";
  const hasPhoto = isValidPhotoDataUrl(activeProfile.profilePicture);
  byId("profile-photo-remove").hidden = !hasPhoto;
  byId("profile-photo-summary").textContent = hasPhoto ? "A profile photo is saved. Choose another image to replace it." : "";
  renderAvatar(byId("profile-photo-preview"), activeProfile.name, activeProfile.profilePicture);
  byId("profile-error").hidden = true;
  byId("profile-dialog").showModal();
  const focusTarget = section === "emergency" ? "edit-contact" : section === "photo" ? "profile-photo-input" : "edit-name";
  byId(focusTarget).focus();
}

bindPhotoPicker({
  inputId: "profile-photo-input",
  previewId: "profile-photo-preview",
  removeId: "profile-photo-remove",
  summaryId: "profile-photo-summary",
  getName: () => byId("edit-name").value.trim() || activeProfile.name,
  fallbackInitials: "?",
  onSelect: (dataUrl) => {
    pendingProfilePicture = dataUrl;
  },
  onRemove: () => {
    pendingProfilePicture = "";
  },
  selectedMessage: "Photo selected. Save changes to keep it.",
  removedMessage: "Photo will be removed when you save changes."
});

byId("edit-name").addEventListener("input", () => {
  const previewPhoto = pendingProfilePicture !== null ? pendingProfilePicture : activeProfile.profilePicture;
  if (!isValidPhotoDataUrl(previewPhoto)) {
    renderAvatar(byId("profile-photo-preview"), byId("edit-name").value.trim() || activeProfile.name, "");
  }
});

function getDoctorProfile() {
  if (!doctorProfileId) doctorProfileId = data.activeProfileId;
  return data.profiles.find((profile) => profile.id === doctorProfileId) || data.profiles[0];
}

function renderDoctorWorkspace() {
  const select = byId("doctor-patient-select");
  const previousId = getDoctorProfile().id;
  select.replaceChildren();
  data.profiles.forEach((profile) => {
    const option = document.createElement("option");
    option.value = profile.id;
    option.textContent = `${profile.name}${profile.age ? ` · ${profile.age} years` : ""}`;
    select.append(option);
  });
  select.value = previousId;
  renderDoctorPatientDetails();
  if (!byId("doctor-record-date").value) byId("doctor-record-date").value = todayISO();
}

function renderDoctorPatientDetails() {
  const profile = getDoctorProfile();
  const summary = byId("doctor-patient-summary");
  summary.replaceChildren();
  const identity = document.createElement("div");
  identity.className = "doctor-patient-identity";
  const avatar = document.createElement("div");
  avatar.className = "avatar doctor-patient-avatar";
  avatar.setAttribute("aria-hidden", "true");
  renderAvatar(avatar, profile.name, profile.profilePicture);
  const headingWrap = document.createElement("div");
  const label = document.createElement("span");
  label.className = "eyebrow";
  label.textContent = "ACTIVE PATIENT";
  const title = document.createElement("strong");
  title.className = "doctor-patient-title";
  title.textContent = profile.name;
  headingWrap.append(label, title);
  identity.append(avatar, headingWrap);
  summary.append(identity);
  [
    ["Patient", profile.name],
    ["Age", profile.age ? `${profile.age} years` : "Not added"],
    ["Blood group", profile.bloodGroup || "Not added"],
    ["Records", String(profile.records.length)]
  ].forEach(([label, value]) => {
    const item = document.createElement("p");
    const strong = document.createElement("strong");
    strong.textContent = label;
    item.append(strong, value);
    summary.append(item);
  });

  const records = byId("doctor-patient-records");
  records.replaceChildren();
  if (!profile.records.length) {
    const empty = document.createElement("p");
    empty.className = "empty-message";
    empty.textContent = "No records have been saved for this patient.";
    records.append(empty);
  } else {
    [...profile.records]
      .sort((first, second) => (second.date || "").localeCompare(first.date || ""))
      .forEach((record) => records.append(createRecordEntry(record, false)));
  }
}

function setActiveProfile() {
  activeProfile = data.profiles.find((profile) => profile.id === data.activeProfileId) || data.profiles[0];
  data.activeProfileId = activeProfile.id;
  doctorProfileId = data.activeProfileId;
  render();
}

document.querySelectorAll(".nav-button").forEach((button) => {
  button.addEventListener("click", () => showPage(button.dataset.page));
});

byId("choose-patient").addEventListener("click", () => selectRole("patient"));
byId("choose-doctor").addEventListener("click", () => selectRole("doctor"));
byId("role-switch").addEventListener("click", showRolePicker);

const sideMenu = byId("side-menu");
const sideMenuToggle = byId("side-menu-toggle");
sideMenuToggle.addEventListener("click", () => {
  if (!sideMenu.open) sideMenu.showModal();
  sideMenuToggle.setAttribute("aria-expanded", "true");
});
byId("side-menu-close").addEventListener("click", () => sideMenu.close());
sideMenu.addEventListener("close", () => sideMenuToggle.setAttribute("aria-expanded", "false"));
document.querySelectorAll(".side-menu-link").forEach((button) => {
  button.addEventListener("click", () => {
    showPage(button.dataset.page);
    const targetId = button.dataset.scrollTarget;
    sideMenu.close();
    if (targetId) {
      window.setTimeout(() => byId(targetId).scrollIntoView({ block: "start" }), 0);
    }
  });
});

byId("font-size").addEventListener("change", (event) => {
  const previousSize = data.settings.fontSize;
  data.settings.fontSize = event.target.value;
  if (!saveData()) data.settings.fontSize = previousSize;
  applySettings();
});

byId("high-contrast").addEventListener("change", (event) => {
  const previousValue = data.settings.highContrast;
  data.settings.highContrast = event.target.checked;
  if (!saveData()) data.settings.highContrast = previousValue;
  applySettings();
});

byId("clear-data").addEventListener("click", async () => {
  if (!window.confirm("Clear all saved profiles, medical records, attached files, to-dos, and settings on this device? This cannot be undone.")) return;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.error("Could not clear saved health data:", error);
    showNotice("Your saved data could not be cleared. Check this browser’s storage settings and try again.");
    return;
  }
  const hasAttachments = data.profiles.some((profile) =>
    profile.records.some((record) => record.attachments && record.attachments.length)
  );
  let attachmentClearError = null;
  if (hasAttachments) {
    try {
      await clearStoredAttachments();
    } catch (error) {
      attachmentClearError = error;
      console.error("Could not clear saved record attachments:", error);
    }
  }
  data = structuredClone(sampleData);
  currentSearchQuery = "";
  byId("record-search-query").value = "";
  resetChat();
  setActiveProfile();
  showPage("home");
  if (attachmentClearError) {
    showNotice("Your profile data was cleared, but some attached files could not be removed from this browser.");
  }
});

byId("home-edit-photo").addEventListener("click", () => openProfileEditor("photo"));
byId("settings-edit-profile").addEventListener("click", () => openProfileEditor("profile"));
byId("settings-edit-emergency").addEventListener("click", () => openProfileEditor("emergency"));
byId("record-open-home").addEventListener("click", () => openRecordDialog());
byId("record-files").addEventListener("change", () => {
  const files = Array.from(byId("record-files").files);
  byId("record-file-summary").textContent = files.length
    ? `${files.length} file${files.length === 1 ? "" : "s"} selected: ${files.map((file) => file.name).join(", ")}`
    : "";
});
byId("record-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (recordSaveInProgress) return;
  const title = byId("record-title").value.trim();
  if (!title) {
    byId("record-error").textContent = "Enter a record name before saving.";
    byId("record-error").hidden = false;
    byId("record-title").focus();
    return;
  }

  const files = Array.from(byId("record-files").files);
  if (files.some((file) => !isSupportedRecordFile(file))) {
    byId("record-error").textContent = "Choose non-empty JPG/JPEG, PNG, or PDF files only.";
    byId("record-error").hidden = false;
    byId("record-files").focus();
    return;
  }

  recordSaveInProgress = true;
  const submitButton = byId("record-submit");
  const submitLabel = submitButton.textContent;
  submitButton.disabled = true;
  submitButton.textContent = "Saving...";
  try {
    const wasEditing = Boolean(editingRecord);
    const existingAttachments = wasEditing ? (editingRecord.attachments || []) : [];
    let newAttachments;
    try {
      newAttachments = await storeAttachmentFiles(files);
    } catch (error) {
      showRecordAttachmentError(error);
      return;
    }

    const removedAttachments = existingAttachments.filter((attachment) => attachmentRemovals.has(attachment.id));
    const updatedValues = {
      date: byId("record-date").value || todayISO(),
      title,
      detail: byId("record-detail").value.trim(),
      attachments: [
        ...existingAttachments.filter((attachment) => !attachmentRemovals.has(attachment.id)),
        ...newAttachments
      ]
    };
    const originalValues = editingRecord ? { ...editingRecord } : null;
    if (editingRecord) Object.assign(editingRecord, updatedValues);
    else activeProfile.records.push(updatedValues);
    if (!saveData()) {
      if (editingRecord) Object.assign(editingRecord, originalValues);
      else activeProfile.records.pop();
      try {
        await deleteStoredAttachments(newAttachments.map((attachment) => attachment.id));
      } catch (error) {
        console.error("Could not clean up unsaved record attachments:", error);
        showNotice("The record was not saved, and temporary files could not be removed from this browser.");
      }
      renderRecords();
      byId("record-error").textContent = `This record could not be ${wasEditing ? "updated" : "saved"} on this device. Please check available storage and try again.`;
      byId("record-error").hidden = false;
      return;
    }
    editingRecord = null;
    attachmentRemovals = new Set();
    byId("record-files").value = "";
    renderRecords();
    byId("record-dialog").close();
    try {
      await deleteStoredAttachments(removedAttachments.map((attachment) => attachment.id));
    } catch (error) {
      console.error("Could not remove attachments deleted from a record:", error);
      showNotice("The record was saved, but removed files could not be cleaned up from this browser.");
    }
  } finally {
    recordSaveInProgress = false;
    submitButton.disabled = false;
    submitButton.textContent = submitLabel;
  }
});

byId("condition-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = byId("condition-input").value.trim();
  if (!name) return;
  const condition = { id: `condition-${Date.now()}-${Math.random().toString(16).slice(2)}`, name };
  activeProfile.conditions.push(condition);
  if (!saveData()) {
    activeProfile.conditions.pop();
    renderConditions();
    return;
  }
  byId("condition-input").value = "";
  renderConditions();
});

byId("profile-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = byId("edit-name").value.trim();
  if (!name) {
    byId("profile-error").textContent = "Please enter a name.";
    byId("profile-error").hidden = false;
    byId("edit-name").focus();
    return;
  }

  const previousProfile = { ...activeProfile };
  activeProfile.name = name;
  activeProfile.age = byId("edit-age").value;
  activeProfile.weight = byId("edit-weight").value;
  activeProfile.height = byId("edit-height").value;
  activeProfile.bloodGroup = byId("edit-blood").value.trim();
  activeProfile.emergencyContact = byId("edit-contact").value.trim();
  activeProfile.emergencyPhone = byId("edit-phone").value.trim() || "112";
  if (pendingProfilePicture !== null) {
    activeProfile.profilePicture = pendingProfilePicture;
  }
  if (!saveData()) {
    Object.assign(activeProfile, previousProfile);
    byId("profile-error").textContent = "Your profile could not be saved. Try a smaller photo or check available storage.";
    byId("profile-error").hidden = false;
    return;
  }
  pendingProfilePicture = null;
  byId("profile-dialog").close();
  render();
  if (document.body.dataset.role === "doctor") renderDoctorWorkspace();
});

byId("record-search-form").addEventListener("submit", (event) => {
  event.preventDefault();
  currentSearchQuery = byId("record-search-query").value.trim();
  renderSearchResults(currentSearchQuery);
});
byId("record-search-query").addEventListener("input", (event) => {
  currentSearchQuery = event.target.value.trim();
  renderSearchResults(currentSearchQuery);
});

byId("chat-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const query = byId("chat-query").value.trim();
  if (!query) {
    byId("chat-query").focus();
    return;
  }
  addChatMessage("user", query);
  byId("chat-query").value = "";
  byId("chat-query").focus();
  if (window.HealthAssistant) {
    window.HealthAssistant.respond(query).catch((error) => {
      console.error("Could not respond to chatbot message:", error);
      addChatMessage("assistant", "Sorry, I couldn't complete that. Please try again.");
    });
  } else {
    addChatMessage("assistant", getAssistantResponse(query));
  }
});

document.querySelectorAll("[data-prompt]").forEach((button) => {
  button.addEventListener("click", () => {
    byId("chat-query").value = button.dataset.prompt;
    byId("chat-form").requestSubmit();
  });
});

byId("print-button").addEventListener("click", () => window.print());
byId("add-todo").addEventListener("click", openTodoDialog);
byId("todo-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const title = byId("todo-title").value.trim();
  if (!title) {
    byId("todo-error").textContent = "Please say what you need to remember.";
    byId("todo-error").hidden = false;
    byId("todo-title").focus();
    return;
  }

  const todo = {
    id: `todo-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    title,
    date: byId("todo-date").value,
    time: byId("todo-time").value,
    priority: byId("todo-priority").value,
    done: false
  };
  activeProfile.todos.push(todo);
  if (!saveData()) {
    activeProfile.todos.pop();
    byId("todo-error").textContent = "This to-do could not be saved on this device. Please check available storage and try again.";
    byId("todo-error").hidden = false;
    return;
  }
  byId("todo-dialog").close();
  renderTodos();
});

byId("sos-button").addEventListener("click", () => {
  byId("sos-confirmation").hidden = false;
  byId("sos-cancel").focus();
});
byId("sos-cancel").addEventListener("click", () => {
  byId("sos-confirmation").hidden = true;
  byId("sos-button").focus();
});

window.HealthTodo = {
  addFromAssistant(title, date, time) {
    const normalizedTitle = title.trim();
    if (!normalizedTitle) return false;
    const todo = {
      id: `todo-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      title: normalizedTitle,
      date: date || todayISO(),
      time: time || "09:00",
      priority: "normal",
      done: false
    };
    activeProfile.todos.push(todo);
    if (!saveData()) {
      activeProfile.todos.pop();
      return false;
    }
    renderTodos();
    return true;
  }
};

document.querySelectorAll("[data-close]").forEach((button) => {
  button.addEventListener("click", () => byId(button.dataset.close).close());
});

byId("doctor-patient-select").addEventListener("change", (event) => {
  const selectedProfile = data.profiles.find((profile) => profile.id === event.target.value);
  if (!selectedProfile) {
    renderDoctorWorkspace();
    return;
  }

  const previousActiveProfileId = data.activeProfileId;
  const previousDoctorProfileId = doctorProfileId;
  doctorProfileId = selectedProfile.id;
  data.activeProfileId = selectedProfile.id;
  if (!saveData()) {
    data.activeProfileId = previousActiveProfileId;
    setActiveProfile();
    doctorProfileId = previousDoctorProfileId;
    renderDoctorWorkspace();
    return;
  }
  setActiveProfile();
  renderDoctorPatientDetails();
});

byId("doctor-edit-profile").addEventListener("click", () => openProfileEditor("profile"));

byId("doctor-record-files").addEventListener("change", () => {
  const files = Array.from(byId("doctor-record-files").files);
  byId("doctor-record-file-summary").textContent = files.length
    ? `${files.length} file${files.length === 1 ? "" : "s"} selected: ${files.map((file) => file.name).join(", ")}`
    : "";
});

function resetDoctorNewPatientPhoto() {
  pendingDoctorPatientPhoto = "";
  byId("doctor-patient-photo-input").value = "";
  byId("doctor-patient-photo-remove").hidden = true;
  byId("doctor-patient-photo-summary").textContent = "";
  renderAvatar(byId("doctor-patient-photo-preview"), byId("doctor-patient-name").value.trim(), "", "NP");
}

bindPhotoPicker({
  inputId: "doctor-patient-photo-input",
  previewId: "doctor-patient-photo-preview",
  removeId: "doctor-patient-photo-remove",
  summaryId: "doctor-patient-photo-summary",
  getName: () => byId("doctor-patient-name").value.trim(),
  fallbackInitials: "NP",
  onSelect: (dataUrl) => {
    pendingDoctorPatientPhoto = dataUrl;
  },
  onRemove: () => {
    pendingDoctorPatientPhoto = "";
  },
  selectedMessage: "Photo ready. Create patient to save it.",
  removedMessage: ""
});

byId("doctor-patient-name").addEventListener("input", () => {
  if (!pendingDoctorPatientPhoto) {
    renderAvatar(byId("doctor-patient-photo-preview"), byId("doctor-patient-name").value.trim(), "", "NP");
  }
});

byId("doctor-new-patient-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = byId("doctor-patient-name").value.trim();
  if (!name) {
    byId("doctor-patient-error").textContent = "Enter the patient's name.";
    byId("doctor-patient-error").hidden = false;
    byId("doctor-patient-name").focus();
    return;
  }

  const patient = {
    id: `patient-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    name,
    age: byId("doctor-patient-age").value,
    weight: "",
    height: "",
    bloodGroup: byId("doctor-patient-blood").value.trim(),
    emergencyContact: "",
    emergencyPhone: "112",
    profilePicture: pendingDoctorPatientPhoto,
    conditions: [],
    records: [],
    todos: []
  };
  data.profiles.push(patient);
  data.activeProfileId = patient.id;
  if (!saveData()) {
    data.profiles.pop();
    data.activeProfileId = activeProfile.id;
    byId("doctor-patient-error").textContent = "The patient could not be added. Please check available browser storage and try again.";
    byId("doctor-patient-error").hidden = false;
    return;
  }

  doctorProfileId = patient.id;
  byId("doctor-new-patient-form").reset();
  resetDoctorNewPatientPhoto();
  byId("doctor-patient-error").hidden = true;
  setActiveProfile();
  renderDoctorWorkspace();
  showNotice(`${name} was added to the patient database.`);
});

byId("doctor-record-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const profile = getDoctorProfile();
  const title = byId("doctor-record-title").value.trim();
  const details = byId("doctor-record-details").value.trim();
  if (!title || !details) {
    byId("doctor-record-error").textContent = "Enter both a record title and clinical details.";
    byId("doctor-record-error").hidden = false;
    (title ? byId("doctor-record-details") : byId("doctor-record-title")).focus();
    return;
  }

  const files = Array.from(byId("doctor-record-files").files);
  if (files.some((file) => !isSupportedRecordFile(file))) {
    byId("doctor-record-error").textContent = "Choose non-empty JPG/JPEG, PNG, or PDF files only.";
    byId("doctor-record-error").hidden = false;
    byId("doctor-record-files").focus();
    return;
  }

  const submit = byId("doctor-record-submit");
  submit.disabled = true;
  submit.textContent = "Saving...";
  byId("doctor-record-error").hidden = true;
  try {
    let attachments;
    try {
      attachments = await storeAttachmentFiles(files);
    } catch (error) {
      showRecordAttachmentError(error);
      byId("doctor-record-error").textContent = "The attached files could not be stored. The clinical record was not saved.";
      byId("doctor-record-error").hidden = false;
      return;
    }

    const doctorName = byId("doctor-name").value.trim();
    const recordType = byId("doctor-record-type").value;
    const record = {
      date: byId("doctor-record-date").value || todayISO(),
      title,
      detail: `${recordType}${doctorName ? ` · Recorded by ${doctorName}` : ""}\n${details}`,
      attachments,
      recordType,
      doctorName
    };
    profile.records.push(record);
    if (!saveData()) {
      profile.records.pop();
      try {
        await deleteStoredAttachments(attachments.map((attachment) => attachment.id));
      } catch (error) {
        console.error("Could not clean up unsaved doctor record attachments:", error);
      }
      byId("doctor-record-error").textContent = "This record could not be saved. Please check available browser storage and try again.";
      byId("doctor-record-error").hidden = false;
      return;
    }

    byId("doctor-record-form").reset();
    byId("doctor-record-date").value = todayISO();
    byId("doctor-record-file-summary").textContent = "";
    renderDoctorPatientDetails();
    renderRecords();
    showNotice(`Clinical record saved for ${profile.name}.`);
  } finally {
    submit.disabled = false;
    submit.textContent = "Save to patient database";
  }
});
