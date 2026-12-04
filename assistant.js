"use strict";
(() => {
  const GOOGLE_MAPS_API_KEY = "PASTE_YOUR_KEY_HERE";
  const hasKey = () => GOOGLE_MAPS_API_KEY && !GOOGLE_MAPS_API_KEY.startsWith("PASTE");

  const log = byId("search-results");
  log.className = "search-results chat-log";
  byId("search-query").placeholder = "Try: I feel chest discomfort";
  document.querySelector(".chat-help").textContent =
    "Ask about your records, find nearby help, or open any part of the app.";

  const EMERGENCY = /(chest|heart).*(pain|discomfort|tight|pressure|hurt|heavy)|(pain|discomfort|tight|pressure|heavy).*chest|heart attack|can'?t breathe|short(ness)? of breath|difficulty breathing|trouble breathing|faint|passed out|stroke|slurred|face droop|severe bleeding|unconscious|seizure/i;
  const MILD = /fever|headache|cough|dizz|nausea|vomit|stomach|ache|pain|rash|sick|unwell|not feeling well|infection|cold\b/i;
  const STOP = new Set("a an the my me i of on in for to is was what show tell about any do did have has when records record history health please can you give last latest recent previous all list".split(" "));

  let lastPos = null;

  // ---------- small helpers ----------
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function linkBtn(label, href, cls = "button-secondary") {
    const a = el("a", `button ${cls}`, label);
    a.href = href;
    if (!href.startsWith("tel:")) { a.target = "_blank"; a.rel = "noopener noreferrer"; }
    return a;
  }
  function btn(label, onClick, cls = "button-secondary") {
    const b = el("button", `button ${cls}`, label);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }
  function scrollEnd() { log.lastElementChild?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
  function addUser(text) { log.append(el("div", "bubble bubble-user", text)); scrollEnd(); }
  function addBot(text, alert = false) {
    const b = el("div", `bubble bubble-bot${alert ? " bubble-alert" : ""}`);
    if (text) b.append(el("p", "", text));
    log.append(b);
    scrollEnd();
    return b;
  }
  const emergencyPhone = () => ((activeProfile.emergencyPhone || "112").replace(/[^\d+]/g, "")) || "112";

  function openTodo(title) {
    const next = new Date(Date.now() + 3600000);
    byId("todo-title").value = title;
    byId("todo-date").value = todayISO();
    byId("todo-time").value = `${String(next.getHours()).padStart(2, "0")}:00`;
    byId("todo-error").hidden = true;
    byId("todo-dialog").showModal();
  }

  // ---------- medical data ----------
  function medicalCard() {
    const p = activeProfile;
    const card = el("div", "med-card");
    card.append(el("p", "", `Name: ${p.name}`));
    card.append(el("p", "", `Age: ${p.age ? p.age + " years" : "Not added"}`));
    card.append(el("p", "", `Weight: ${p.weight ? p.weight + " kg" : "Not added"} · Height: ${p.height ? p.height + " cm" : "Not added"}`));
    card.append(el("p", "", `Blood group: ${p.bloodGroup || "Not added"}`));
    card.append(el("p", "", `Emergency contact: ${p.emergencyContact || "Not added"} (${p.emergencyPhone || "112"})`));
    const recent = [...p.records].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
    if (recent.length) {
      card.append(el("p", "", "Recent records:"));
      recent.forEach((r) => card.append(createRecordEntry(r)));
    }
    return card;
  }

  // ---------- Google Maps ----------
  function getPosition() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error("Geolocation not supported"));
      navigator.geolocation.getCurrentPosition(
        (p) => { lastPos = { lat: p.coords.latitude, lng: p.coords.longitude }; resolve(lastPos); },
        reject,
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    });
  }
  function mapsSearchLink(query, pos) {
    return pos
      ? `https://www.google.com/maps/search/${encodeURIComponent(query)}/@${pos.lat},${pos.lng},14z`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  }
  function km(a, b) {
    const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(h));
  }
  async function searchPlaces(query, pos) {
    const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": GOOGLE_MAPS_API_KEY,
        "X-Goog-FieldMask": "places.displayName,places.formattedAddress,places.location,places.rating,places.internationalPhoneNumber,places.googleMapsUri,places.currentOpeningHours.openNow"
      },
      body: JSON.stringify({
        textQuery: query,
        maxResultCount: 5,
        rankPreference: "DISTANCE",
        languageCode: "en",
        locationBias: { circle: { center: { latitude: pos.lat, longitude: pos.lng }, radius: 20000 } }
      })
    });
    if (!res.ok) throw new Error(`Places API error ${res.status}`);
    return (await res.json()).places || [];
  }
  function placeCard(place, pos) {
    const card = el("div", "place-card");
    const name = place.displayName?.text || "Unnamed place";
    card.append(el("strong", "", name));
    card.append(el("span", "", place.formattedAddress || ""));
    const bits = [];
    if (place.location) bits.push(`${km(pos, { lat: place.location.latitude, lng: place.location.longitude }).toFixed(1)} km away`);
    if (place.currentOpeningHours) bits.push(place.currentOpeningHours.openNow ? "Open now" : "Closed now");
    if (place.rating) bits.push(`Rating ${place.rating}`);
    if (bits.length) card.append(el("p", "", bits.join(" · ")));
    const row = el("div", "button-row");
    if (place.location) row.append(linkBtn("Directions", `https://www.google.com/maps/dir/?api=1&destination=${place.location.latitude},${place.location.longitude}`, "button-primary"));
    if (place.internationalPhoneNumber) row.append(linkBtn("Call", `tel:${place.internationalPhoneNumber.replace(/[^\d+]/g, "")}`));
    if (place.googleMapsUri) row.append(linkBtn("Open in Maps", place.googleMapsUri));
    card.append(row);
    return card;
  }

  async function nearbyFlow(query, label) {
    const bot = addBot(`Looking for ${label} near you. Please allow location access if asked…`);
    let pos;
    try {
      pos = await getPosition();
    } catch (error) {
      console.error(error);
      bot.append(el("p", "", "I couldn't get your location. You can search on Google Maps instead:"));
      bot.append(linkBtn(`Search ${label} on Maps`, mapsSearchLink(query, null), "button-primary"));
      return;
    }
    if (!hasKey()) {
      bot.append(el("p", "", "Add a Google Maps API key in assistant.js to see results here. For now:"));
      bot.append(linkBtn(`Search ${label} on Maps`, mapsSearchLink(query, pos), "button-primary"));
      return;
    }
    try {
      const places = await searchPlaces(query, pos);
      if (!places.length) throw new Error("No places returned");
      bot.append(el("p", "", `Closest ${label}:`));
      places.forEach((p) => bot.append(placeCard(p, pos)));
      const top = places[0].displayName?.text || "clinic";
      const row = el("div", "button-row");
      row.append(btn(`Add appointment reminder: ${top}`, () => openTodo(`Appointment at ${top}`)));
      bot.append(row);
    } catch (error) {
      console.error(error);
      bot.append(el("p", "", "I couldn't load results from Google just now. You can search directly:"));
      bot.append(linkBtn(`Search ${label} on Maps`, mapsSearchLink(query, pos), "button-primary"));
    }
    scrollEnd();
  }

  // ---------- flows ----------
  function emergencyFlow() {
    const bot = addBot("I'm sorry you're feeling this. Chest discomfort can be serious. If it is strong, spreads to your arm, jaw or back, or comes with breathlessness, sweating or nausea, call emergency services now instead of waiting for an appointment. I can't diagnose, but here is what to do:", true);
    const row = el("div", "button-row");
    row.append(linkBtn(`Call emergency (${emergencyPhone()})`, `tel:${emergencyPhone()}`, "button-danger"));
    bot.append(row);
    bot.append(el("p", "", "Your medical details, to show the medical team:"));
    bot.append(medicalCard());
    nearbyFlow("hospital with cardiology and emergency care", "hospitals with heart and emergency care");
  }

  function recordsFlow(text) {
    const t = text.toLowerCase();
    const tokens = t.split(/[^a-z0-9\-/]+/).filter((w) => w && !STOP.has(w));
    const sorted = [...activeProfile.records].sort((a, b) => b.date.localeCompare(a.date));
    if (!sorted.length) return addBot("You have no saved health records yet. Say \"add record\" to create one.");
    let list;
    let intro;
    if (!tokens.length) {
      list = /last|latest|recent|previous/.test(t) ? sorted.slice(0, 1) : sorted.slice(0, 5);
      intro = list.length === 1 ? "Your most recent record:" : "Your latest records:";
    } else {
      const scored = sorted.map((r) => {
        const hay = `${r.title} ${r.detail} ${r.date} ${formatDate(r.date)}`.toLowerCase();
        return { r, score: tokens.filter((w) => hay.includes(w)).length };
      }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
      list = scored.map((x) => x.r);
      intro = "Here is what I found:";
    }
    if (!list.length) {
      return addBot("I couldn't find a matching record. Try a different word or a date like 2026-10-30, or say \"history\" to see everything.");
    }
    const bot = addBot(intro);
    list.forEach((r) => bot.append(createRecordEntry(r)));
    scrollEnd();
  }

  function navigate(t) {
    const go = (msg, fn) => { addBot(msg); fn(); return true; };
    if (/setting|text size|contrast/.test(t)) return go("Opening settings.", () => byId("settings-open").click());
    if (/print/.test(t)) return go("Opening the print dialog.", () => byId("print-button").click());
    if (/add.*record|new record/.test(t)) return go("Opening the add record form.", () => byId("record-open").click());
    if (/add.*(reminder|appointment|task)|new reminder/.test(t)) return go("Opening the add reminder form.", () => byId("add-todo").click());
    if (/edit.*profile|update.*(profile|weight|height)/.test(t)) return go("Opening your profile editor.", () => { byId("profile-open").click(); byId("profile-edit").click(); });
    if (/profile|my details|about me/.test(t)) return go("Opening your profile.", () => byId("profile-open").click());
    if (/(show|open|see|view|my|go to).*(reminders?|to-?do|appointments?)/.test(t)) return go("Taking you to your to-do list.", () => byId("todo-heading").scrollIntoView({ behavior: "smooth" }));
    if (/\bsos\b/.test(t)) return go("Taking you to the emergency button.", () => { byId("sos-heading").scrollIntoView({ behavior: "smooth" }); byId("sos-button").click(); });
    return false;
  }

  function handle(text) {
    const t = text.toLowerCase();
    addUser(text);
    if (EMERGENCY.test(t)) return emergencyFlow();
    if (navigate(t)) return;
    if (/pharmac|chemist|medical store/.test(t)) return nearbyFlow("pharmacy", "pharmacies");
    if (/hospital|emergency room|\ber\b/.test(t)) return nearbyFlow("hospital", "hospitals");
    if (/appointment|book|clinic|doctor|nearby|near me|help near/.test(t)) return nearbyFlow("clinic doctor", "clinics");
    if (MILD.test(t)) {
      addBot("I'm sorry you're not feeling well. I can't diagnose, but a doctor can check this. If it gets worse or you feel faint or short of breath, call emergency services. Here are clinics near you:");
      return nearbyFlow("clinic doctor", "clinics");
    }
    if (/^(hi|hello|hey|help)\b/.test(t)) {
      return addBot("Hi! You can say things like \"I have chest discomfort\", \"hospitals near me\", \"my last visit\", \"blood pressure\", \"add reminder\" or \"open settings\".");
    }
    recordsFlow(text);
  }

  // ---------- wiring ----------
  // Capture on the parent so this runs before the old record-only search handler.
  byId("search-form").parentElement.addEventListener("submit", (event) => {
    if (event.target.id !== "search-form") return;
    event.preventDefault();
    event.stopPropagation();
    const input = byId("search-query");
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    handle(text);
  }, true);

  const chips = el("div", "chip-row");
  chips.setAttribute("aria-label", "Quick questions");
  [["I have chest discomfort", "Chest discomfort"], ["Hospitals near me", "Hospitals near me"], ["My last visit", "My last visit"], ["Open reminders", "My reminders"]]
    .forEach(([text, label]) => chips.append(btn(label, () => handle(text))));
  byId("search-form").after(chips);

  addBot("Hi! I can look up your records, find nearby help, and open any part of the app. What do you need?");
})();
