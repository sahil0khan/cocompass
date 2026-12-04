import test from "node:test";
import assert from "node:assert/strict";
import { fakeFacilities } from "./fixtures/facilities.fake.js";
import { buildFacts, callHref, groupOptions, normalizeBand } from "../src/features/facility-picker/ranking.js";

const origin = { lat: 12.9141, lng: 74.8560, band: "same_day" };

test("emergency excludes a closer non-eligible facility", () => {
  const result = groupOptions(fakeFacilities, { ...origin, band: "emergency" });
  assert.ok(result.results.every(({ facility }) => facility.emergency_eligible === true));
  assert.equal(result.groups.closest[0]?.facility.id, "fake-district");
});

test("unverified emergency wording is never verified", () => {
  const facts = buildFacts(fakeFacilities.find(({ id }) => id === "fake-taluk"));
  assert.ok(facts.includes("24x7 emergency (not yet verified)"));
  assert.ok(!facts.includes("24x7 emergency (verified)"));
});

test("grouping never shows the same facility twice", () => {
  const grouped = groupOptions(fakeFacilities, origin);
  const ids = Object.values(grouped.groups).flat().map(({ facility }) => facility.id);
  assert.equal(ids.length, new Set(ids).size);
});

test("ties are broken by name after distance", () => {
  const tied = [
    { ...fakeFacilities[2], id: "fake-z", name: "Zeta", location: origin },
    { ...fakeFacilities[2], id: "fake-a", name: "Alpha", location: origin }
  ];
  assert.equal(groupOptions(tied, origin).groups.closest[0].facility.name, "Alpha");
});

test("null fields are skipped and not rendered as null or undefined", () => {
  const facts = buildFacts(fakeFacilities.find(({ id }) => id === "fake-null"));
  assert.ok(facts.every((fact) => !fact.includes("null") && !fact.includes("undefined")));
});

test("radius widening happens once and is reported", () => {
  const result = groupOptions([fakeFacilities[7]], origin);
  assert.equal(result.widened, true);
  assert.equal(result.groups.closest.length, 0);
});

test("unsafe facility strings remain plain strings and UI source uses textContent", async () => {
  assert.equal(fakeFacilities[6].name, "<img onerror=alert(1)>");
  assert.match(await (await import("node:fs/promises")).readFile("src/features/facility-picker/FacilityPicker.js", "utf8"), /textContent/);
  assert.doesNotMatch(await (await import("node:fs/promises")).readFile("src/features/facility-picker/FacilityPicker.js", "utf8"), /innerHTML|dangerouslySetInnerHTML/);
});

test("invalid phone is not made into a tel link", () => {
  assert.equal(callHref("not-a-phone"), null);
});

test("missing band defaults to same_day", () => {
  assert.equal(normalizeBand(undefined), "same_day");
});
