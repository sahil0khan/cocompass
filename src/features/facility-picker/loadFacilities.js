const DATA_URL = "/data/facilities.min.json";
const DEV_DATA_URL = "/data/dev/facilities.dev.json";
let memoryFacilities = null;

const isStringOrNull = (value) => typeof value === "string" || value === null;
const isBoolOrNull = (value) => typeof value === "boolean" || value === null;

export function isFacility(value) {
  if (!value || typeof value !== "object") return false;
  const location = value.location;
  const levels = ["PHC", "CHC", "taluk_hospital", "district_hospital", "private_hospital", "clinic", "unknown", null];
  const ownerships = ["government", "private", "trust", "unknown", null];
  const categories = ["general_clinic", "specialized_clinic", "hospital", "pharmacy", "government_health_centre", "unknown"];
  const focuses = ["ent", "dental", "eye", "skin", "womens_health", "pediatric", "orthopedic", "cardiac"];
  return typeof value.id === "string" && typeof value.name === "string" &&
    ["mangaluru", "moodbidri"].includes(value.taluk) && typeof value.address === "string" &&
    location && Number.isFinite(location.lat) && Number.isFinite(location.lng) &&
    isStringOrNull(value.place_id) && isStringOrNull(value.phone) && isStringOrNull(value.website) &&
    levels.includes(value.level) && ownerships.includes(value.ownership) && categories.includes(value.category) &&
    Array.isArray(value.specialty_focus) && value.specialty_focus.every((item) => focuses.includes(item)) &&
    isBoolOrNull(value.emergency_24x7) && isBoolOrNull(value.ambulance) &&
    Array.isArray(value.specialties) && value.specialties.every((item) => typeof item === "string") &&
    Array.isArray(value.schemes_accepted) && value.schemes_accepted.every((item) => typeof item === "string") &&
    (!value.consult_fee_inr || ((value.consult_fee_inr.min == null || Number.isFinite(value.consult_fee_inr.min)) && (value.consult_fee_inr.max == null || Number.isFinite(value.consult_fee_inr.max)))) &&
    isStringOrNull(value.opening_hours_note) && typeof value.emergency_eligible === "boolean" &&
    typeof value.call_before_you_go === "boolean" && typeof value.verified === "boolean";
}

export function validateFacilities(value) {
  return Array.isArray(value) && value.every(isFacility);
}

export async function loadFacilities(fetchImpl = fetch) {
  if (memoryFacilities) return memoryFacilities;
  try {
    const url = typeof window !== "undefined" && new URL(window.location.href).searchParams.get("dev") === "1" ? DEV_DATA_URL : DATA_URL;
    const response = await fetchImpl(url, { credentials: "same-origin" });
    if (!response.ok) throw new Error(`Facilities request failed: ${response.status}`);
    const payload = await response.json();
    if (!validateFacilities(payload)) throw new Error("Facility data failed runtime validation");
    memoryFacilities = payload;
    return memoryFacilities;
  } catch (error) {
    // No guessed facilities: an invalid or unavailable dataset is an empty set.
    memoryFacilities = [];
    throw error;
  }
}

export function clearFacilityCache() { memoryFacilities = null; }
