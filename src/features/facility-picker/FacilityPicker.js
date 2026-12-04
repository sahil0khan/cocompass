import { CENTRES } from "./config.js";
import { loadFacilities } from "./loadFacilities.js";
import { buildFacts, buildReferralText, callHref, costTier, groupOptions, normalizeBand } from "./ranking.js";
import { t } from "./i18n.js";
import { CONDITION_ICONS, CONDITION_OPTIONS } from "./conditions.js";

let dialog;
let currentHandoff;

function saveLiveLocation(position) {
  const location = { lat: position.coords.latitude, lng: position.coords.longitude, savedAt: Date.now() };
  try { localStorage.setItem("cocompass:last-location", JSON.stringify(location)); } catch {}
  return location;
}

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

function card(item, badges) {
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
  const badgeRow = el("div", "facility-badges");
  badges.forEach((badge) => badgeRow.append(el("span", "facility-badge", badge)));
  article.append(badgeRow, title, distance, facts, address);
  if ((facility.consult_fee_inr?.min != null || facility.consult_fee_inr?.max != null) && facility.consult_fee_inr?.as_of) {
    const fee = facility.consult_fee_inr.min != null && facility.consult_fee_inr.max != null && facility.consult_fee_inr.max !== facility.consult_fee_inr.min
      ? t("fee", { min: facility.consult_fee_inr.min, max: facility.consult_fee_inr.max, asOf: facility.consult_fee_inr.as_of })
      : facility.consult_fee_inr.min != null ? t("feeOne", { min: facility.consult_fee_inr.min, asOf: facility.consult_fee_inr.as_of }) : t("feeMax", { max: facility.consult_fee_inr.max, asOf: facility.consult_fee_inr.as_of });
    article.append(el("p", "facility-fee", fee));
  }
  article.append(el("p", "facility-referral", buildReferralText(item)));
  if (facility.call_before_you_go === true) article.append(el("p", "facility-call-note", t("callBefore")));
  article.append(actions);
  return article;
}

function pharmacyCard(item) {
  const facility = item.facility; const article = el("li", "facility-option pharmacy-option");
  article.append(el("h4", null, facility.name), el("p", "facility-distance", t("aboutAway", { distance: item.distanceKm.toFixed(1) })));
  const address = el("p", "facility-address"); address.append(el("strong", null, `${t("address")}: `), el("span", null, facility.address)); article.append(address);
  const actions = el("div", "facility-actions"); const directions = el("a", "button button-secondary", t("directions"));
  directions.href = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${facility.location.lat},${facility.location.lng}`)}${facility.place_id ? `&destination_place_id=${encodeURIComponent(facility.place_id)}` : ""}&travelmode=driving`; directions.target = "_blank"; directions.rel = "noopener noreferrer"; actions.append(directions);
  const phone = callHref(facility.phone); if (phone) { const call = el("a", "button button-secondary", t("call")); call.href = phone; actions.append(call); } article.append(actions); return article;
}
function pharmacySection(items) {
  if (!items.length) return null;
  const section = el("section", "facility-group pharmacy-section"); section.append(el("h3", null, t("pharmacySection"))); const list = el("ul", "facility-list"); items.forEach((item) => list.append(pharmacyCard(item))); section.append(list); return section;
}

function renderResults(handoff, facilities, approximate = false) {
  dialog.replaceChildren(header());
  if (normalizeBand(handoff.band) === "emergency") dialog.append(emergencyBanner());
  if (approximate) dialog.append(el("p", "facility-approximate", t("approximateDistance")));
  const grouped = groupOptions(facilities, handoff);
  if (grouped.widened) dialog.append(el("p", "notice", t("widenedNotice")));
  if (!grouped.results.length) { dialog.append(renderEmpty(handoff, facilities.length ? t("noOptions") : t("facilityDataUnavailable"))); const pharmacy = pharmacySection(grouped.pharmacies); if (pharmacy) dialog.append(pharmacy); return; }
  const enough = grouped.enoughMessage.key === "oneMayBeEnough" ? t("oneMayBeEnough", grouped.enoughMessage) : t("mayNeedReferralLine");
  dialog.append(el("p", "facility-referral-summary", enough));
  const badgeFor = (item) => (grouped.badgeMap.get(item.facility.id) || []).map((key) => t(key));
  const costNote = grouped.winners.some((item) => (grouped.badgeMap.get(item.facility.id) || []).includes("lowestCostBadge"));
  if (costNote) dialog.append(el("p", "facility-cost-note", t("lowerCostNote")));
  const top = el("section", "facility-group"); top.append(el("h3", null, t("topOptions")));
  const topList = el("ul", "facility-list"); grouped.winners.forEach((item) => { item.condition = grouped.condition; topList.append(card(item, badgeFor(item))); });
  top.append(topList); dialog.append(top);
  if (grouped.others.length) {
    const other = el("section", "facility-group"); other.append(el("h3", null, t("otherOptions")));
    const list = el("ul", "facility-list"); grouped.others.forEach((item) => { item.condition = grouped.condition; list.append(card(item, [])); });
    other.append(list); dialog.append(other);
  }
  const pharmacy = pharmacySection(grouped.pharmacies); if (pharmacy) dialog.append(pharmacy);
  const details = el("details", "facility-ranking"); details.append(el("summary", null, t("howWeRank")), el("p", null, t("rankingRules"))); dialog.append(details);
}

function showConditionChoice(handoff) {
  dialog.replaceChildren(header());
  if (handoff.band === "emergency") dialog.append(emergencyBanner());
  dialog.append(el("p", null, t("whatIsThisAbout")));
  const choices = el("div", "facility-condition-choices");
  CONDITION_OPTIONS.forEach(([condition, key]) => {
    const button = el("button", "button button-secondary condition-choice"); button.type = "button";
    const icon = el("span", "condition-icon", CONDITION_ICONS[condition] || "?"); icon.setAttribute("aria-hidden", "true");
    button.append(icon, el("span", null, t(key)));
    button.addEventListener("click", () => requestLocation({ ...handoff, condition })); choices.append(button);
  });
  const skip = el("button", "button button-secondary condition-choice", t("skipCondition")); skip.type = "button";
  skip.addEventListener("click", () => requestLocation({ ...handoff, condition: "general" })); choices.append(skip);
  dialog.append(choices);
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
    (position) => {
      const location = saveLiveLocation(position);
      renderAfterLocation({ ...handoff, ...location });
    },
    () => showTalukChoice(handoff),
    { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
  );
}

function useCachedLocationOrTaluk(handoff) {
  try {
    const cached = JSON.parse(localStorage.getItem("cocompass:last-location") || "null");
    if (cached && Number.isFinite(cached.lat) && Number.isFinite(cached.lng)) {
      return renderAfterLocation({ ...handoff, lat: cached.lat, lng: cached.lng });
    }
  } catch {}
  useSavedTaluk(handoff);
}

function useSavedTaluk(handoff) {
  let taluk = "mangaluru";
  try { taluk = localStorage.getItem("cocompass:last-taluk") === "moodbidri" ? "moodbidri" : "mangaluru"; } catch {}
  renderAfterLocation({ ...handoff, ...CENTRES[taluk] }, true);
}

export function openFacilityPicker(handoff = {}) {
  const safeHandoff = { band: normalizeBand(handoff.band), condition: handoff.condition || "general", lat: handoff.lat, lng: handoff.lng };
  ensureDialog();
  if (!dialog.open) dialog.showModal();
  requestLocation(safeHandoff);
}

// The chatbot can call this structured handoff without importing a module.
window.openFacilityPicker = openFacilityPicker;
window.handleCareHandoff = openFacilityPicker;
