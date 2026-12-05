"use strict";
(() => {
  const GOOGLE_MAPS_API_KEY = "";
  const hasKey = () => GOOGLE_MAPS_API_KEY && !GOOGLE_MAPS_API_KEY.startsWith("PASTE");
  const AMBULANCE_NUMBER = "112"; // 112 works across India; change to 108 or 102 if you prefer

  const log = byId("chat-log");

  const EMERGENCY = /(chest|heart).*(pain|discomfort|tight|pressure|hurt|heavy)|(pain|discomfort|tight|pressure|heavy).*chest|heart attack|can'?t breathe|short(ness)? of breath|difficulty breathing|trouble breathing|faint|passed out|stroke|slurred|face droop|severe bleeding|unconscious|seizure/i;
  const CHEST = /(chest|heart).*(pain|discomfort|tight|pressure|hurt|heavy)|(pain|discomfort|tight|pressure|heavy).*chest|heart attack/i;
  const STOP = new Set("medical saved all everything notes note show see view display open get give find my me a an the i of on in for to is was what show tell about any do did have has when records record history health please can you give last latest recent previous all list".split(" "));
  const RECORD_WORDS = /record|visit|history|blood|pressure|medicine|medication|vitamin|prescription|report|test|result|appointment|checkup|check-up|\d{4}-\d{2}-\d{2}/i;
  let lastPos = null;
  let awaitingTodoDetails = false;
  let awaitingRecordDetails = false;
  let lastTopic = "";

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
      addBot("What should I add? Include a day and time if you like, e.g. “call the clinic tomorrow at 3 pm.”");
      return true;
    }
    awaitingTodoDetails = false;
    if (!window.HealthTodo || !window.HealthTodo.addFromAssistant(task.title, task.date, task.time)) {
      addBot("I couldn't save that. Please check your device storage and try again.");
      return true;
    }
    addBot(`Added to your to-do list: “${task.title}”, ${formatDate(task.date)} at ${task.time}.`);
    return true;
  }


  const RECORD_INTENT = /^(?:(?:ok(?:ay)?|yes|yeah|yep|also|and|then|now|please|pls|hey|so)[\s,]+)*(?:(?:can|could|would)\s+you\s+(?:please\s+)?)?(?:i\s+(?:want|need|would like)\s+(?:you\s+)?to\s+)?(?:add|save|put|store|log|create|write|note)\b/i;
  const RECORD_NOUN = /\brecords?\b|health book/i;

  function isRecordRequest(text) {
    if (/\b(?:to-?do|reminder|task)\b/i.test(text) || !RECORD_NOUN.test(text)) return false;
    if (/^(?:what|which|how|when|why|where|who|remind|don'?t forget|do not forget)\b/i.test(text)) return false;
    return RECORD_INTENT.test(text) || /\b(?:add|save|put|store|log)\b.*\b(?:records?|health book)\b/i.test(text) || /^(?:new|a new) (?:medical )?record\b/i.test(text);
  }

  function recordContent(text) {
    const lead = text.trim().match(/^(.*?)[\s,;.\-]*\b(?:and\s+|then\s+|please\s+)*(?:add|save|put|store|log)\b\s*(?:it|this|that|these|those)?\b[^]*?\b(?:records?|health book)\b[^]*$/i);
    if (lead) {
      const before = lead[1]
        .replace(/^(?:(?:ok(?:ay)?|yes|yeah|yep|also|and|then|now|please|pls|hey|so)[\s,]+)+/i, "")
        .replace(/[\s,;.\-]+$/g, "")
        .trim();
      if (before.length > 2 && !/^(?:ok(?:ay)?|yes|yeah|yep|also|and|then|now|please|pls|hey|so|can you|could you|would you)$/i.test(before)) return before;
    }
    let t = text.trim()
      .replace(/^(?:(?:ok(?:ay)?|yes|yeah|yep|also|and|then|now|please|pls|hey|so)[\s,]+)+/i, "")
      .replace(RECORD_INTENT, "")
      .replace(/\b(?:in|into|to|on)\s+(?:my\s+|the\s+)?(?:new\s+)?(?:medical\s+|health\s+)?(?:records?|health book)\b/ig, "")
      .replace(/^\s*(?:a\s+|an\s+|the\s+|new\s+)?(?:medical\s+)?records?\s*(?:of|for|about|that|:)?\s*/i, "")
      .replace(/[\s,]+(?:please|pls|thanks|thank you)\s*$/i, "")
      .replace(/^[\s:,.-]+|[\s:,.-]+$/g, "")
      .replace(/\s+/g, " ");
    if (/^(?:it|this|that|these|those)$/i.test(t)) t = "";
    return t;
  }

  function capitalize(value) {
    return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
  }

  function saveChatRecord(content) {
    const detail = capitalize(content.trim());
    let title = capitalize(detail
      .replace(/^(?:i\s+(?:had|have|got|am having|was having|feel|felt|am feeling|am suffering from|suffer from)|i'?m\s+having|i'?ve\s+had|i'?ve\s+got)\s+(?:a|an|some|the)?\s*/i, "")
      .trim()) || detail;
    if (title.length > 48) {
      title = title.slice(0, 48).replace(/\s+\S*$/, "");
      if (!title) title = detail.slice(0, 48);
      title += "…";
    }
    const record = {
      date: todayISO(),
      title,
      detail: title === detail ? "Added from the health companion." : detail,
      attachments: []
    };
    activeProfile.records.push(record);
    if (!saveData()) {
      activeProfile.records.pop();
      addBot("I couldn't save that record. Please check your device storage and try again.");
      return;
    }
    renderRecords();
    addBot(`Saved to your medical records: “${title}”.`);
  }

  function recordFromChat(text, previous) {
    awaitingRecordDetails = false;
    const content = recordContent(text) || previous || lastTopic;
    if (!content) {
      awaitingRecordDetails = true;
      addBot("What should I save? For example: “blood pressure 130/80 today.”");
      return;
    }
    saveChatRecord(content);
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
    { re: /cough(ing)? (up )?blood|blood in (my )?(cough|sputum|phlegm)|vomit(ing)? blood/i, label: "Coughing or vomiting blood", w: 8 },
    { re: /broken|fractur|dislocat|bone.*(stick|show|visible)/i, label: "Possible broken bone", w: 7, injury: true },
    { re: /\b(leg|arm|ankle|knee|wrist|foot|hip|shoulder|neck|back|head|hand|finger|toe)\b.*\b(injur|sprain|twist|swollen|swelling|wound|crush|bruis)|\b(injur(y|ed|ies)|accident|crash|fell|fall|fallen|twisted)\b/i, label: "Injury", w: 5, injury: true },
    { re: /\bcut\b|\bwound\b|\bburn(t|ed|s)?\b/i, label: "Cut or burn", w: 3, injury: true },
    { re: /mental (ep|break|health)|panic|anxiety|anxious|depress|hopeless/i, label: "Mental health distress", w: 4 },
    { re: /weight loss|losing weight|night sweats/i, label: "Weight loss or night sweats", w: 3 },
    { re: /\bfever\b|high temperature/i, label: "Fever", w: 2 },
    { re: /vomit|throwing up/i, label: "Vomiting", w: 2 },
    { re: /dizz|light-?headed/i, label: "Dizziness", w: 2 },
    { re: /stomach|abdominal|belly/i, label: "Stomach pain", w: 2 },
    { re: /\bcough/i, label: "Cough", w: 2 },
    { re: /nausea|nauseous/i, label: "Nausea", w: 1 },
    { re: /headache|migraine/i, label: "Headache", w: 1 },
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

  function durationDays(text) {
    const nums = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, few: 3, several: 4, many: 4 };
    const unit = { day: 1, week: 7, month: 30, year: 365 };
    let max = 0;
    const re = /\b(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|few|several|many)\s*(day|week|month|year)s?\b/gi;
    let m;
    while ((m = re.exec(text))) {
      const n = /^\d+$/.test(m[1]) ? Number(m[1]) : nums[m[1].toLowerCase()];
      max = Math.max(max, n * unit[m[2].toLowerCase()]);
    }
    if (/\b(for|since)\s+(many |several )?(months|years)\b|\bmonths\b.*\bstraight\b/i.test(text)) max = Math.max(max, 90);
    return max;
  }

  function startAmbulanceCall(bot) {
    const box = el("div", "med-card");
    const status = el("p", "", "");
    let left = 5;
    let finished = false;
    let timer = null;
    const stop = () => { finished = true; clearInterval(timer); };
    const dial = () => {
      if (finished) return;
      stop();
      status.textContent = `Calling ambulance (${AMBULANCE_NUMBER})…`;
      window.location.href = `tel:${AMBULANCE_NUMBER}`;
    };
    status.textContent = `Calling ambulance (${AMBULANCE_NUMBER}) in ${left}…`;
    timer = setInterval(() => {
      left -= 1;
      if (left <= 0) dial();
      else status.textContent = `Calling ambulance (${AMBULANCE_NUMBER}) in ${left}…`;
    }, 1000);
    const row = el("div", "button-row");
    const now = linkBtn(`Call ambulance now (${AMBULANCE_NUMBER})`, `tel:${AMBULANCE_NUMBER}`, "button-danger");
    now.addEventListener("click", stop);
    row.append(now, btn("Cancel", () => {
      stop();
      status.textContent = "Call cancelled. Tap “Call ambulance now” when ready.";
    }));
    box.append(status, row);
    bot.append(box);
  }

  function assess(text) {
    let hits = SYMPTOMS.filter((symptom) => symptom.re.test(text));
    if (hits.some((symptom) => !symptom.generic)) hits = hits.filter((symptom) => !symptom.generic);
    if (!hits.length) return null;

    const factors = hits.map((symptom) => symptom.label);
    const base = Math.max(...hits.map((symptom) => symptom.w));
    let score = base + Math.min(2, hits.length - 1);
    if (hits.length > 1) factors.push("More than one symptom");
    if (/severe|unbearable|worst|intense|very bad|crushing|terrible/i.test(text)) {
      score += 2;
      factors.push("Described as severe");
    }
    if (/mild|slight|a little|a bit/i.test(text)) {
      score -= 1;
      factors.push("Described as mild");
    }
    if (/can'?t (walk|stand|move|put weight)|bone|deformed|crushed|numb/i.test(text) && hits.some((s) => s.injury)) {
      score += 3;
      factors.push("Can't use the injured part");
    }

    const days = durationDays(text);
    let chronic = false;
    if (days >= 90) { score += 4; factors.push("Lasting 3 months or more"); chronic = true; }
    else if (days >= 21) { score += 3; factors.push("Lasting 3 weeks or more"); chronic = true; }
    else if (days >= 7) { score += 1; factors.push("Lasting a week or more"); }
    if (/getting worse|worsening|keeps coming back/i.test(text)) {
      score += 1;
      factors.push("Getting worse");
    }
    if (chronic) score = Math.max(score, 6);

    const age = parseInt(activeProfile.age, 10);
    if (age >= 75) { score += 2; factors.push("Age 75 or above"); }
    else if (age >= 60) { score += 1; factors.push("Age 60 or above"); }

    const history = activeProfile.records.map((record) => `${record.title} ${record.detail}`).join(" ");
    const chest = hits.some((symptom) => symptom.chest);
    const injury = hits.some((symptom) => symptom.injury);
    const heartHistory = HEART_HISTORY.test(history);
    if (chest && heartHistory) { score += 2; factors.push("Heart history in your records"); }
    else if (OTHER_HISTORY.test(history)) { score += 1; factors.push("Relevant history in your records"); }

    if (EMERGENCY.test(text)) score = Math.max(score, 8);
    const heartAttack = /heart attack|crushing chest/i.test(text) || (chest && /severe|crushing|unbearable|worst/i.test(text)) || (chest && heartHistory);
    if (heartAttack) score = 10;
    score = Math.max(1, Math.min(10, score));

    const urgent = score >= 9 || (score >= 7 && base >= 4);
    return { score, level: levelFor(score), factors, chest, injury, chronic: chronic && !urgent, urgent, autoCall: score >= 9 };
  }

  function scoreCard(assessment) {
    const card = el("div", "med-card");
    card.append(el("p", "", `Severity: ${assessment.score}/10 (${assessment.level})`));
    const bar = "■".repeat(assessment.score) + "□".repeat(10 - assessment.score);
    const barElement = el("p", "", bar);
    barElement.setAttribute("aria-label", `${assessment.score} out of 10`);
    card.append(barElement);
    card.append(el("p", "", `Based on: ${assessment.factors.join(", ")}`));
    card.append(el("p", "small-note", "Estimate only, not a diagnosis."));
    return card;
  }

  function getPosition() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error("Geolocation not supported"));
      navigator.geolocation.getCurrentPosition(
        (position) => {
          lastPos = { lat: position.coords.latitude, lng: position.coords.longitude };
          resolve(lastPos);
        },
        reject,
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    });
  }

  function mapsSearchLink(query, position) {
    return position
      ? `https://www.google.com/maps/search/${encodeURIComponent(query)}/@${position.lat},${position.lng},14z`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  }

  function km(a, b) {
    const r = Math.PI / 180;
    const dLat = (b.lat - a.lat) * r;
    const dLng = (b.lng - a.lng) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(h));
  }

  async function searchPlaces(query, position) {
    const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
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
        locationBias: { circle: { center: { latitude: position.lat, longitude: position.lng }, radius: 20000 } }
      })
    });
    if (!response.ok) throw new Error(`Places API error ${response.status}`);
    return (await response.json()).places || [];
  }

  function placeCard(place, position) {
    const card = el("div", "place-card");
    const name = place.displayName?.text || "Unnamed place";
    card.append(el("strong", "", name));
    card.append(el("span", "", place.formattedAddress || ""));
    const bits = [];
    if (place.location) bits.push(`${km(position, { lat: place.location.latitude, lng: place.location.longitude }).toFixed(1)} km away`);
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
    const bot = addBot(`Looking for ${label} near you…`);
    let position;
    try {
      position = await getPosition();
    } catch (error) {
      console.error(error);
      bot.append(el("p", "", "Couldn't get your location. Try Google Maps:"));
      bot.append(linkBtn(`Search ${label} on Maps`, mapsSearchLink(query, null), "button-primary"));
      return;
    }
    if (!hasKey()) {
      bot.append(el("p", "", "Open Google Maps for results:"));
      bot.append(linkBtn(`Search ${label} on Maps`, mapsSearchLink(query, position), "button-primary"));
      return;
    }
    try {
      const places = await searchPlaces(query, position);
      if (!places.length) throw new Error("No places returned");
      bot.append(el("p", "", `Closest ${label}:`));
      places.forEach((place) => bot.append(placeCard(place, position)));
      const top = places[0].displayName?.text || "clinic";
      const row = el("div", "button-row");
      row.append(btn(`Add appointment reminder: ${top}`, () => openTodo(`Appointment at ${top}`)));
      bot.append(row);
    } catch (error) {
      console.error(error);
      bot.append(el("p", "", "Couldn't load results. Try Google Maps:"));
      bot.append(linkBtn(`Search ${label} on Maps`, mapsSearchLink(query, position), "button-primary"));
    }
  }

  function requestNearby(query, label) {
    addBot(`Find ${label} near you? This uses your location.`, false);
    const bot = log.lastElementChild;
    bot.append(el("div", "button-row"));
    bot.lastElementChild.append(
      btn("Search nearby", () => nearbyFlow(query, label), "button-primary"),
      btn("Not now", () => addBot("Okay, no location used."))
    );
  }

  function symptomFlow(assessment) {
    const urgent = assessment.urgent;
    let intro;
    if (assessment.autoCall) {
      intro = "I'm here with you. This sounds like an emergency, so I'm calling an ambulance. Stay calm and stay where you are.";
    } else if (urgent) {
      intro = "This could be serious. Please call emergency services now, especially if it's worsening or you feel breathless, sweaty or faint.";
    } else if (assessment.chronic) {
      intro = "A problem lasting this long needs a proper check. Please see a doctor in the next day or two.";
    } else if (assessment.level === "Moderate") {
      intro = "This should be checked by a doctor soon. If it worsens, call emergency services.";
    } else {
      intro = "This looks mild for now. Keep an eye on it and see a doctor if it worsens.";
    }
    const bot = addBot(intro, urgent);
    bot.append(scoreCard(assessment));

    if (assessment.autoCall) startAmbulanceCall(bot);

    if (urgent) {
      if (!assessment.autoCall) {
        const row = el("div", "button-row");
        row.append(linkBtn(`Call ambulance (${AMBULANCE_NUMBER})`, `tel:${AMBULANCE_NUMBER}`, "button-danger"));
        bot.append(row);
      }
      if (assessment.chest) {
        bot.append(el("p", "", "Meanwhile: sit still, loosen tight clothing and unlock your door. Don't drive. If you're not allergic, chew one regular aspirin."));
      } else if (assessment.injury) {
        bot.append(el("p", "", "Meanwhile: keep the injured part still, press a clean cloth on any bleeding, stay warm, and avoid food or drink."));
      }
      const contactRow = el("div", "button-row");
      contactRow.append(btn("Call my emergency contact", () => byId("sos-button").click()));
      bot.append(contactRow);
      bot.append(el("p", "", "Details for the medical team:"));
      bot.append(medicalCard());
      requestNearby(
        assessment.chest ? "hospital with cardiology and emergency care" : assessment.injury ? "hospital orthopedic emergency care" : "hospital emergency care",
        "hospitals with emergency care"
      );
    } else if (assessment.chronic || assessment.level === "Moderate") {
      requestNearby("clinic doctor", "clinics");
      const row = el("div", "button-row");
      row.append(btn("Add appointment reminder", () => openTodo("Book a doctor appointment")));
      bot.append(row);
    } else {
      const row = el("div", "button-row");
      row.append(btn("Find a clinic near me", () => requestNearby("clinic doctor", "clinics")));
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
      if (!sorted.length) return addBot("No records yet. Say “add record …” to save one.");
      list = /last|latest|recent|previous/.test(query) ? sorted.slice(0, 1) : sorted.slice(0, 5);
      intro = list.length === 1 ? "Latest record:" : "Latest records:";
    } else {
      const scored = sorted.map((record) => {
        const hay = `${record.title} ${record.detail} ${record.date} ${formatDate(record.date)}`.toLowerCase();
        return { record, score: tokens.filter((word) => hay.includes(word)).length };
      }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score);
      list = scored.map((item) => item.record);
      intro = "Found:";
    }
    if (!list.length) {
      if (!RECORD_WORDS.test(query)) return offTopic();
      return addBot("No matching record. Try another word or a date.");
    }
    const bot = addBot(intro);
    list.forEach((record) => bot.append(createRecordEntry(record, false)));
  }

  function documentsFlow(text) {
    const asksWhatToBring = /\b(?:what|which|should i|do i need|need to know|checklist)\b.*\b(?:bring|carry|take|pack)\b/i.test(text);
    const mentionsDocuments = /\b(?:documents?|paperwork|papers?|forms?|id|identity card|insurance card|medical records?)\b/i.test(text);
    const mentionsVisit = /\b(?:appointment|visit|doctor|clinic|hospital|specialist|check-?up|blood test|blood work|blood check|lab test|blood pressure|hypertension|serious problem|urgent|emergency|severe|sudden|rapidly worsening|getting worse|major problem)\b/i.test(text);
    const saysDocumentsToBring = /\b(?:documents?|paperwork|papers?|forms?)\b.*\b(?:to bring|to carry|to take)\b/i.test(text);
    if (!(asksWhatToBring && (mentionsDocuments || mentionsVisit) || saysDocumentsToBring || mentionsDocuments && mentionsVisit)) return false;

    const bloodTest = /\b(?:blood\s+(?:test|work|check(?:[\s-]?up)?)|lab(?:oratory)?\s+test)\b/i.test(text);
    const bloodPressureVisit = /\b(?:blood pressure|hypertension)\b/i.test(text);
    const seriousConcern = /\b(?:serious|urgent|emergency|severe|sudden|rapidly worsening|getting worse|major problem)\b/i.test(text);
    let response;
    if (seriousConcern) {
      response = "If this is severe, sudden or worsening, get urgent care now and don't delay for paperwork. If it won't delay care, bring photo ID, insurance details, your medicine and allergy list, and recent records.";
    } else if (bloodPressureVisit) {
      response = "For a blood pressure check, bring:\n" +
        "• Recent home readings with dates and times\n" +
        "• Your medicines and supplements with doses\n" +
        "• Recent test results, photo ID and insurance details\n\n" +
        "Follow your clinician's advice and don't change medicines based on home readings alone.";
    } else if (bloodTest) {
      response = "For a blood test, bring:\n" +
        "• The lab order, if you have one\n" +
        "• Photo ID and insurance card\n" +
        "• Earlier results and any referral\n" +
        "• Your medicines and allergy list\n\n" +
        "Follow the lab's fasting instructions.";
    } else {
      response = "For a routine visit, bring:\n" +
        "• Photo ID and insurance card\n" +
        "• Appointment confirmation and any referral\n" +
        "• Recent results and medical records\n" +
        "• Your medicines, doses and allergies\n" +
        "• Symptom notes and questions\n\n" +
        "Requirements vary, so check with the clinic.";
    }

    const bot = addBot(response);
    if (seriousConcern) {
      bot.append(el("p", "", "Call your emergency contact? You'll confirm the number first."));
      const actions = el("div", "button-row");
      actions.append(btn("Review call options", () => byId("sos-button").click(), "button-danger"));
      bot.append(actions);
    }
    const recent = [...activeProfile.records]
      .sort((first, second) => (second.date || "").localeCompare(first.date || ""))
      .slice(0, 3);
    if (recent.length) {
      bot.append(el("p", "", `Relevant records: ${recent.map((record) => `${record.title} (${formatDate(record.date)})`).join("; ")}${seriousConcern ? ", only if it won't delay care" : ""}.`));
    }
    if (!seriousConcern && !bloodPressureVisit && !bloodTest) {
      bot.append(el("p", "small-note", "In an emergency, get care first."));
    }
    return true;
  }

  function greet() {
    addBot("Hello! What brings you here today?");
  }

  function offTopic() {
    addBot("I'm here for medical help only. Tell me a symptom, ask about your records, or ask for nearby care.");
  }

  function navigate(text) {
    if (/setting|text size|contrast/.test(text)) {
      showPage("settings");
      addBot("Opening settings.");
      return true;
    }
    if (/print/.test(text)) {
      showPage("home");
      addBot("Opening print.");
      byId("print-button").click();
      return true;
    }
    if (/add.*(reminder|appointment|task)|new reminder/.test(text)) {
      showPage("home");
      addBot("Opening the to-do form.");
      byId("add-todo").click();
      return true;
    }
    if (/edit.*profile|update.*(profile|weight|height)/.test(text)) {
      showPage("settings");
      addBot("Opening your profile.");
      byId("settings-edit-profile").click();
      return true;
    }
    if (/profile|my details|about me/.test(text)) {
      showPage("settings");
      addBot("Opening your details.");
      return true;
    }
    if (/(show|open|see|view|my|go to).*(reminders?|to-?do|appointments?)/.test(text)) {
      showPage("home");
      byId("todo-heading").scrollIntoView({ behavior: "smooth" });
      addBot("Here's your to-do list.");
      return true;
    }
    if (/\bsos\b|emergency contact/.test(text)) {
      showPage("chatbot");
      byId("sos-button").click();
      addBot("Your emergency contact options:");
      return true;
    }
    return false;
  }

  function handle(text) {
    const normalized = text.toLowerCase().trim();
    addUser(text);

    const previousTopic = lastTopic;
    if (!isRecordRequest(normalized) && !awaitingRecordDetails && !/^(hi+|hello+|hey+|hola|namaste|howdy|good (morning|afternoon|evening|day)|thanks|thank you|thx|ok|okay|bye|goodbye|see you|help)\b/.test(normalized)) {
      lastTopic = text.trim();
    }

    if (isRecordRequest(normalized)) return recordFromChat(text, previousTopic);

    const assessment = assess(normalized);
    if (assessment && (EMERGENCY.test(normalized) || assessment.urgent)) return symptomFlow(assessment);

    if (awaitingRecordDetails) {
      if (/^(cancel|never mind|nevermind|stop|no)$/i.test(normalized)) {
        awaitingRecordDetails = false;
        return addBot("Okay, nothing saved.");
      }
      awaitingRecordDetails = false;
      return saveChatRecord(capitalize(text.trim()));
    }

    if (awaitingTodoDetails) {
      if (/^(cancel|never mind|nevermind|stop|no)$/i.test(normalized)) {
        awaitingTodoDetails = false;
        return addBot("Okay, nothing added.");
      }
      if (addTodoFromChat(text, false)) return;
    }

    if (addTodoFromChat(text)) return;

    if (/^(hi+|hello+|hey+|hola|namaste|howdy|good (morning|afternoon|evening|day))\b/.test(normalized)) return greet();
    if (/^(thanks|thank you|thx|ok|okay|bye|goodbye|see you)\b/.test(normalized)) {
      return addBot("You're welcome. Tell me if you need medical help.");
    }
    if (/^(help|what can you do|who are you)\b/.test(normalized)) {
      return addBot("Try: “I have chest pain”, “hospitals near me”, “my last visit”, “add it to my records” or “remind me to…”.");
    }
    if (documentsFlow(normalized)) return;
    if (assessment) return symptomFlow(assessment);
    if (navigate(normalized)) return;
    if (/pharmac|chemist|medical store/.test(normalized)) return requestNearby("pharmacy", "pharmacies");
    if (/hospital|emergency room|\ber\b/.test(normalized)) return requestNearby("hospital", "hospitals");
    if (/appointment|book|clinic|doctor|nearby|near me|help near/.test(normalized)) return requestNearby("clinic doctor", "clinics");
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
