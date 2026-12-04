"use strict";
(() => {
  const log = byId("chat-log");

  const EMERGENCY = /(chest|heart).*(pain|discomfort|tight|pressure|hurt|heavy)|(pain|discomfort|tight|pressure|heavy).*chest|heart attack|can'?t breathe|short(ness)? of breath|difficulty breathing|trouble breathing|faint|passed out|stroke|slurred|face droop|severe bleeding|unconscious|seizure/i;
  const CHEST = /(chest|heart).*(pain|discomfort|tight|pressure|hurt|heavy)|(pain|discomfort|tight|pressure|heavy).*chest|heart attack/i;
  const STOP = new Set("a an the my me i of on in for to is was what show tell about any do did have has when records record history health please can you give last latest recent previous all list".split(" "));
  const RECORD_WORDS = /record|visit|history|blood|pressure|medicine|medication|vitamin|prescription|report|test|result|appointment|checkup|check-up|\d{4}-\d{2}-\d{2}/i;

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function linkBtn(label, href, cls = "button-secondary") {
    const link = el("a", `button ${cls}`, label);
    link.href = href;
    if (!href.startsWith("tel:")) {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    }
    return link;
  }

  function btn(label, onClick, cls = "button-secondary") {
    const button = el("button", `button ${cls}`, label);
    button.type = "button";
    button.addEventListener("click", onClick);
    return button;
  }

  function scrollEnd() {
    log.lastElementChild?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function addUser(text) {
    const bubble = el("div", "chat-message user-message");
    bubble.append(el("span", "message-label", "You"), el("p", "", text));
    log.append(bubble);
    scrollEnd();
  }

  function addBot(text, alert = false) {
    const bubble = el("div", `chat-message assistant-message${alert ? " bubble-alert" : ""}`);
    bubble.append(el("span", "message-label", "Health companion"));
    if (text) bubble.append(el("p", "", text));
    log.append(bubble);
    scrollEnd();
    return bubble;
  }

  function emergencyPhone() {
    return ((activeProfile.emergencyPhone || "112").replace(/[^\d+]/g, "")) || "112";
  }

  function openTodo(title) {
    const next = new Date(Date.now() + 3600000);
    byId("todo-title").value = title;
    byId("todo-date").value = todayISO();
    byId("todo-time").value = `${String(next.getHours()).padStart(2, "0")}:00`;
    byId("todo-priority").value = "normal";
    byId("todo-error").hidden = true;
    byId("todo-dialog").showModal();
    byId("todo-title").focus();
  }

  function medicalCard() {
    const profile = activeProfile;
    const card = el("div", "med-card");
    card.append(el("p", "", `Name: ${profile.name}`));
    card.append(el("p", "", `Age: ${profile.age ? `${profile.age} years` : "Not added"}`));
    card.append(el("p", "", `Weight: ${profile.weight ? `${profile.weight} kg` : "Not added"} · Height: ${profile.height ? `${profile.height} cm` : "Not added"}`));
    card.append(el("p", "", `Blood group: ${profile.bloodGroup || "Not added"}`));
    card.append(el("p", "", `Emergency contact: ${profile.emergencyContact || "Not added"} (${profile.emergencyPhone || "112"})`));
    const recent = [...profile.records].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
    if (recent.length) {
      card.append(el("p", "", "Recent records:"));
      recent.forEach((record) => card.append(createRecordEntry(record, false)));
    }
    return card;
  }

  const SYMPTOMS = [
    { re: CHEST, label: "Chest pain or pressure", w: 6, chest: true },
    { re: /can'?t breathe|short(ness)? of breath|difficulty breathing|trouble breathing|breathless/i, label: "Trouble breathing", w: 6 },
    { re: /faint|passed out|unconscious|blacked out/i, label: "Fainting or unconsciousness", w: 6 },
    { re: /stroke|slurred|face droop|numb(ness)? on (one|my) side/i, label: "Possible stroke signs", w: 8 },
    { re: /severe bleeding|bleeding (a lot|heavily|won'?t stop)/i, label: "Heavy bleeding", w: 7 },
    { re: /seizure|convulsion/i, label: "Seizure", w: 6 },
    { re: /suicid|kill myself|want to die|end my life|self.?harm|hurt myself/i, label: "Thoughts of self-harm", w: 9 },
    { re: /mental (ep|break|health)|panic|anxiety|anxious|depress|hopeless/i, label: "Mental health distress", w: 4 },
    { re: /\bfever\b|high temperature/i, label: "Fever", w: 2 },
    { re: /vomit|throwing up/i, label: "Vomiting", w: 2 },
    { re: /dizz|light-?headed/i, label: "Dizziness", w: 2 },
    { re: /stomach|abdominal|belly/i, label: "Stomach pain", w: 2 },
    { re: /nausea|nauseous/i, label: "Nausea", w: 1 },
    { re: /headache|migraine/i, label: "Headache", w: 1 },
    { re: /\bcough/i, label: "Cough", w: 1 },
    { re: /\brash\b|itch/i, label: "Rash", w: 1 },
    { re: /infection|\bsick\b|unwell|not feeling well|\bcold\b/i, label: "Feeling unwell", w: 1 },
    { re: /\b(pain|ache|aches|hurts?)\b/i, label: "Pain", w: 1, generic: true }
  ];
  const HEART_HISTORY = /heart|cardiac|angina|stent|bypass|cholesterol|hypertension|high blood pressure/i;
  const OTHER_HISTORY = /diabet|asthma|kidney|stroke|cancer|copd/i;

  function levelFor(score) {
    if (score >= 9) return "Critical";
    if (score >= 7) return "High";
    if (score >= 4) return "Moderate";
    return "Low";
  }

  function assess(text) {
    let hits = SYMPTOMS.filter((symptom) => symptom.re.test(text));
    if (hits.some((symptom) => !symptom.generic)) hits = hits.filter((symptom) => !symptom.generic);
    if (!hits.length) return null;

    const factors = hits.map((symptom) => symptom.label);
    const base = Math.max(...hits.map((symptom) => symptom.w));
    let score = base + Math.min(2, hits.length - 1);
    if (hits.length > 1) factors.push("More than one symptom");
    if (/severe|unbearable|worst|intense|very bad|crushing/i.test(text)) {
      score += 2;
      factors.push("Described as severe");
    }
    if (/mild|slight|a little|a bit/i.test(text)) {
      score -= 1;
      factors.push("Described as mild");
    }
    if (/for (days|a week|weeks)|getting worse|worsening|keeps coming back|since (yesterday|last)/i.test(text)) {
      score += 1;
      factors.push("Lasting or getting worse");
    }

    const age = parseInt(activeProfile.age, 10);
    if (age >= 75) {
      score += 2;
      factors.push("Age 75 or above");
    } else if (age >= 60) {
      score += 1;
      factors.push("Age 60 or above");
    }

    const history = `${activeProfile.conditions?.map((condition) => condition.name).join(" ") || ""} ${activeProfile.records.map((record) => `${record.title} ${record.detail}`).join(" ")}`;
    const chest = hits.some((symptom) => symptom.chest);
    const heartHistory = HEART_HISTORY.test(history);
    if (chest && heartHistory) {
      score += 2;
      factors.push("Heart history in your records");
    } else if (OTHER_HISTORY.test(history)) {
      score += 1;
      factors.push("Relevant history in your records");
    }

    if (EMERGENCY.test(text)) score = Math.max(score, 8);
    const autoSos = chest && heartHistory;
    if (autoSos) score = 10;
    score = Math.max(1, Math.min(10, score));
    return { score, level: levelFor(score), factors, chest, autoSos, condition: window.detectFacilityCondition?.(text) };
  }

  function scoreCard(assessment) {
    const card = el("div", "med-card");
    card.append(el("p", "", `Severity score: ${assessment.score} / 10 (${assessment.level})`));
    const bar = "■".repeat(assessment.score) + "□".repeat(10 - assessment.score);
    const barElement = el("p", "", bar);
    barElement.setAttribute("aria-label", `${assessment.score} out of 10`);
    card.append(barElement);
    card.append(el("p", "", `Based on: ${assessment.factors.join(", ")}`));
    card.append(el("p", "small-note", "This is an estimate to help you decide what to do, not a diagnosis."));
    return card;
  }

  function profileContext() {
    return {
      age: activeProfile.age || null,
      conditions: Array.isArray(activeProfile.conditions) ? activeProfile.conditions.map((item) => item.name).filter(Boolean) : [],
      records: activeProfile.records.map((record) => ({ title: record.title, detail: record.detail, date: record.date }))
    };
  }

  function openCuratedPicker(query, label, band, condition) {
    const handoff = {
      band,
      condition: condition || window.detectFacilityCondition?.(query),
      lat: null,
      lng: null,
      chatContext: query,
      profileContext: profileContext()
    };
    const bot = addBot(`Using what you shared and your saved health details to show several nearby ${label}.`);
    bot.append(el("p", "small-note", "You choose the place. This does not diagnose your condition."));
    bot.append(medicalCard());
    if (typeof window.openFacilityPicker === "function") window.openFacilityPicker(handoff);
  }

  function requestNearby(query, label, band = "same_day", condition) {
    addBot(
      `To find ${label}, I need your approximate location. Continuing requests it from your browser.`,
      false
    );
    const bot = log.lastElementChild;
    bot.append(el("div", "button-row"));
    bot.lastElementChild.append(
      btn("Continue to nearby search", () => openCuratedPicker(query, label, band, condition), "button-primary"),
      btn("Not now", () => addBot("No location was used or shared."))
    );
  }

  function symptomFlow(assessment) {
    const high = assessment.score >= 7;
    let intro;
    if (assessment.score >= 9) {
      intro = "I'm sorry you're feeling this. Based on what you told me, this could be very serious. Please call emergency services now instead of waiting for an appointment.";
    } else if (high) {
      intro = "I'm sorry you're feeling this. This could be serious. If it is strong, spreads, or comes with breathlessness, sweating or fainting, call emergency services now.";
    } else if (assessment.level === "Moderate") {
      intro = "I'm sorry you're not feeling well. This should be checked by a doctor soon. If it gets worse, or you feel faint or short of breath, call emergency services.";
    } else {
      intro = "I'm sorry you're not feeling well. This looks mild right now, but keep an eye on it. If it gets worse, see a doctor.";
    }
    const bot = addBot(intro, high);
    bot.append(scoreCard(assessment));

    if (high) {
      const row = el("div", "button-row");
      row.append(linkBtn(`Call emergency (${emergencyPhone()})`, `tel:${emergencyPhone()}`, "button-danger"));
      bot.append(row);
      if (assessment.autoSos) {
        bot.append(el("p", "", "Chest symptoms plus heart history in your records: I've opened the SOS confirmation for you."));
        byId("sos-button").click();
      }
      bot.append(el("p", "", "Your medical details, to show the medical team:"));
      bot.append(medicalCard());
      requestNearby(
        assessment.chest ? "hospital with cardiology and emergency care" : "hospital emergency care",
        assessment.chest ? "hospitals with heart and emergency care" : "hospitals with emergency care",
        "emergency",
        assessment.condition || (assessment.chest ? "chest_breathing" : undefined)
      );
    } else if (assessment.level === "Moderate") {
      requestNearby("clinic doctor", "clinics", "same_day", assessment.condition);
    } else {
      const row = el("div", "button-row");
      row.append(btn("Find a clinic near me", () => requestNearby("clinic doctor", "clinics", "routine", assessment.condition)));
      bot.append(row);
    }
  }

  function recordsFlow(text) {
    const query = text.toLowerCase();
    const tokens = query.split(/[^a-z0-9\-/]+/).filter((word) => word && !STOP.has(word));
    const sorted = [...activeProfile.records].sort((a, b) => b.date.localeCompare(a.date));
    let list;
    let intro;
    if (!tokens.length) {
      if (!sorted.length) return addBot("You have no saved health records yet. Say \"add record\" to create one.");
      list = /last|latest|recent|previous/.test(query) ? sorted.slice(0, 1) : sorted.slice(0, 5);
      intro = list.length === 1 ? "Your most recent record:" : "Your latest records:";
    } else {
      const scored = sorted.map((record) => {
        const hay = `${record.title} ${record.detail} ${record.date} ${formatDate(record.date)}`.toLowerCase();
        return { record, score: tokens.filter((word) => hay.includes(word)).length };
      }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score);
      list = scored.map((item) => item.record);
      intro = "Here is what I found:";
    }
    if (!list.length) {
      if (!RECORD_WORDS.test(query)) return offTopic();
      return addBot("I couldn't find a matching record. Try a different word or a date like 2026-10-30.");
    }
    const bot = addBot(intro);
    list.forEach((record) => bot.append(createRecordEntry(record, false)));
  }

  function greet() {
    addBot("Hello! I'm your health assistant. What brings you here today?");
  }

  function offTopic() {
    addBot("I'm not a chatbot for fun activities. I'm made for serious medical reasons only. Please tell me a symptom, ask about your health records, or ask for nearby medical help.");
  }

  function navigate(text) {
    if (/setting|text size|contrast/.test(text)) {
      showPage("settings");
      addBot("Opening settings.");
      return true;
    }
    if (/print/.test(text)) {
      showPage("home");
      addBot("Opening the print dialog.");
      byId("print-button").click();
      return true;
    }
    if (/add.*record|new record/.test(text)) {
      showPage("home");
      addBot("Opening the add record form.");
      byId("record-open-home").click();
      return true;
    }
    if (/add.*(reminder|appointment|task)|new reminder/.test(text)) {
      showPage("home");
      addBot("Opening the add to-do form.");
      byId("add-todo").click();
      return true;
    }
    if (/edit.*profile|update.*(profile|weight|height)/.test(text)) {
      showPage("settings");
      addBot("Opening your profile editor.");
      byId("settings-edit-profile").click();
      return true;
    }
    if (/profile|my details|about me/.test(text)) {
      showPage("settings");
      addBot("Opening your account details.");
      return true;
    }
    if (/(show|open|see|view|my|go to).*(reminders?|to-?do|appointments?)/.test(text)) {
      showPage("home");
      byId("todo-heading").scrollIntoView({ behavior: "smooth" });
      addBot("Taking you to your to-do list.");
      return true;
    }
    if (/\bsos\b|emergency contact/.test(text)) {
      showPage("chatbot");
      byId("sos-button").click();
      addBot("Here are your emergency contact options.");
      return true;
    }
    return false;
  }

  function handle(text) {
    const normalized = text.toLowerCase().trim();
    addUser(text);

    const assessment = assess(normalized);
    if (assessment) return symptomFlow(assessment);

    if (/^(hi+|hello+|hey+|hola|namaste|howdy|good (morning|afternoon|evening|day))\b/.test(normalized)) return greet();
    if (/^(thanks|thank you|thx|ok|okay|bye|goodbye|see you)\b/.test(normalized)) {
      return addBot("You're welcome. If you need medical help, tell me what is wrong and I'll guide you.");
    }
    if (/^(help|what can you do|who are you)\b/.test(normalized)) {
      return addBot("I help with serious medical needs only. Try: \"I have chest discomfort\", \"hospitals near me\", \"my last visit\", \"blood pressure\", \"add reminder\" or \"open settings\".");
    }
    if (navigate(normalized)) return;
    if (/pharmac|chemist|medical store/.test(normalized)) return addBot("You can search for nearby pharmacies on Google Maps.").append(linkBtn("Search pharmacies on Google Maps", "https://www.google.com/maps/search/?api=1&query=pharmacy", "button-primary"));
    if (/hospital|emergency room|\ber\b/.test(normalized)) return requestNearby(normalized, "hospitals", "same_day", window.detectFacilityCondition?.(normalized));
    if (/appointment|book|clinic|doctor|nearby|near me|help near/.test(normalized)) return requestNearby(normalized, "clinics", "routine", window.detectFacilityCondition?.(normalized));
    const careCondition = window.detectFacilityCondition?.(normalized);
    if (careCondition) return requestNearby(normalized, "care options", EMERGENCY.test(normalized) ? "emergency" : "same_day", careCondition);
    recordsFlow(text);
  }

  async function respond(text) {
    handle(text);
  }

  window.HealthAssistant = { respond };

  byId("chat-form").addEventListener("submit", (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    const input = byId("chat-query");
    const text = input.value.trim();
    if (!text) {
      input.focus();
      return;
    }
    input.value = "";
    void respond(text);
  }, true);
})();
