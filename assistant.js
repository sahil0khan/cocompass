"use strict";
(() => {
  const GOOGLE_MAPS_API_KEY = "";
  const EMERGENCY = /(chest|heart).*(pain|discomfort|tight|pressure|hurt|heavy)|(pain|discomfort|tight|pressure|heavy).*chest|heart attack|can'?t breathe|short(ness)? of breath|difficulty breathing|trouble breathing|faint|passed out|stroke|slurred|face droop|severe bleeding|unconscious|seizure/i;
  const MILD = /fever|headache|cough|dizz|nausea|vomit|stomach|ache|pain|rash|sick|unwell|infection|cold\b/i;
  const CURRENT_SYMPTOMS = /\b(?:i have|i feel|i am|i'm|experiencing|suffering from)\b/i;
  const chatLog = byId("chat-log");
  let awaitingCheckInResponse = false;
  let awaitingInterestReply = false;

  function addAssistantMessage(text, actions = []) {
    const message = document.createElement("div");
    message.className = "chat-message assistant-message";
    const label = document.createElement("span");
    label.className = "message-label";
    label.textContent = "Health companion";
    const body = document.createElement("p");
    body.textContent = text;
    message.append(label, body);

    if (actions.length) {
      const row = document.createElement("div");
      row.className = "button-row";
      actions.forEach((action) => {
        const control = action.href
          ? document.createElement("a")
          : document.createElement("button");
        control.className = "button button-secondary";
        control.textContent = action.label;
        if (action.href) {
          control.href = action.href;
          control.target = "_blank";
          control.rel = "noopener noreferrer";
        } else {
          control.type = "button";
          control.addEventListener("click", action.onClick);
        }
        row.append(control);
      });
      message.append(row);
    }

    chatLog.append(message);
    message.scrollIntoView({ block: "nearest", behavior: "smooth" });
    return message;
  }

  function mapsSearchLink(query, position) {
    const placeQuery = position
      ? `${query} near ${position.lat},${position.lng}`
      : query;
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(placeQuery)}`;
  }

  function getPosition() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error("Geolocation is not supported by this browser."));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (position) => resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude
        }),
        reject,
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
      );
    });
  }

  function distanceKm(from, to) {
    const radians = Math.PI / 180;
    const latitude = (to.lat - from.lat) * radians;
    const longitude = (to.lng - from.lng) * radians;
    const arc = Math.sin(latitude / 2) ** 2
      + Math.cos(from.lat * radians) * Math.cos(to.lat * radians)
      * Math.sin(longitude / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(arc));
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
        locationBias: {
          circle: {
            center: { latitude: position.lat, longitude: position.lng },
            radius: 20000
          }
        }
      })
    });
    if (!response.ok) throw new Error(`Google Places returned ${response.status}.`);
    const result = await response.json();
    return result.places || [];
  }

  function placeDetails(place, position) {
    const details = [];
    if (place.location) {
      details.push(`${distanceKm(position, {
        lat: place.location.latitude,
        lng: place.location.longitude
      }).toFixed(1)} km away`);
    }
    if (place.currentOpeningHours) {
      details.push(place.currentOpeningHours.openNow ? "Open now" : "Closed now");
    }
    if (place.rating) details.push(`Rating ${place.rating}`);
    return details.length ? ` (${details.join(", ")})` : "";
  }

  function clearConversationContext() {
    awaitingCheckInResponse = false;
    awaitingInterestReply = false;
  }

  function requestLocationConsent(query, label) {
    addAssistantMessage(
      `To find ${label}, I need your approximate location. Continuing asks your browser for it. If a Google Places API key is configured, your location and the place category (“${query}”) go to Google Places. Otherwise, location stays here until you choose to open a Google Maps search link. Your saved records and chat text are not sent.`,
      [
        { label: "Continue to nearby search", onClick: () => nearbySearch(query, label) },
        { label: "Not now", onClick: () => addAssistantMessage("No location was used or shared.") }
      ]
    );
  }

  async function nearbySearch(query, label) {
    let position;
    try {
      position = await getPosition();
    } catch (error) {
      console.warn("Could not access location for nearby search:", error);
      addAssistantMessage(
        "I couldn't access your location. You can search this place category on Google Maps instead.",
        [{ label: `Search ${label} on Google Maps`, href: mapsSearchLink(query) }]
      );
      return;
    }

    if (!GOOGLE_MAPS_API_KEY.trim()) {
      addAssistantMessage(
        "Your location has not been sent to Google yet. Open Google Maps to share the place search and approximate location.",
        [{ label: `Search ${label} on Google Maps`, href: mapsSearchLink(query, position) }]
      );
      return;
    }

    try {
      const places = await searchPlaces(query, position);
      if (!places.length) {
        addAssistantMessage(
          `Google Places did not return any ${label}. You can try Google Maps instead.`,
          [{ label: `Search ${label} on Google Maps`, href: mapsSearchLink(query, position) }]
        );
        return;
      }

      const summary = places.map((place, index) => {
        const name = place.displayName?.text || "Unnamed place";
        const address = place.formattedAddress ? ` — ${place.formattedAddress}` : "";
        return `${index + 1}. ${name}${address}${placeDetails(place, position)}`;
      }).join("\n");
      const actions = places
        .filter((place) => place.googleMapsUri)
        .map((place) => ({
          label: `Open ${place.displayName?.text || "place"} in Maps`,
          href: place.googleMapsUri
        }));
      const firstPlace = places[0].displayName?.text;
      if (firstPlace) {
        actions.push({
          label: "Add an appointment reminder",
          onClick: () => addAppointmentReminder(firstPlace)
        });
      }
      addAssistantMessage(`Nearby ${label}:\n${summary}`, actions);
    } catch (error) {
      console.error("Could not load Google Places results:", error);
      addAssistantMessage(
        "I couldn't load results from Google Places. You can try Google Maps instead.",
        [{ label: `Search ${label} on Google Maps`, href: mapsSearchLink(query, position) }]
      );
    }
  }

  function addAppointmentReminder(place) {
    showPage("home");
    byId("add-todo").click();
    byId("todo-title").value = `Appointment at ${place}`;
    byId("todo-title").focus();
  }

  function showMedicalSummary() {
    const profile = activeProfile;
    const recent = [...profile.records]
      .sort((left, right) => right.date.localeCompare(left.date))
      .slice(0, 3);
    const lines = [
      `Name: ${profile.name}`,
      `Age: ${profile.age ? `${profile.age} years` : "Not added"}`,
      `Weight: ${profile.weight ? `${profile.weight} kg` : "Not added"}`,
      `Height: ${profile.height ? `${profile.height} cm` : "Not added"}`,
      `Blood group: ${profile.bloodGroup || "Not added"}`,
      `Emergency contact: ${profile.emergencyContact || "Not added"} (${profile.emergencyPhone || "Not added"})`
    ];
    if (recent.length) {
      lines.push("Recent records:");
      recent.forEach((record) => {
        const detail = record.detail ? ` — ${record.detail}` : "";
        lines.push(`• ${record.title} · ${formatDate(record.date)}${detail}`);
      });
    }
    addAssistantMessage(lines.join("\n"));
  }

  function navigate(query) {
    if (/setting|text size|contrast/.test(query)) {
      showPage("settings");
      addAssistantMessage("Opening settings.");
      return true;
    }
    if (/print/.test(query)) {
      showPage("home");
      addAssistantMessage("Opening the print dialog.");
      byId("print-button").click();
      return true;
    }
    if (/add.*record|new record/.test(query)) {
      showPage("home");
      addAssistantMessage("Opening the add record form.");
      byId("record-open-home").click();
      return true;
    }
    if (/add.*condition|new condition/.test(query)) {
      showPage("home");
      addAssistantMessage("You can add a previous condition here.");
      byId("condition-input").focus();
      return true;
    }
    if (/add.*(reminder|appointment|task)|new reminder/.test(query)) {
      showPage("home");
      addAssistantMessage("Opening the add to-do form.");
      byId("add-todo").click();
      return true;
    }
    if (/edit.*profile|update.*(profile|weight|height)/.test(query)) {
      showPage("settings");
      addAssistantMessage("Opening your profile editor.");
      byId("settings-edit-profile").click();
      return true;
    }
    if (/profile|my details|about me/.test(query)) {
      showPage("settings");
      addAssistantMessage("Opening your account details.");
      return true;
    }
    if (/search.*records|find.*records|record search/.test(query)) {
      showPage("search");
      byId("record-search-query").focus();
      addAssistantMessage("You can search your saved records here.");
      return true;
    }
    if (/(show|open|see|view|my|go to).*(reminders?|to-?do|appointments?)/.test(query)) {
      showPage("home");
      byId("todo-heading").scrollIntoView({ behavior: "smooth" });
      addAssistantMessage("Taking you to your to-do list.");
      return true;
    }
    if (/\b(sos|emergency contact)\b/.test(query)) {
      showPage("chatbot");
      byId("sos-button").click();
      addAssistantMessage("Here are your saved emergency contact options.");
      return true;
    }
    return false;
  }

  function handleConversation(text) {
    const message = text.toLowerCase().replace(/[’]/g, "'").trim().replace(/[.!?]+$/, "");
    const firstName = activeProfile.name.split(/\s+/)[0];

    if (/^(hi|hello|hey|good morning|good afternoon|good evening)\b/.test(message)) {
      awaitingInterestReply = false;
      awaitingCheckInResponse = true;
      addAssistantMessage(`Hi ${firstName}! How are you doing today? I can also help with your saved records or reminders.`);
      return true;
    }
    if (/^(how are you|how's it going|how are things|how's your day)\b/.test(message)) {
      awaitingInterestReply = false;
      awaitingCheckInResponse = true;
      addAssistantMessage("I'm here and ready to help—thanks for asking. How are you doing?");
      return true;
    }

    if (awaitingCheckInResponse) {
      const negative = /\b(?:not (?:so )?(?:good|great|well|okay|ok)|bad|sad|tired|worried|lonely|upset|overwhelmed|rough|hard)\b/.test(message)
        && !/\bnot bad\b/.test(message);
      const positive = /\b(?:not bad|good|great|fine|well|okay|ok|happy|better)\b/.test(message);
      if (negative || positive) {
        awaitingCheckInResponse = false;
        if (negative) {
          addAssistantMessage("I'm sorry to hear that. Would you like to tell me a little more, or would you prefer help with your saved health notes? I can't diagnose or replace professional support.");
        } else {
          addAssistantMessage("Glad to hear that! What would you like to chat about? I can also help find your records, conditions, or reminders.");
        }
        return true;
      }
      awaitingCheckInResponse = false;
    }

    if (awaitingInterestReply) {
      awaitingInterestReply = false;
      addAssistantMessage("That sounds interesting! Thanks for sharing. What else would you like to chat about?");
      return true;
    }

    if (/^(and you|what about you)\b/.test(message)) {
      clearConversationContext();
      addAssistantMessage("I'm a virtual assistant, so I don't have feelings, but I'm ready to help. What would you like to talk about?");
      return true;
    }
    if (/^(thanks|thank you|thank you so much|appreciate it)\b/.test(message)) {
      clearConversationContext();
      addAssistantMessage("You're welcome! I'm here if you'd like to chat or need help with your health book.");
      return true;
    }
    if (/^(bye|goodbye|see you|talk later)\b/.test(message)) {
      clearConversationContext();
      addAssistantMessage(`Take care${firstName ? `, ${firstName}` : ""}! You can come back whenever you need.`);
      return true;
    }
    if (/^(who are you|what is your name|what's your name|tell me about yourself)\b/.test(message)) {
      clearConversationContext();
      addAssistantMessage("I'm your on-device health companion. I can chat about simple topics, look up your saved health notes, and help you navigate this app.");
      return true;
    }
    if (/^(what can you do|what do you do|help|what can i ask)\b/.test(message)) {
      clearConversationContext();
      addAssistantMessage("I can chat about simple topics, find your saved records or conditions, open parts of the app, and help search for nearby clinics, hospitals, or pharmacies. I can't diagnose or replace medical advice.");
      return true;
    }
    if (/^(tell me a joke|make me laugh|joke)\b/.test(message)) {
      clearConversationContext();
      addAssistantMessage("Why did the calendar visit the doctor? It had too many dates.");
      return true;
    }
    if (/\b(?:i'm|i am|i feel|feeling)\b.*\b(?:sad|tired|worried|lonely|upset|overwhelmed|rough)\b/.test(message)) {
      clearConversationContext();
      addAssistantMessage("I'm sorry it's feeling tough right now. I'm here to listen, or I can help you find information saved in your health book.");
      return true;
    }
    if (/^(i like|i love|i enjoy)\b/.test(message)) {
      const interest = text.replace(/^(i like|i love|i enjoy)\s*/i, "").replace(/[.!?]+$/, "").trim();
      awaitingInterestReply = true;
      addAssistantMessage(interest
        ? `That sounds nice! What do you enjoy most about ${interest}?`
        : "That sounds nice! What do you enjoy most?");
      return true;
    }
    return false;
  }

  async function respond(text) {
    const query = text.toLowerCase();
    if (EMERGENCY.test(query)) {
      clearConversationContext();
      addAssistantMessage(
        "If you or someone nearby is experiencing severe chest discomfort, difficulty breathing, signs of stroke, unconsciousness, a seizure, or severe bleeding, contact your local emergency service now. I can't assess urgency; don't wait for this app. Your saved emergency contact is available beside this chat.",
        [
          { label: "Show emergency contact options", onClick: () => byId("sos-button").click() },
          { label: "Show recent health details", onClick: showMedicalSummary },
          { label: "Find a nearby hospital", onClick: () => requestLocationConsent("hospital", "a nearby hospital") }
        ]
      );
      return;
    }
    if (navigate(query)) {
      clearConversationContext();
      return;
    }
    if (/pharmac|chemist|medical store/.test(query)) {
      clearConversationContext();
      requestLocationConsent("pharmacy", "nearby pharmacies");
      return;
    }
    if (/hospital|emergency room|\ber\b/.test(query)) {
      clearConversationContext();
      requestLocationConsent("hospital", "nearby hospitals");
      return;
    }
    if (/clinic|doctor|nearby|near me|help near/.test(query)) {
      clearConversationContext();
      requestLocationConsent("clinic doctor", "nearby clinics");
      return;
    }
    if (CURRENT_SYMPTOMS.test(query) && MILD.test(query)) {
      clearConversationContext();
      addAssistantMessage(
        "I'm sorry you're not feeling well. I can't diagnose or assess symptoms. Please contact your care team for medical guidance; if symptoms are severe or rapidly worsening, contact your local emergency service.",
        [{ label: "Find a nearby clinic", onClick: () => requestLocationConsent("clinic doctor", "nearby clinics") }]
      );
      return;
    }
    const recordResponse = getAssistantResponse(text);
    if (recordResponse.startsWith("I couldn’t find a matching note")) {
      if (handleConversation(text)) return;
      addAssistantMessage("I'm a simple on-device companion, so I may not understand every open-ended topic yet. You can tell me a little more, or ask about your saved records, conditions, reminders, or nearby help.");
      return;
    }
    clearConversationContext();
    addAssistantMessage(recordResponse);
  }

  window.HealthAssistant = { respond };
})();
