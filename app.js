"use strict";

const STORAGE_KEY = "medical-record-keeper-v1";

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
      records: [
        { date: "2026-11-18", title: "Blood pressure check", detail: "Blood pressure was 124/82 at the clinic." },
        { date: "2026-10-30", title: "Last visit", detail: "Routine visit with Dr. Lee. Follow-up in three months." },
        { date: "2026-10-05", title: "Medicine list", detail: "Take one vitamin tablet with breakfast." }
      ],
      todos: [
        { id: "todo-1", title: "Take morning vitamin", date: todayISO(), time: "09:00", done: false },
        { id: "todo-2", title: "Clinic appointment", date: todayISO(), time: "14:30", done: false },
        { id: "todo-3", title: "Pick up prescription", date: tomorrowISO(), time: "11:00", done: false }
      ]
    }
  ]
};

function todayISO() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function tomorrowISO() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function loadData() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return structuredClone(sampleData);
    const parsed = JSON.parse(saved);
    if (!parsed || !Array.isArray(parsed.profiles) || parsed.profiles.length === 0) {
      throw new Error("Saved health data is not in the expected format.");
    }
    return parsed;
  } catch (error) {
    console.error("Could not load saved health data:", error);
    return structuredClone(sampleData);
  }
}

let data = loadData();
let activeProfile = null;
const root = document.documentElement;
const byId = (id) => document.getElementById(id);

function saveData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    byId("reminder-message").hidden = true;
    return true;
  } catch (error) {
    console.error("Could not save health data:", error);
    const notice = byId("reminder-message");
    notice.textContent = "Your change could not be saved. Check that this device has storage available.";
    notice.hidden = false;
    return false;
  }
}

function setActiveProfile() {
  activeProfile = data.profiles.find((profile) => profile.id === data.activeProfileId) || data.profiles[0];
  data.activeProfileId = activeProfile.id;
  render();
}

function applySettings() {
  root.dataset.fontSize = data.settings.fontSize || "normal";
  root.classList.toggle("high-contrast", Boolean(data.settings.highContrast));
  byId("font-size").value = data.settings.fontSize || "normal";
  byId("high-contrast").checked = Boolean(data.settings.highContrast);
}

function formatDate(dateString) {
  if (!dateString) return "Date not set";
  return new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" })
    .format(new Date(`${dateString}T12:00:00`));
}

function renderProfile() {
  byId("profile-name").textContent = activeProfile.name;
  byId("profile-age").textContent = activeProfile.age ? `${activeProfile.age} years` : "Not added";
  byId("profile-weight").textContent = activeProfile.weight ? `${activeProfile.weight} kg` : "Not added";
  byId("profile-height").textContent = activeProfile.height ? `${activeProfile.height} cm` : "Not added";
  byId("profile-blood").textContent = activeProfile.bloodGroup || "Not added";
  byId("profile-contact").textContent = activeProfile.emergencyContact || "Not added";
  byId("profile-phone").textContent = activeProfile.emergencyPhone || "112";
  byId("profile-avatar").textContent = initials(activeProfile.name);
  byId("profile-avatar-dialog").textContent = initials(activeProfile.name);
  byId("sos-blood").textContent = activeProfile.bloodGroup || "Not added";
  byId("sos-contact").textContent = activeProfile.emergencyContact || "Not added";
  const phone = (activeProfile.emergencyPhone || "112").trim();
  byId("emergency-call").href = `tel:${phone.replace(/[^\d+]/g, "") || "112"}`;
  renderProfileRecords();
  renderPrintRecords();
}

function createRecordEntry(record) {
  const article = document.createElement("article");
  article.className = "result-item";
  const title = document.createElement("strong");
  title.textContent = `${record.title} · ${formatDate(record.date)}`;
  const detail = document.createElement("span");
  detail.textContent = record.detail || "No details added.";
  article.append(title, detail);
  return article;
}

function renderProfileRecords() {
  const list = byId("profile-record-list");
  list.replaceChildren();
  if (!activeProfile.records.length) {
    const empty = document.createElement("li");
    empty.className = "empty-message";
    empty.textContent = "No health records yet. Add one when you are ready.";
    list.append(empty);
    return;
  }
  [...activeProfile.records]
    .sort((first, second) => second.date.localeCompare(first.date))
    .forEach((record) => {
      const item = document.createElement("li");
      item.append(createRecordEntry(record));
      list.append(item);
    });
}

function renderPrintRecords() {
  const container = byId("print-record-list");
  container.replaceChildren();
  if (!activeProfile.records.length) {
    container.textContent = "No health records have been added.";
    return;
  }
  activeProfile.records.forEach((record) => {
    container.append(createRecordEntry(record));
  });
}

function initials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase();
}

function renderTodos() {
  const list = byId("todo-list");
  list.replaceChildren();
  const sortedTodos = [...activeProfile.todos].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  const todayTodos = activeProfile.todos.filter((todo) => todo.date === todayISO());
  const doneToday = todayTodos.filter((todo) => todo.done).length;
  byId("today-summary").textContent = todayTodos.length
    ? `Today: ${doneToday} of ${todayTodos.length} done`
    : "Today: nothing planned. You can add a reminder below.";

  if (!sortedTodos.length) {
    const empty = document.createElement("li");
    empty.className = "empty-message";
    empty.textContent = "No reminders yet. Add one when you are ready.";
    list.append(empty);
    return;
  }

  sortedTodos.forEach((todo) => {
    const item = document.createElement("li");
    item.className = `todo-item${todo.done ? " is-done" : ""}`;
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = Boolean(todo.done);
    checkbox.setAttribute("aria-label", `Mark ${todo.title} ${todo.done ? "not done" : "done"}`);
    checkbox.addEventListener("change", () => {
      todo.done = checkbox.checked;
      saveData();
      renderTodos();
      const notice = byId("reminder-message");
      notice.textContent = todo.done ? `Done: ${todo.title}` : `Not done yet: ${todo.title}`;
      notice.hidden = false;
    });

    const copy = document.createElement("div");
    copy.className = "todo-copy";
    const title = document.createElement("strong");
    title.textContent = todo.title;
    const time = document.createElement("time");
    time.dateTime = `${todo.date}T${todo.time}`;
    time.textContent = `${formatDate(todo.date)} at ${todo.time}`;
    copy.append(title, time);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "delete-button";
    remove.setAttribute("aria-label", `Delete ${todo.title}`);
    remove.textContent = "Delete";
    remove.addEventListener("click", () => {
      if (!window.confirm(`Delete "${todo.title}" from this list?`)) return;
      activeProfile.todos = activeProfile.todos.filter((entry) => entry.id !== todo.id);
      saveData();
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

function searchRecords(query) {
  const normalized = query.trim().toLocaleLowerCase();
  const results = byId("search-results");
  results.replaceChildren();
  if (!normalized) {
    results.textContent = "Type a word or phrase to look through this profile's records.";
    results.className = "search-results empty-message";
    return;
  }
  const matches = activeProfile.records.filter((record) =>
    `${record.title} ${record.detail} ${record.date}`.toLocaleLowerCase().includes(normalized)
  );
  results.className = "search-results";
  if (!matches.length) {
    results.textContent = "No matching records found. Try a different word.";
    results.className = "search-results empty-message";
    return;
  }
  matches.forEach((record) => {
    const article = document.createElement("article");
    article.className = "result-item";
    const title = document.createElement("strong");
    title.textContent = `${record.title} · ${formatDate(record.date)}`;
    const detail = document.createElement("span");
    detail.textContent = record.detail;
    article.append(title, detail);
    results.append(article);
  });
}

byId("settings-open").addEventListener("click", () => byId("settings-dialog").showModal());
byId("font-size").addEventListener("change", (event) => {
  data.settings.fontSize = event.target.value;
  saveData();
  applySettings();
});
byId("high-contrast").addEventListener("change", (event) => {
  data.settings.highContrast = event.target.checked;
  saveData();
  applySettings();
});

byId("clear-data").addEventListener("click", () => {
  if (!window.confirm("Clear all saved profiles, reminders, and settings on this device? This cannot be undone.")) return;
  localStorage.removeItem(STORAGE_KEY);
  data = structuredClone(sampleData);
  byId("settings-dialog").close();
  setActiveProfile();
});

byId("profile-open").addEventListener("click", () => byId("profile-view-dialog").showModal());
byId("profile-edit").addEventListener("click", () => {
  byId("edit-name").value = activeProfile.name;
  byId("edit-age").value = activeProfile.age;
  byId("edit-weight").value = activeProfile.weight || "";
  byId("edit-height").value = activeProfile.height || "";
  byId("edit-blood").value = activeProfile.bloodGroup;
  byId("edit-contact").value = activeProfile.emergencyContact;
  byId("edit-phone").value = activeProfile.emergencyPhone || "";
  byId("profile-error").hidden = true;
  byId("profile-dialog").showModal();
  byId("edit-name").focus();
});

byId("profile-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = byId("edit-name").value.trim();
  if (!name) {
    byId("profile-error").textContent = "Please enter a name.";
    byId("profile-error").hidden = false;
    return;
  }
  activeProfile.name = name;
  activeProfile.age = byId("edit-age").value;
  activeProfile.weight = byId("edit-weight").value;
  activeProfile.height = byId("edit-height").value;
  activeProfile.bloodGroup = byId("edit-blood").value.trim();
  activeProfile.emergencyContact = byId("edit-contact").value.trim();
  activeProfile.emergencyPhone = byId("edit-phone").value.trim() || "112";
  saveData();
  byId("profile-dialog").close();
  render();
});

byId("record-open").addEventListener("click", () => {
  byId("record-title").value = "";
  byId("record-date").value = todayISO();
  byId("record-detail").value = "";
  byId("record-error").hidden = true;
  byId("record-dialog").showModal();
  byId("record-title").focus();
});

byId("record-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const title = byId("record-title").value.trim();
  if (!title) {
    byId("record-error").textContent = "Enter a record name before adding it.";
    byId("record-error").hidden = false;
    byId("record-title").focus();
    return;
  }
  const record = {
    date: byId("record-date").value || todayISO(),
    title,
    detail: byId("record-detail").value.trim()
  };
  activeProfile.records.push(record);
  if (!saveData()) {
    activeProfile.records.pop();
    byId("record-error").textContent = "This record could not be saved on this device. Please check available storage and try again.";
    byId("record-error").hidden = false;
    return;
  }
  renderProfileRecords();
  renderPrintRecords();
  byId("record-dialog").close();
});

byId("search-form").addEventListener("submit", (event) => {
  event.preventDefault();
  searchRecords(byId("search-query").value);
});

byId("print-button").addEventListener("click", () => window.print());
byId("add-todo").addEventListener("click", () => {
  byId("todo-title").value = "";
  byId("todo-date").value = todayISO();
  byId("todo-time").value = "09:00";
  byId("todo-error").hidden = true;
  byId("todo-dialog").showModal();
  byId("todo-title").focus();
});

byId("todo-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const title = byId("todo-title").value.trim();
  if (!title) {
    byId("todo-error").textContent = "Please say what you need to remember.";
    byId("todo-error").hidden = false;
    return;
  }
  activeProfile.todos.push({
    id: `todo-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    title,
    date: byId("todo-date").value,
    time: byId("todo-time").value,
    done: false
  });
  saveData();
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
document.querySelectorAll("[data-close]").forEach((button) => {
  button.addEventListener("click", () => byId(button.dataset.close).close());
});

setActiveProfile();
