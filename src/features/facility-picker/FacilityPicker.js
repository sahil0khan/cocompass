import { CENTRES } from "./config.js";
import { loadFacilities } from "./loadFacilities.js";
import { buildFacts, callHref, groupOptions, normalizeBand } from "./ranking.js";
import { t } from "./i18n.js";

let dialog;
let currentHandoff;

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

function ensureDialog() {
  if (dialog) return dialog;
  dialog = el("dialog", "facility-picker-dialog");
  dialog.setAttribute("aria-labelledby", "facility-picker-title");
  document.body.append(dialog);
  return dialog;
}

function header() {
  const row = el("div", "facility-picker-heading");
  row.append(el("h2", null, t("title")));
  const close = el("button", "icon-close", "×");
  close.type = "button";
  close.setAttribute("aria-label", t("close"));
  close.addEventListener("click", () => dialog.close());
  row.append(close);
  return row;
}

function emergencyBanner() {
  const banner = el("div", "facility-emergency-banner");
  banner.setAttribute("role", "alert");
  banner.append(el("strong", null, t("emergencyBannerPrefix")));
  const ambulance = el("a", null, t("emergencyBannerAmbulance")); ambulance.href = "tel:108"; ambulance.setAttribute("aria-label", t("call108"));
  const emergency = el("a", null, t("emergencyBannerEmergency")); emergency.href = "tel:112"; emergency.setAttribute("aria-label", t("call112"));
  banner.append(ambulance, el("span", null, t("emergencyBannerOr")), emergency, el("strong", null, t("emergencyBannerSuffix")));
  return banner;
}

function googleFallback(handoff) {
  const url = `https://www.google.com/maps/search/hospital/@${encodeURIComponent(handoff.lat)},${encodeURIComponent(handoff.lng)},14z`;
  const link = el("a", "button button-secondary", t("searchGoogle"));
  link.href = url; link.target = "_blank"; link.rel = "noopener noreferrer";
  return link;
}

function renderEmpty(handoff, message = t("noOptions")) {
  const content = el("div", "facility-empty", message);
  content.append(googleFallback(handoff));
  return content;
}

function card(item, groupLabel) {
  const facility = item.facility;
  const article = el("li", "facility-option");
  article.setAttribute("aria-label", facility.name);
  const title = el("h4", null, facility.name);
  const distance = el("p", "facility-distance", t("aboutAway", { distance: item.distance.toFixed(1) }));
  const facts = el("ul", "facility-facts");
  buildFacts(facility).forEach((fact) => facts.append(el("li", null, fact)));
  const address = el("p", "facility-address");
  address.append(el("strong", null, `${t("address")}: `), el("span", null, facility.address));
  const actions = el("div", "facility-actions");
  const directions = el("a", "button button-primary", t("directions"));
  directions.setAttribute("aria-label", `${t("directions")} ${facility.name}`);
  const placePart = typeof facility.place_id === "string" && facility.place_id ? `&destination_place_id=${encodeURIComponent(facility.place_id)}` : "";
  directions.href = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${facility.location.lat},${facility.location.lng}`)}${placePart}&travelmode=driving`;
  directions.target = "_blank"; directions.rel = "noopener noreferrer";
  directions.addEventListener("click", (event) => {
    if (!navigator.onLine) {
      event.preventDefault();
      const note = el("p", "small-note", t("needsInternet"));
      note.setAttribute("role", "status");
      actions.append(note);
    }
  });
  actions.append(directions);
  const phone = callHref(facility.phone);
  if (phone) {
    const call = el("a", "button button-secondary", t("call"));
    call.href = phone; call.setAttribute("aria-label", `${t("call")} ${facility.name}`); actions.append(call);
  }
  article.append(el("p", "facility-group-label", groupLabel), title, distance, facts, address);
  if (facility.call_before_you_go === true) article.append(el("p", "facility-call-note", t("callBefore")));
  article.append(actions);
  return article;
}

function renderResults(handoff, facilities, approximate = false) {
  dialog.replaceChildren(header());
  if (normalizeBand(handoff.band) === "emergency") dialog.append(emergencyBanner());
  if (approximate) dialog.append(el("p", "facility-approximate", t("approximateDistance")));
  const grouped = groupOptions(facilities, handoff);
  if (grouped.widened) dialog.append(el("p", "notice", t("widenedNotice")));
  if (!grouped.results.length) { dialog.append(renderEmpty(handoff)); return; }
  const groupData = [["closest", t("closest")], ["bestEquipped", t("bestEquipped")], ["otherOptions", t("otherOptions")]];
  groupData.forEach(([key, label]) => {
    if (!grouped.groups[key].length) return;
    const section = el("section", "facility-group"); section.append(el("h3", null, label));
    const list = el("ul", "facility-list"); grouped.groups[key].forEach((item) => list.append(card(item, label)));
    section.append(list); dialog.append(section);
  });
  const details = el("details", "facility-ranking"); details.append(el("summary", null, t("howWeRank")), el("p", null, t("rankingRules"))); dialog.append(details);
}

function showTalukChoice(handoff) {
  dialog.replaceChildren(header(), el("p", null, t("chooseTaluk")));
  ["mangaluru", "moodbidri"].forEach((taluk) => {
    const button = el("button", "button button-secondary taluk-choice", taluk === "mangaluru" ? t("chooseMangaluru") : t("chooseMoodbidri"));
    button.type = "button";
    button.addEventListener("click", () => renderAfterLocation({ ...handoff, ...CENTRES[taluk] }, true));
    dialog.append(button);
  });
}

async function renderAfterLocation(handoff, approximate = false) {
  currentHandoff = { ...handoff, band: normalizeBand(handoff.band) };
  dialog.replaceChildren(header(), el("p", null, t("loading")));
  try {
    const facilities = await loadFacilities();
    renderResults(currentHandoff, facilities, approximate);
  } catch (error) {
    dialog.replaceChildren(header());
    if (currentHandoff.band === "emergency") dialog.append(emergencyBanner());
    dialog.append(renderEmpty(currentHandoff, t("dataError")));
  }
}

function requestLocation(handoff) {
  if (Number.isFinite(handoff.lat) && Number.isFinite(handoff.lng)) return renderAfterLocation(handoff);
  if (!navigator.geolocation) return showTalukChoice(handoff);
  navigator.geolocation.getCurrentPosition(
    (position) => renderAfterLocation({ ...handoff, lat: position.coords.latitude, lng: position.coords.longitude }),
    () => showTalukChoice(handoff),
    { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
  );
}

export function openFacilityPicker(handoff = {}) {
  const safeHandoff = { band: normalizeBand(handoff.band), lat: handoff.lat, lng: handoff.lng };
  ensureDialog();
  if (!dialog.open) dialog.showModal();
  requestLocation(safeHandoff);
}

// The chatbot can call this structured handoff without importing a module.
window.openFacilityPicker = openFacilityPicker;
window.handleCareHandoff = openFacilityPicker;
