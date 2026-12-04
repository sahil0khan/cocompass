import { CAPABILITY_WEIGHTS, COST_ORDER, RADIUS_KM } from "./config.js";
import { CONDITION_RULES } from "./conditions.js";
import { t } from "./i18n.js";

export function normalizeBand(band) { return ["emergency", "same_day", "routine"].includes(band) ? band : "same_day"; }
export function haversineKm(a, b) {
  const r = Math.PI / 180, lat = (b.lat - a.lat) * r, lng = (b.lng - a.lng) * r;
  const value = Math.sin(lat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(lng / 2) ** 2;
  return 6371.0088 * 2 * Math.asin(Math.sqrt(value));
}
export function isEligible(facility, band, condition) {
  const normalized = normalizeBand(band); const rule = CONDITION_RULES[condition];
  if (normalized === "emergency" && facility.emergency_eligible !== true) return false;
  if (normalized === "same_day" && !["district_hospital", "taluk_hospital", "private_hospital", "CHC", "clinic"].includes(facility.level) && facility.emergency_eligible !== true) return false;
  if (normalized === "routine" && facility.level === null || normalized === "routine" && facility.level === "unknown") return facility.emergency_eligible === true;
  if (rule?.requiresEmergency && facility.emergency_eligible !== true) return false;
  return true;
}
function compareDistance(a, b) { return a.distanceKm - b.distanceKm || a.facility.name.localeCompare(b.facility.name); }
export function coverageFor(facility, condition) {
  const required = CONDITION_RULES[condition]?.services || [];
  const stated = new Set(Array.isArray(facility.specialties) ? facility.specialties : []);
  const matched = required.filter((service) => stated.has(service));
  return { coverage: !required.length || matched.length === required.length ? "full" : matched.length ? "partial" : "unknown", matched, missing: required.filter((service) => !stated.has(service)) };
}
export function costTier(facility) { return ["government", "trust", "private"].includes(facility.ownership) ? facility.ownership : "unknown"; }
export function costRank(item) { return [COST_ORDER[costTier(item.facility)], item.facility.consult_fee_inr?.min ?? Number.POSITIVE_INFINITY, item.distanceKm]; }
function compareCost(a, b) { const left = costRank(a), right = costRank(b); return left[0] - right[0] || left[1] - right[1] || compareDistance(a, b); }
export function suitabilityScore(facility, condition, band) {
  const rule = CONDITION_RULES[condition] || CONDITION_RULES.general; const coverage = coverageFor(facility, condition);
  const levelFit = rule.minimumLevels?.includes(facility.level) ? 10 : condition === "general" && ["PHC", "CHC", "clinic"].includes(facility.level) && band === "routine" ? 8 : 0;
  return coverage.matched.length * 20 + (rule.requiresEmergency && facility.emergency_eligible === true ? 30 : 0) + levelFit + (facility.ambulance === true ? 10 : 0) + (facility.verified === true ? 5 : 0);
}
function coverageRank(item) { return { unknown: 0, partial: 1, full: 2 }[item.coverageInfo.coverage] || 0; }
function compareSuitability(a, b) { return coverageRank(b) - coverageRank(a) || b.suitabilityScore - a.suitabilityScore || compareDistance(a, b); }

export function selectEligible(facilities, handoff) {
  const band = normalizeBand(handoff?.band), condition = handoff?.condition || "general", radius = RADIUS_KM[band];
  const candidates = facilities.filter((facility) => isEligible(facility, band, condition)).map((facility) => {
    const item = { facility, distanceKm: haversineKm(handoff, facility.location) }; item.coverageInfo = coverageFor(facility, condition); item.suitabilityScore = suitabilityScore(facility, condition, band); return item;
  });
  let results = candidates.filter((item) => item.distanceKm <= radius), widened = false;
  if (results.length < 2) { results = candidates.filter((item) => item.distanceKm <= radius * 1.5); widened = true; }
  return { band, condition, radius, widened, results: results.sort(compareDistance) };
}

export function groupOptions(facilities, handoff) {
  const selected = selectEligible(facilities, handoff); const all = [...selected.results];
  const closest = all[0]; const lowestCost = [...all].sort(compareCost)[0]; const bestMatch = [...all].sort(compareSuitability)[0];
  const winners = []; const badgeMap = new Map();
  [[closest, "closestBadge"], [lowestCost, "lowestCostBadge"], [bestMatch, "bestMatchBadge"]].forEach(([item, badge]) => {
    if (!item) return;
    if (!badgeMap.has(item.facility.id)) { badgeMap.set(item.facility.id, []); winners.push(item); }
    badgeMap.get(item.facility.id).push(badge);
  });
  const winnerIds = new Set(winners.map(({ facility }) => facility.id));
  const others = all.filter(({ facility }) => !winnerIds.has(facility.id)).slice(0, 3);
  const fullVerified = all.find(({ facility, coverageInfo }) => coverageInfo.coverage === "full" && facility.verified === true);
  return { ...selected, winners, others, winnerIds, badgeMap, groups: { closest: closest ? [closest] : [], bestEquipped: lowestCost && lowestCost !== closest ? [lowestCost] : [], otherOptions: others }, enoughMessage: fullVerified ? { key: "oneMayBeEnough", name: fullVerified.facility.name } : { key: "mayNeedReferral" } };
}

export function buildReferralText(item) {
  const { facility } = item; const condition = item.condition || "general"; const coverage = item.coverageInfo?.coverage || "unknown";
  if (coverage === "full" && facility.verified === true) return t("servicesUsuallyNeeded");
  if (coverage === "partial") return t("mayNeedReferral", { services: item.coverageInfo.missing.join(", ") });
  if (["chest_breathing", "stroke_neuro", "injury", "pregnancy"].includes(condition) && ["PHC", "clinic"].includes(facility.level)) return t("likelyReferral");
  return t("servicesNotConfirmed");
}
export function buildFacts(facility) {
  const facts = [], levels = { district_hospital: "levelDistrictHospital", taluk_hospital: "levelTalukHospital", private_hospital: "levelPrivateHospital", CHC: "levelChc", PHC: "levelPhc", clinic: "levelClinic", unknown: "levelUnknown" }, owners = { government: "ownershipGovernment", private: "ownershipPrivate", trust: "ownershipTrust", unknown: "ownershipUnknown" };
  if (facility.level != null) facts.push(t(levels[facility.level] || "levelUnknown"));
  if (facility.ownership != null) facts.push(t(owners[facility.ownership] || "ownershipUnknown"));
  facts.push(facility.emergency_eligible === true ? t("emergencyVerified") : facility.emergency_24x7 === true ? t("emergencyUnverified") : t("emergencyNotConfirmed"));
  if (facility.ambulance === true) facts.push(t("ambulanceYes")); else if (facility.ambulance === false) facts.push(t("ambulanceNo"));
  if (facility.specialties?.length) facts.push(t("specialty", { value: facility.specialties.slice(0, 4).join(", ") }));
  if (facility.schemes_accepted?.length) facts.push(t("schemes", { value: facility.schemes_accepted.join(", ") }));
  if (facility.opening_hours_note) facts.push(t("openingHours", { value: facility.opening_hours_note }));
  return facts;
}
export function validPhone(phone) { return typeof phone === "string" && /^(?:\+91[\s-]?)?(?:[6-9]\d{9}|0?[1-9]\d{2,4}[\s-]?\d{5,8})$/.test(phone.trim()); }
export function callHref(phone) { return validPhone(phone) ? `tel:${phone.replace(/[ -]/g, "")}` : null; }
