"use strict";
(() => {
  const GOOGLE_MAPS_API_KEY = "";
  const hasKey = () => GOOGLE_MAPS_API_KEY && !GOOGLE_MAPS_API_KEY.startsWith("PASTE");

  const log = byId("chat-log");

  const EMERGENCY = /(chest|heart).*(pain|discomfort|tight|pressure|hurt|heavy)|(pain|discomfort|tight|pressure|heavy).*chest|heart attack|can'?t breathe|short(ness)? of breath|difficulty breathing|trouble breathing|faint|passed out|stroke|slurred|face droop|severe bleeding|unconscious|seizure/i;
  const CHEST = /(chest|heart).*(pain|discomfort|tight|pressure|hurt|heavy)|(pain|discomfort|tight|pressure|heavy).*chest|heart attack/i;
  const STOP = new Set("a an the my me i of on in for to is was what show tell about any do did have has when records record history health please can you give last latest recent previous all list".split(" "));
  const RECORD_WORDS = /record|visit|history|blood|pressure|medicine|medication|vitamin|prescription|report|test|result|appointment|checkup|check-up|\d{4}-\d{2}-\d{2}/i;
  let lastPos = null;
  let awaitingTodoDetails = false;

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

  function localDateString(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function parseTodoRequest(text, requireIntent) {
    const intent = /^(?:please\s+)?(?:(?:(?:can|could|would)\s+you(?:\s+please)?(?:\s+help\s+me)?|i\s+(?:need|have|should)\s+to|i\s+(?:want|would like)\s+(?:you\s+)?to)\s+)?(?:add|put|create|make|schedule|plan|set(?:\s+up)?|remind|reminder|book|arrange|remember|don't forget|do not forget)\b/i.test(text);
    if (requireIntent && !intent) return null;

    const source = text.trim();
    const dateMatches = [];
    const timeMatches = [];
    let date = null;
    let time = null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const isoDate = source.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
    const slashDate = source.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(20\d{2}))?\b/);
    const relativeDate = source.match(/\b(day after tomorrow|tomorrow|today|tonight|next week|in \d+ days?|in \d+ weeks?)\b/i);
    const weekday = source.match(/\b(next\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i);

    if (isoDate) {
      const parsed = new Date(Number(isoDate[1]), Number(isoDate[2]) - 1, Number(isoDate[3]));
      if (parsed.getFullYear() === Number(isoDate[1]) && parsed.getMonth() === Number(isoDate[2]) - 1 && parsed.getDate() === Number(isoDate[3])) {
        date = localDateString(parsed);
      }
      dateMatches.push(isoDate[0]);
    } else if (slashDate) {
      const year = Number(slashDate[3] || today.getFullYear());
      const parsed = new Date(year, Number(slashDate[1]) - 1, Number(slashDate[2]));
      if (parsed.getFullYear() === year && parsed.getMonth() === Number(slashDate[1]) - 1 && parsed.getDate() === Number(slashDate[2])) {
        date = localDateString(parsed);
      }
      dateMatches.push(slashDate[0]);
    } else if (relativeDate) {
      const phrase = relativeDate[0].toLowerCase();
      const parsed = new Date(today);
      if (phrase === "tomorrow") parsed.setDate(parsed.getDate() + 1);
      else if (phrase === "day after tomorrow") parsed.setDate(parsed.getDate() + 2);
      else if (phrase === "next week") parsed.setDate(parsed.getDate() + 7);
      else if (phrase === "tonight") {
        time = "20:00";
        timeMatches.push(relativeDate[0]);
      } else {
        const amount = phrase.match(/\d+/);
        parsed.setDate(parsed.getDate() + Number(amount[0]) * (phrase.includes("week") ? 7 : 1));
      }
      date = localDateString(parsed);
      dateMatches.push(relativeDate[0]);
    } else if (weekday) {
      const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
      const target = days.indexOf(weekday[2].toLowerCase());
      let offset = (target - today.getDay() + 7) % 7;
      if (offset === 0) offset = 7;
      const parsed = new Date(today);
      parsed.setDate(parsed.getDate() + offset);
      date = localDateString(parsed);
      dateMatches.push(weekday[0]);
    }

    const clockTime = source.match(/\b(?:at\s*)?(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\b/i);
    const militaryTime = source.match(/\b(?:at\s*)?([01]?\d|2[0-3]):([0-5]\d)\b/i);
    const namedTime = source.match(/\b(noon|midnight|morning|afternoon|evening|tonight)\b/i);
    if (clockTime) {
      let hour = Number(clockTime[1]) % 12;
      if (/p/i.test(clockTime[3])) hour += 12;
      time = `${String(hour).padStart(2, "0")}:${clockTime[2] || "00"}`;
      timeMatches.push(clockTime[0]);
    } else if (militaryTime) {
      time = `${String(Number(militaryTime[1])).padStart(2, "0")}:${militaryTime[2]}`;
      timeMatches.push(militaryTime[0]);
    } else if (namedTime && !time) {
      time = { noon: "12:00", midnight: "00:00", morning: "09:00", afternoon: "14:00", evening: "18:00", tonight: "20:00" }[namedTime[0].toLowerCase()];
      timeMatches.push(namedTime[0]);
    }

    let title = source
      .replace(/^(?:please\s+)?(?:(?:can|could|would)\s+you(?:\s+please)?(?:\s+help\s+me)?\s*)?/i, "")
      .replace(/^remind me(?:\s+to)?\s*/i, "")
      .replace(/^(?:don't|do not)\s+forget\s+(?:to\s+)?/i, "")
      .replace(/^remember\s+(?:to\s+)?/i, "")
      .replace(/^(?:i need to\s+|i have to\s+|i should\s+|i want (?:you )?to\s+|i would like (?:you )?to\s+|(?:add|put|create|make|schedule|plan|set up|set|remind|reminder|book|arrange)\s+)/i, "")
      .replace(/^(?:(?:a|an|the|new|to-?do|task|reminder|list|on|in|to|for|my)\s+)*/i, "")
      .replace(/\b(?:to|on|in)\s+my\s+to-?do\s+list\b/ig, "")
      .replace(/\b(?:to|on|in|into)\s+(?:my\s+)?(?:to-?do|task|reminder)\s+list\b/ig, "")
      .replace(/\b(?:to-?do|task|reminder)\s+list\b/ig, "")
      .replace(/\b(?:on|for)\s+my\s+(?:schedule|calendar|list)\b/ig, "");
    [...dateMatches, ...timeMatches].forEach((match) => {
      title = title.replace(match, "");
    });
    title = title
      .replace(/\b(?:today|tomorrow|tonight|next week|next monday|next tuesday|next wednesday|next thursday|next friday|next saturday|next sunday|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/ig, "")
      .replace(/\b(?:in\s+\d+\s+(?:days?|weeks?))\b/ig, "")
      .replace(/\b(?:at|on|by|for)\s*$/i, "")
      .replace(/^to\s+/i, "")
      .replace(/^[\s:,-]+|[\s:,-]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();

    if (/^(?:something|anything|a task|a reminder|a to-?do|it)$/i.test(title)) title = "";

    if (!date) date = localDateString(today);
    if (!time) {
      if (date === localDateString(today)) {
        const nextHour = new Date();
        nextHour.setHours(nextHour.getHours() + 1, 0, 0, 0);
        if (localDateString(nextHour) !== date) date = localDateString(nextHour);
        time = `${String(nextHour.getHours()).padStart(2, "0")}:00`;
      } else {
        time = "09:00";
      }
    }
    return { title, date, time };
  }

  function addTodoFromChat(text, requireIntent = true) {
    const task = parseTodoRequest(text, requireIntent);
    if (!task) return false;
    if (!task.title) {
      awaitingTodoDetails = true;
      addBot("What should I add to your to-do list? You can include a day and time, like “call the clinic tomorrow at 3 pm.”");
      return true;
    }
    awaitingTodoDetails = false;
    if (!window.HealthTodo || !window.HealthTodo.addFromAssistant(task.title, task.date, task.time)) {
      addBot("I couldn't save that to your to-do list. Please check that this device has available storage and try again.");
      return true;
    }
    addBot(`Added “${task.title}” to your to-do list for ${formatDate(task.date)} at ${task.time}.`);
    return true;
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
    openCuratedPicker(query, label, band, condition);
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
    if (assessment && EMERGENCY.test(normalized)) return symptomFlow(assessment);

    if (awaitingTodoDetails) {
      if (/^(cancel|never mind|nevermind|stop|no)$/i.test(normalized)) {
        awaitingTodoDetails = false;
        return addBot("Okay, I didn't add anything to your to-do list.");
      }
      if (addTodoFromChat(text, false)) return;
    }

    if (addTodoFromChat(text)) return;
    if (assessment) return symptomFlow(assessment);

    if (/^(hi+|hello+|hey+|hola|namaste|howdy|good (morning|afternoon|evening|day))\b/.test(normalized)) return greet();
    if (/^(thanks|thank you|thx|ok|okay|bye|goodbye|see you)\b/.test(normalized)) {
      return addBot("You're welcome. If you need medical help, tell me what is wrong and I'll guide you.");
    }
    if (/^(help|what can you do|who are you)\b/.test(normalized)) {
      return addBot("I help with serious medical needs only. Try: \"I have chest discomfort\", \"hospitals near me\", \"my last visit\", \"blood pressure\", \"add reminder\" or \"open settings\".");
    }
    if (navigate(normalized)) return;
    if (/pharmac|chemist|medical store/.test(normalized)) {
      const href = `https://www.google.com/maps/search/hospital pharmacy/@${encodeURIComponent(lastPos?.lat || 12.9141)},${encodeURIComponent(lastPos?.lng || 74.8560)},14z`;
      const bot = addBot("Pharmacies are not included in the care facility list.");
      bot.append(linkBtn("Search pharmacies on Google Maps", href));
      return;
    }
    if (/hospital|emergency room|\ber\b/.test(normalized)) return requestNearby("hospital", "hospitals", "same_day", window.detectFacilityCondition?.(normalized));
    if (/appointment|book|clinic|doctor|nearby|near me|help near/.test(normalized)) return requestNearby("clinic doctor", "clinics", "routine", window.detectFacilityCondition?.(normalized));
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
