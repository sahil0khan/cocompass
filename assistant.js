"use strict";
(() => {
  const GOOGLE_MAPS_API_KEY = "";
  const hasKey = () => GOOGLE_MAPS_API_KEY && !GOOGLE_MAPS_API_KEY.startsWith("PASTE");
  const log = byId("chat-log");

  const SUICIDE = /suicid|self.?harm|kill (?:my|my ?own) ?self|take (?:my|my ?own) life|end (?:my|my ?own) life|want to die|wish (?:i was|i were) dead|don't want to live|do not want to live|can't go on|cannot go on|better off dead|hurt (?:my|my ?own) ?self|no reason to live/i;
  const EMERGENCY = /(chest|heart).*(pain|discomfort|tight|pressure|hurt|heavy)|(pain|discomfort|tight|pressure|heavy|hurts?).*(chest|heart)|(heart|cardiac).*(area|region)|pain.*(?:near|around|in).*(heart|cardiac)|heart attack|can'?t breathe|short(ness)? of breath|difficulty breathing|trouble breathing|faint|passed out|stroke|slurred|face droop|severe bleeding|bleeding (a lot|heavily|won'?t stop)|open fracture|bone (is )?sticking out|seizure|convulsion|unconscious|overdose|poisoning|anaphylaxis|severe allergic reaction|throat (is )?(closing|swelling)/i;
  const CHEST = /(chest|heart).*(pain|discomfort|tight|pressure|hurt|heavy)|(pain|discomfort|tight|pressure|heavy|hurts?).*(chest|heart)|(heart|cardiac).*(area|region)|pain.*(?:near|around|in).*(heart|cardiac)|heart attack/i;
  const STOP = new Set("a an the my me i it of on in for to is was what show tell about any do did have has when records record history health medical personal please can you give last latest recent previous all list view see open check find get".split(" "));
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
    log.scrollTo({ top: log.scrollHeight, behavior: "smooth" });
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

  function openEmergencyOptions() {
    showPage("emergency");
    byId("sos-button").click();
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

  const HEART_CONDITION = /heart (issue|problem|condition|disease)|cardiac (issue|problem|condition|disease)|irregular heartbeat|palpitations/i;
  const HEART_PAIN = /heart (pain|ache|hurts?|pressure|tightness)|pain.*(?:near|around|in).*(heart|cardiac)|(heart|cardiac).*pain|chest (pain|ache|pressure|tightness)|cardiac pain|heart attack|cardiac arrest/i;
  const SYMPTOMS = [
    { re: HEART_PAIN, label: "Heart or chest pain", w: 9, chest: true },
    { re: HEART_CONDITION, label: "Heart problem or palpitations", w: 7, chest: true },
    { re: CHEST, label: "Chest pain or pressure", w: 6, chest: true },
    { re: /can'?t breathe|short(ness)? of breath|difficulty breathing|trouble breathing|breathless/i, label: "Trouble breathing", w: 6 },
    { re: /faint|passed out|unconscious|blacked out/i, label: "Fainting or unconsciousness", w: 6 },
    { re: /stroke|slurred|face droop|numb(ness)? on (one|my) side/i, label: "Possible stroke signs", w: 8 },
    { re: /fracture|broken bone|broke (my|a)|deform(?:ed|ity)|bone (is )?(?:out|protruding)|open fracture/i, label: "Possible fracture", w: 7 },
    { re: /severe bleeding|bleeding (a lot|heavily|won'?t stop)/i, label: "Heavy bleeding", w: 7 },
    { re: /seizure|convulsion/i, label: "Seizure", w: 6 },
    { re: SUICIDE, label: "Thoughts of self-harm", w: 10 },
    { re: /mental (ep|break|health)|panic|anxiety|anxious|depress|hopeless/i, label: "Mental health distress", w: 4 },
    { re: /fever|high temperature/i, label: "Fever", w: 2 },
    { re: /vomit|throwing up|diarrhea|diarrhoea/i, label: "Vomiting or diarrhea", w: 2 },
    { re: /dizz|light-?headed/i, label: "Dizziness", w: 2 },
    { re: /stomach|abdominal|belly/i, label: "Stomach pain", w: 2 },
    { re: /nausea|nauseous/i, label: "Nausea", w: 1 },
    { re: /headache|migraine/i, label: "Headache", w: 1 },
    { re: /back (pain|ache)|neck (pain|ache)|joint (pain|ache)|swelling|sprain|strain|limb|leg|arm/i, label: "Muscle or joint problem", w: 2 },
    { re: /acne|pimple|pimples|eczema|psoriasis|skin (rash|problem)|rash|itch|hives/i, label: "Skin condition", w: 1 },
    { re: /burn|wound|cut|bruise|injury|injured/i, label: "Injury or wound", w: 3 },
    { re: /sore throat|earache|ear pain|toothache|tooth pain|eye pain|red eye/i, label: "Local pain or irritation", w: 2 },
    { re: /allerg|sneeze|sneezing|runny nose|sinus|asthma/i, label: "Allergy or respiratory symptom", w: 2 },
    { re: /urinary|urine|painful urination|constipation/i, label: "Urinary or bowel symptom", w: 2 },
    { re: /cough/i, label: "Cough", w: 1 },
    { re: /infection|sick|unwell|not feeling well|cold|flu/i, label: "Feeling unwell", w: 1 },
    { re: /\b(i have|i feel|i am experiencing|i noticed|my|pain|ache|aches|hurts?|sore|symptom|condition|problem|issue|lump|swollen|tingling|numb)\b/i, label: "Health concern", w: 1, generic: true }
  ];
  const HEART_HISTORY = /heart|cardiac|angina|stent|bypass|cholesterol|hypertension|high blood pressure/i;
  const OTHER_HISTORY = /diabet|asthma|kidney|stroke|cancer|copd/i;
  const TELE_MANAS_NUMBER = "14416";
  const TELE_MANAS_TOLL_FREE = "1800-89-14416";
  const PANIC_ATTACK = /panic (attack|attacks)|having (a )?panic|panic symptoms|panic\/anxious|can't breathe.*panicking|can't breathe.*panic/i;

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

    const history = activeProfile.records.map((record) => `${record.title} ${record.detail}`).join(" ");
    const chest = hits.some((symptom) => symptom.chest);
    const heartHistory = HEART_HISTORY.test(history);
    if (chest && heartHistory) {
      score += 2;
      factors.push("Heart history in your records");
    } else if (OTHER_HISTORY.test(history)) {
      score += 1;
      factors.push("Relevant history in your records");
    }

    let autoSos = false;
    if (HEART_PAIN.test(text)) {
      score = 10;
      autoSos = heartHistory;
    } else if (HEART_CONDITION.test(text)) {
      score = Math.max(score, 7);
    } else if (EMERGENCY.test(text)) {
      score = Math.max(score, 8);
    }

    score = Math.max(1, Math.min(10, score));
    return { score, level: levelFor(score), factors, chest, autoSos };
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
    const bot = addBot(`Looking for ${label} near you. Please allow location access if asked…`);
    let position;
    try {
      position = await getPosition();
    } catch (error) {
      console.error(error);
      bot.append(el("p", "", "I couldn't get your location. You can search on Google Maps instead:"));
      bot.append(linkBtn(`Search ${label} on Maps`, mapsSearchLink(query, null), "button-primary"));
      return;
    }
    if (!hasKey()) {
      bot.append(el("p", "", "No Google Places API key is configured. Open Google Maps instead:"));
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
      bot.append(el("p", "", "I couldn't load results from Google just now. You can search directly:"));
      bot.append(linkBtn(`Search ${label} on Maps`, mapsSearchLink(query, position), "button-primary"));
    }
  }

  function requestNearby(query, label) {
    addBot(
      `To find ${label}, I need your approximate location. Continuing requests it from your browser.`,
      false
    );
    const bot = log.lastElementChild;
    bot.append(el("div", "button-row"));
    bot.lastElementChild.append(
      btn("Continue to nearby search", () => nearbyFlow(query, label), "button-primary"),
      btn("Not now", () => addBot("No location was used or shared."))
    );
  }

  function symptomFlow(assessment) {
    const high = assessment.score >= 7;
    let intro;
    if (assessment.score >= 9) {
      intro = "I'm sorry you're going through this. Based on what you told me, this could be very serious. Please call emergency services now instead of waiting for an appointment.";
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
        openEmergencyOptions();
      }
      bot.append(el("p", "", "Your medical details, to show the medical team:"));
      bot.append(medicalCard());
      bot.append(el("p", "small-note", visitDocumentsNote(assessment.factors.join(" "))));
      requestNearby(
        assessment.chest ? "hospital with cardiology and emergency care" : "hospital emergency care",
        assessment.chest ? "hospitals with heart and emergency care" : "hospitals with emergency care"
      );
    } else if (assessment.level === "Moderate") {
      requestNearby("clinic doctor", "clinics");
    } else {
      const row = el("div", "button-row");
      row.append(btn("Find a clinic near me", () => requestNearby("clinic doctor", "clinics")));
      bot.append(row);
    }
  }

  function recordsFlow(text) {
    const query = text.toLowerCase();
    const asksForAllMedicalRecords = /(?:^\s*(show|list|view|tell me|give me)?\s*(my\s+)?(all\s+)?(medical|health|personal)?\s*records?\s*[.!?]*$)/i.test(query);
    const tokens = asksForAllMedicalRecords
      ? []
      : query.split(/[^a-z0-9\-/]+/).filter((word) => word && !STOP.has(word));
    const sorted = [...activeProfile.records].sort((a, b) => b.date.localeCompare(a.date));
    let list;
    let intro;
    if (!tokens.length) {
      if (!sorted.length) return addBot("You have no saved health records yet. Say \"add record\" to create one.");
      if (asksForAllMedicalRecords) {
        list = sorted;
        intro = list.length === 1 ? "Your medical record:" : "Your saved medical records:";
      } else {
        list = /last|latest|recent|previous/.test(query) ? sorted.slice(0, 1) : sorted.slice(0, 5);
        intro = list.length === 1 ? "Your most recent record:" : "Your latest records:";
      }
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

  function documentsFlow(text) {
    const asksWhatToBring = /\b(?:what|which|should i|do i need|need to know|checklist|documents?|papers?|bills?|records?|scans?|reports?)\b.*\b(?:bring|carry|take|pack|need|show|collect)\b/i.test(text)
      || /\b(?:bring|carry|take|pack)\b.*\b(?:documents?|papers?|bills?|insurance|records?|scans?|reports?|prescriptions?|discharge|imaging)\b/i.test(text);
    const mentionsDocuments = /\b(?:documents?|paperwork|papers?|id|identity card|insurance (?:bill|card|papers?|documents?|details?)|bills?|medical bills?|old bills?|scans?|scan reports?|x-?ray|X-?ray|mri|ct scan|ultrasound|imaging|reports?|prescriptions?|discharge (?:summary|papers?)|medical records?)\b/i.test(text);
    const mentionsVisit = /\b(?:appointment|visit|doctor|clinic|hospital|specialist|check-?up|blood test|blood work|blood check|lab test|blood pressure|hypertension|serious problem|urgent|emergency|severe|sudden|rapidly worsening|getting worse|major problem)\b/i.test(text);
    const saysDocumentsToBring = /\b(?:documents?|paperwork|papers?|bills?|insurance|scans?|reports?|records?)\b.*\b(?:to bring|to carry|to take|bring|carry|take)\b/i.test(text);
    if (!(asksWhatToBring && (mentionsDocuments || mentionsVisit) || saysDocumentsToBring || mentionsDocuments && mentionsVisit)) return false;

    const bloodTest = /\b(?:blood\s+(?:test|work|check(?:[\s-]?up)?)|lab(?:oratory)?\s+test)\b/i.test(text);
    const bloodPressureVisit = /\b(?:blood pressure|hypertension)\b/i.test(text);
    const seriousConcern = /\b(?:serious|urgent|emergency|severe|sudden|rapidly worsening|getting worse|major problem)\b/i.test(text);
    let response;
    if (seriousConcern) {
      response = "If this is severe, sudden, or getting worse, seek urgent medical care now; don't delay to collect paperwork. If it won't delay care, bring photo ID, insurance details if available, your medication and allergy list, and any relevant recent records or referrals. Tell the care team when the problem began and what has changed.";
    } else if (bloodPressureVisit) {
      response = "For a blood pressure check-up, consider bringing:\n" +
        "• A log of recent home readings, with dates and times, if you have one.\n" +
        "• Your current medicines and supplements with doses.\n" +
        "• Relevant recent test results or records, plus photo ID and insurance details if applicable.\n" +
        "• Your home blood pressure monitor only if your care team asks you to bring it.\n\n" +
        "Follow your clinician's instructions and don't change medicines based only on home readings.";
    } else if (bloodTest) {
      response = "For a blood test or blood check-up, consider bringing:\n" +
        "• The lab order or test requisition, if you were given one.\n" +
        "• Photo ID and your insurance or benefits card, if applicable.\n" +
        "• Previous related test results and any referral.\n" +
        "• A current list of medicines and supplements, plus known allergies.\n\n" +
        "Follow the lab's instructions about preparation or fasting. Don't stop medicines or fast unless your clinician or the lab tells you to.";
    } else {
      response = "For a routine medical visit, consider bringing:\n" +
        "• Photo ID, appointment confirmation, and any referral or authorization.\n" +
        "• Health insurance card, policy details, and relevant insurance or reimbursement bills.\n" +
        "• Old and recent medical bills, receipts, hospital invoices, and pharmacy bills.\n" +
        "• Old and recent scans or imaging: X-rays, CT, MRI, ultrasound, and the written reports. Bring CDs or USB copies if requested.\n" +
        "• Lab reports, test results, discharge summaries, operation notes, and relevant clinic letters.\n" +
        "• A current medicine and supplement list with doses, or the medicine packets/prescriptions.\n" +
        "• Known allergies and notes about symptoms, start date, changes, and questions for the care team.\n\n" +
        "Bring originals or clear copies as the clinic asks. Don't change medicines or bring old medicines unless a clinician or pharmacist advises it. Requirements vary, so check with the clinic. For a lab test or procedure, follow the facility's specific instructions.";
    }

    const bot = addBot(response);

    const personalized = getRelevantVisitDocuments(text);
    if (personalized.relevant.length || personalized.recommendations.length) {
      bot.append(el("p", "", "Based on this patient's saved health records:"));
      if (personalized.relevant.length) {
        bot.append(el("p", "", personalized.relevant.map(({ record }) => `• ${record.title}${record.date ? ` (${formatDate(record.date)})` : ""}`).join("\n")));
      }
      if (personalized.recommendations.length) {
        bot.append(el("p", "", personalized.recommendations.map((item) => `• ${item}`).join("\n")));
      }
    }

    if (seriousConcern) {
      bot.append(el("p", "", "Would you like to call your saved emergency contact now? Choose below to review the number and confirm. No call will start unless you confirm."));
      const actions = el("div", "button-row");
      actions.append(btn("Review emergency call options", openEmergencyOptions, "button-danger"));
      bot.append(actions);
    }
    const recent = [...activeProfile.records]
      .sort((first, second) => (second.date || "").localeCompare(first.date || ""))
      .slice(0, 3);
    if (recent.length) {
      bot.append(el("p", "", `Your saved records that may be relevant: ${recent.map((record) => `${record.title} (${formatDate(record.date)})`).join("; ")}. Bring relevant copies if available${seriousConcern ? " and only if doing so won't delay care" : ""}.`));
    }
    if (!seriousConcern && !bloodPressureVisit && !bloodTest) {
      bot.append(el("p", "small-note", "If this is an emergency, seek care now; don't delay to collect paperwork."));
    }
    return true;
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
      openEmergencyOptions();
      addBot("Here are your emergency contact options.");
      return true;
    }
    return false;
  }

  function handle(text) {
    const normalized = text.toLowerCase().trim();
    addUser(text);

    // Safety-critical intent must be handled before all other classifiers.
    if (crisisFlow(normalized)) return;

    // Handle acute panic attacks before general anxiety or breathing triage.
    if (panicFlow(normalized)) return;

    // Exact personal-data requests should always take priority.
    if (/\b(?:medical|health|personal)\s+records?\b|^\s*(?:show|list|view|tell me|give me)\s+(?:my\s+)?(?:all\s+)?records?\s*[.!?]*$/i.test(normalized)
      && !/\b(?:add|create|new|edit|delete|remove)\b/.test(normalized)) {
      recordsFlow(text);
      return;
    }
    if (/\b(?:previous|past|prior)\s+(?:conditions?|diagnoses|health problems?)\b/i.test(normalized)
      || /^\s*(?:what|which|list|show|tell me|give me)\b.*\b(?:condition|diagnosis|problem)s?\b/i.test(normalized)) {
      conditionsFlow(text);
      return;
    }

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

    if (/^(hi+|hello+|hey+|hola|namaste|howdy|good (morning|afternoon|evening|day))\b/.test(normalized)) return greet();
    if (/^(thanks|thank you|thx|ok|okay|bye|goodbye|see you)\b/.test(normalized)) {
      return addBot("You're welcome. If you need medical help, tell me what is wrong and I'll guide you.");
    }
    if (/^(help|what can you do|who are you)\b/.test(normalized)) {
      return addBot("I help with serious medical needs only. Try: \"I have chest discomfort\", \"hospitals near me\", \"my last visit\", \"blood pressure\", \"add reminder\" or \"open settings\".");
    }
    if (documentsFlow(normalized)) return;
    if (assessment) return symptomFlow(assessment);
    if (navigate(normalized)) return;
    if (/pharmac|chemist|medical store/.test(normalized)) return requestNearby("pharmacy", "pharmacies");
    if (/hospital|emergency room|\ber\b/.test(normalized)) return requestNearby("hospital", "hospitals");
    if (/appointment|book|clinic|doctor|nearby|near me|help near/.test(normalized)) return requestNearby("clinic doctor", "clinics");
    const asksForRecords = /\b(?:record|records|health history|medical history|personal records?|my (?:latest|recent|last|previous) (?:visit|record)|my (?:blood pressure|medication|medicine|prescription|test results?))\b/i.test(normalized)
      && !/\b(?:add|create|new|edit|delete|remove)\b/.test(normalized);
    if (asksForRecords) {
      recordsFlow(text);
      return;
    }
    if (conditionsFlow(normalized)) return;

    const soundsLikeHealthConcern = /\b(?:pain|ache|hurt|hurts|sore|symptom|disease|discomfort|swelling|swollen|infection|injury|injured|fracture|broken|acne|rash|fever|cough|cold|flu|nausea|vomit|dizz|bleeding|blood|breath|breathing|leg|arm|neck|back|skin|tooth|ear|eye|throat|stomach|headache|migraine|allergy|numb|tingling|lump|problem|issue|condition)\b/i.test(normalized);
    if (soundsLikeHealthConcern) {
      addBot("I’m not able to identify this confidently from that description. If the problem is sudden, severe, or getting worse—or if you have trouble breathing, heavy bleeding, chest pain, fainting, or an open fracture—seek urgent medical care now. Otherwise, consider contacting a doctor or clinic and describe when it started and how it has changed.");
      return;
    }
    offTopic();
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
  function conditionsFlow(text) {
    const asksForConditions = /\b(?:previous|past|prior|existing|medical|health)?\s*(?:conditions?|diagnos(?:is|es)|problems?)\b/i.test(text)
      || /\b(?:what|which|list|show|tell|view).*\b(?:condition|diagnosis|problem)\b/i.test(text);
    if (!asksForConditions) return false;

    const conditions = Array.isArray(activeProfile.conditions) ? activeProfile.conditions : [];
    if (!conditions.length) {
      addBot("You haven't added any previous conditions yet.");
      return true;
    }

    const bot = addBot("Your previously added conditions:");
    conditions.forEach((condition) => bot.append(el("p", "", condition.name)));
    return true;
  }

  function crisisFlow(text) {
    if (!SUICIDE.test(text)) return false;

    const bot = addBot("I'm really sorry you're going through this. If you might act on this now or cannot stay safe, call emergency services or go to the nearest emergency department immediately.", true);

    const row = el("div", "button-row");
    row.append(linkBtn(`Emergency services (${emergencyPhone()})`, `tel:${emergencyPhone()}`, "button-danger"));
    row.append(linkBtn("Tele-MANAS: 14416", `tel:${TELE_MANAS_NUMBER}`, "button-primary"));
    row.append(linkBtn("Tele-MANAS: 1800-89-14416", `tel:${TELE_MANAS_TOLL_FREE}`, "button-primary"));
    bot.append(row);

    bot.append(el("p", "small-note", visitDocumentsNote(text)));
    bot.append(el("p", "", "If possible, move away from anything you could use to hurt yourself, contact someone you trust, and stay with another person until help arrives."));
    bot.append(el("p", "", "Are you in immediate danger? If so, call emergency services now. If you are outside an emergency situation, a trained crisis counselor can listen and help you stay safe."));

    bot.append(btn("Review my saved emergency contact", openEmergencyOptions, "button-secondary"));
    return true;
  }

  function panicFlow(text) {
    if (!PANIC_ATTACK.test(text)) return false;

    const bot = addBot("A panic attack can feel frightening, but try to pause: sit safely, loosen tight clothing, breathe slowly in for 4 seconds and out for 6 seconds, and remind yourself that the intense feeling will pass. If you can, stay with someone you trust and avoid driving.", true);

    bot.append(el("p", "", "Seek emergency medical help now if chest pain is severe or crushing, pain spreads to the arm/jaw/back, you faint, are seriously short of breath, have blue lips, or this is the first time you have had these symptoms."));

    const row = el("div", "button-row");
    row.append(linkBtn("Call Tele-MANAS: 14416", `tel:${TELE_MANAS_NUMBER}`, "button-primary"));
    row.append(linkBtn("Call Tele-MANAS: 1800-89-14416", `tel:${TELE_MANAS_TOLL_FREE}`, "button-primary"));
    row.append(linkBtn(`Emergency services (${emergencyPhone()})`, `tel:${emergencyPhone()}`, "button-danger"));
    bot.append(row);
    bot.append(el("p", "", "Tele-MANAS provides free, 24×7 mental-health support in India. This is guidance, not a diagnosis."));
    bot.append(el("p", "small-note", visitDocumentsNote(text)));
    return true;
  }

  function visitDocumentsNote(text = "") {
    const personalized = getRelevantVisitDocuments(text);
    const base = "What to take: photo ID, insurance card and bills, current medicines or prescriptions, old/recent medical bills, relevant scan/X-ray/CT/MRI/ultrasound images and reports, lab reports, discharge summaries, and notes about symptoms.";

    if (!personalized.recommendations.length) return base;
    return `${base}\n\nFor this patient, prioritize:\n${personalized.recommendations.map((item) => `• ${item}`).join("\n")}`;
  }

  function getRelevantVisitDocuments(text = "") {
    const normalized = String(text).toLowerCase();
    const records = Array.isArray(activeProfile.records) ? activeProfile.records : [];
    const conditions = Array.isArray(activeProfile.conditions) ? activeProfile.conditions : [];
    const recommendations = [];

    const terms = normalized.split(/[^a-z0-9]+/).filter((term) => term.length > 2);
    const scoredRecords = records.map((record) => {
      const haystack = `${record.title || ""} ${record.detail || ""} ${(record.attachments || []).map((file) => file.name || "").join(" ")}`.toLowerCase();
      const score = terms.reduce((total, term) => total + (haystack.includes(term) ? 1 : 0), 0);
      return { record, haystack, score };
    }).sort((a, b) => b.score - a.score);

    const relevant = (scoredRecords[0]?.score > 0 ? scoredRecords.filter((item) => item.score > 0) : scoredRecords).slice(0, 5);

    const allText = [...records.map((record) => `${record.title || ""} ${record.detail || ""}`),
      ...records.flatMap((record) => (record.attachments || []).map((file) => file.name || "")),
      ...conditions.map((condition) => condition.name || "")].join(" ").toLowerCase();

    if (/medicine|medication|vitamin|prescription|pharmacy/i.test(allText)) {
      recommendations.push("Bring current medicines and supplements, including doses, plus the original prescription packets or prescription copies.");
    }
    if (/blood pressure|hypertension/i.test(allText)) {
      recommendations.push("Bring recent blood-pressure readings or a home-reading log, the blood-pressure report, and the monitor only if the doctor asks you to bring it.");
    }
    if (/scan|x-?ray|ct|mri|ultrasound|imaging|radiology/i.test(allText)) {
      recommendations.push("Bring relevant scan/imaging CDs or USB copies, the written X-ray/CT/MRI/ultrasound reports, and clear copies of those records.");
    }
    if (/blood test|lab|test result|report|pathology/i.test(allText)) {
      recommendations.push("Bring recent lab and test reports, especially the reports linked to the reason for this visit.");
    }
    if (/bill|invoice|receipt|insurance|reimbursement|pharmacy/i.test(allText)) {
      recommendations.push("Bring relevant old and recent medical bills, insurance papers, reimbursement documents, and pharmacy receipts.");
    }
    if (/discharge|operation|surgery|clinic letter|hospital/i.test(allText)) {
      recommendations.push("Bring discharge summaries, operation notes, hospital letters, and the most recent visit summary.");
    }

    const conditionNames = conditions.map((condition) => condition.name).filter(Boolean);
    if (conditionNames.length) {
      recommendations.push(`Bring the records that relate to: ${conditionNames.slice(0, 5).join(", ")}.`);
    }

    return { relevant, recommendations };
  }
})();
