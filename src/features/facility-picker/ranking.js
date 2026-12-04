import { CAPABILITY_WEIGHTS, GROUP_LIMITS, RADIUS_KM } from "./config.js";
import { t } from "./i18n.js";

export function normalizeBand(band) { return ["emergency", "same_day", "routine"].includes(band) ? band : "same_day"; }

export function haversineKm(a, b) {
  const toRadians = (value) => value * Math.PI / 180;
  const lat = toRadians(b.lat - a.lat);
  const lng = toRadians(b.lng - a.lng);
  const first = Math.sin(lat / 2) ** 2 + Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(lng / 2) ** 2;
  return 6371.0088 * 2 * Math.asin(Math.sqrt(first));
}

export function isEligible(facility, band) {
  const normalized = normalizeBand(band);
  if (normalized === "emergency") return facility.emergency_eligible === true;
  if (normalized === "same_day") return ["district_hospital", "taluk_hospital", "private_hospital", "CHC", "clinic"].includes(facility.level) || facility.emergency_eligible === true;
  return (facility.level !== null && facility.level !== "unknown") || facility.emergency_eligible === true;
}

export function capabilityScore(facility) {
  const weights = CAPABILITY_WEIGHTS;
  return (weights.level[facility.level] || 0) +
    (facility.emergency_eligible === true ? weights.emergencyEligible : 0) +
    (facility.ambulance === true ? weights.ambulance : 0) +
    Math.min(Array.isArray(facility.specialties) ? facility.specialties.length : 0, weights.maxSpecialties) * weights.specialty +
    (facility.verified === true ? weights.verified : 0);
}

function compare(a, b) { return a.distance - b.distance || a.facility.name.localeCompare(b.facility.name); }
function byCapability(a, b) { return capabilityScore(b.facility) - capabilityScore(a.facility) || compare(a, b); }

export function selectEligible(facilities, handoff) {
  const band = normalizeBand(handoff?.band);
  const radius = RADIUS_KM[band];
  const candidates = facilities.filter((facility) => isEligible(facility, band)).map((facility) => ({ facility, distance: haversineKm(handoff, facility.location) }));
  let results = candidates.filter((item) => item.distance <= radius);
  let widened = false;
  if (results.length < 2) { results = candidates.filter((item) => item.distance <= radius * 1.5); widened = true; }
  return { band, radius, widened, results: results.sort(compare) };
}

export function groupOptions(facilities, handoff) {
  const selected = selectEligible(facilities, handoff);
  const remaining = [...selected.results];
  const closest = remaining.shift();
  const best = [...remaining].sort(byCapability).slice(0, GROUP_LIMITS.bestEquipped);
  const used = new Set(best.map((item) => item.facility.id));
  const other = remaining.filter((item) => !used.has(item.facility.id)).sort(compare).slice(0, GROUP_LIMITS.otherOptions);
  return { ...selected, groups: { closest: closest ? [closest] : [], bestEquipped: best, otherOptions: other } };
}

export function buildFacts(facility) {
  const facts = [];
  const levelLabels = { district_hospital: "levelDistrictHospital", taluk_hospital: "levelTalukHospital", private_hospital: "levelPrivateHospital", CHC: "levelChc", PHC: "levelPhc", clinic: "levelClinic", unknown: "levelUnknown" };
  const ownershipLabels = { government: "ownershipGovernment", private: "ownershipPrivate", trust: "ownershipTrust", unknown: "ownershipUnknown" };
  if (facility.level !== null && facility.level !== undefined) facts.push(t(levelLabels[facility.level] || "levelUnknown"));
  if (facility.ownership !== null && facility.ownership !== undefined) facts.push(t(ownershipLabels[facility.ownership] || "ownershipUnknown"));
  facts.push(facility.emergency_eligible === true ? t("emergencyVerified") : facility.emergency_24x7 === true ? t("emergencyUnverified") : t("emergencyNotConfirmed"));
  if (facility.ambulance === true) facts.push(t("ambulanceYes"));
  if (facility.ambulance === false) facts.push(t("ambulanceNo"));
  if (Array.isArray(facility.specialties) && facility.specialties.length) facts.push(t("specialty", { value: facility.specialties.slice(0, 4).join(", ") }));
  if (Array.isArray(facility.schemes_accepted) && facility.schemes_accepted.length) facts.push(t("schemes", { value: facility.schemes_accepted.join(", ") }));
  if (facility.opening_hours_note) facts.push(t("openingHours", { value: facility.opening_hours_note }));
  return facts;
}

export function validPhone(phone) { return typeof phone === "string" && /^(?:\+91[\s-]?)?(?:[6-9]\d{9}|0?[1-9]\d{2,4}[\s-]?\d{5,8})$/.test(phone.trim()); }
export function callHref(phone) { return validPhone(phone) ? `tel:${phone.replace(/[ -]/g, "")}` : null; }
