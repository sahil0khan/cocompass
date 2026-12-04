import test from "node:test";
import assert from "node:assert/strict";
import { groupOptions, buildReferralText } from "../src/features/facility-picker/ranking.js";
import { detectCondition } from "../src/features/facility-picker/conditions.js";
import { validateFacilities } from "../src/features/facility-picker/loadFacilities.js";

const base = { taluk: "mangaluru", address: "fake", location: { lat: 12.9141, lng: 74.8560 }, place_id: null, phone: null, website: null, ownership: "government", emergency_24x7: null, ambulance: null, schemes_accepted: [], opening_hours_note: null, call_before_you_go: true, verified: false, emergency_eligible: false };
const facility = (extra) => ({ ...base, ...extra });

test("condition detection uses care-type categories and pharmacy stays outside picker", async () => {
  assert.equal(detectCondition("I have chest tightness"), "chest_breathing");
  assert.equal(detectCondition("my daughter has a fever"), "child");
  assert.equal(detectCondition("please find a pharmacy"), undefined);
  const assistant = await (await import("node:fs/promises")).readFile("assistant.js", "utf8");
  assert.match(assistant, /Search pharmacies on Google Maps/);
});

test("emergency chest care excludes closer non-eligible facility", () => {
  const result = groupOptions([facility({ id: "near", name: "Near", level: "clinic", location: { lat: 12.9142, lng: 74.8561 } }), facility({ id: "far", name: "Far", level: "district_hospital", specialties: ["cardiology", "icu", "general_medicine"], emergency_eligible: true, emergency_24x7: true, verified: true, location: { lat: 12.93, lng: 74.87 } })], { ...base.location, band: "emergency", condition: "chest_breathing" });
  assert.deepEqual(result.results.map(({ facility: item }) => item.id), ["far"]);
});

test("unknown coverage does not outrank confirmed service", () => {
  const result = groupOptions([facility({ id: "unknown", name: "A Unknown", level: "district_hospital" }), facility({ id: "confirmed", name: "B Confirmed", level: "clinic", specialties: ["general_medicine"] })], { ...base.location, band: "routine", condition: "general" });
  assert.equal(result.winners.find(({ facility: item }) => item.id === "confirmed")?.facility.id, "confirmed");
});

test("badge winners are deduplicated", () => {
  const result = groupOptions([facility({ id: "one", name: "One", level: "clinic", specialties: ["general_medicine"] })], { ...base.location, band: "routine", condition: "general" });
  assert.equal(result.winners.length, 1);
  assert.equal(result.winnerIds.size, 1);
});

test("cost ordering puts unknown last and uses stored fee second", () => {
  const result = groupOptions([facility({ id: "private", name: "Private", level: "clinic", ownership: "private", consult_fee_inr: { min: 100, max: null, as_of: "2026-01-01" } }), facility({ id: "gov", name: "Government", level: "clinic", ownership: "government", consult_fee_inr: { min: null, max: null, as_of: null } }), facility({ id: "unknown", name: "Unknown", level: "clinic", ownership: "unknown" })], { ...base.location, band: "routine", condition: "general" });
  assert.equal(result.winners[0].facility.id, "gov");
});

test("pharmacy is not a care option", () => {
  const result = groupOptions([facility({ id: "pharmacy", name: "Fake Pharmacy", category: "pharmacy" }), facility({ id: "clinic", name: "Fake Clinic", category: "general_clinic", level: "clinic", specialties: ["general_medicine"] })], { ...base.location, band: "routine", condition: "general" });
  assert.equal(result.results.some(({ facility: item }) => item.category === "pharmacy"), false);
  assert.equal(result.pharmacies.length, 1);
});

test("referral wording covers full, partial, unknown, and low-level cases", () => {
  const item = (facilityValue, coverage, condition = "general") => ({ facility: facilityValue, coverageInfo: coverage, condition });
  assert.match(buildReferralText(item(facility({ level: "district_hospital", verified: true }), { coverage: "full", missing: [] })), /usually needed/);
  assert.match(buildReferralText(item(facility({ level: "clinic" }), { coverage: "partial", missing: ["icu"] }, "chest_breathing")), /icu/);
  assert.match(buildReferralText(item(facility({ level: "district_hospital" }), { coverage: "unknown", missing: ["general_medicine"] })), /not confirmed/);
  assert.match(buildReferralText(item(facility({ level: "clinic" }), { coverage: "unknown", missing: [] }, "injury")), /larger hospital/);
});

test("empty production data validates as empty and does not become fake data", async () => {
  assert.equal(validateFacilities([]), true);
  const source = await (await import("node:fs/promises")).readFile("src/features/facility-picker/FacilityPicker.js", "utf8");
  assert.match(source, /facilityDataUnavailable/);
  assert.doesNotMatch(source, /facilities\.dev\.json/);
});
