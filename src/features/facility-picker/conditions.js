// Product-editable care categories. These are care types, not diagnoses.
export const CONDITION_RULES = Object.freeze({
  chest_breathing: { keywords: ["chest pain", "chest tight", "breath", "heart"], services: ["cardiology", "icu", "general_medicine"], requiresEmergency: true, minimumLevels: ["taluk_hospital", "private_hospital", "district_hospital"] },
  stroke_neuro: { keywords: ["stroke", "slurred", "face droop", "seizure", "faint"], services: ["neurology", "icu"], requiresEmergency: true, minimumLevels: ["taluk_hospital", "private_hospital", "district_hospital"] },
  pregnancy: { keywords: ["pregnant", "labour", "labor", "antenatal"], services: ["maternity_obstetrics"], requiresEmergency: false, minimumLevels: [] },
  child: { keywords: ["child", "baby", "infant", "my son", "my daughter"], services: ["pediatrics"], requiresEmergency: false, minimumLevels: [] },
  injury: { keywords: ["fracture", "accident", "wound", "bleeding", "burn"], services: ["orthopedics_trauma", "surgery"], requiresEmergency: false, minimumLevels: ["taluk_hospital", "private_hospital", "district_hospital"] },
  general: { keywords: ["fever", "cough", "cold", "headache", "stomach", "rash"], services: ["general_medicine"], requiresEmergency: false, minimumLevels: [] }
});

export const CONDITION_OPTIONS = Object.freeze([
  ["chest_breathing", "conditionChest"], ["stroke_neuro", "conditionStroke"], ["pregnancy", "conditionPregnancy"],
  ["child", "conditionChild"], ["injury", "conditionInjury"], ["general", "conditionGeneral"], ["general", "conditionNotSure"]
]);
export const CONDITION_ICONS = Object.freeze({ chest_breathing: "♡", stroke_neuro: "⚡", pregnancy: "○", child: "☆", injury: "＋", general: "☼" });

export function detectCondition(text) {
  const value = String(text || "").toLowerCase();
  for (const [condition, rule] of Object.entries(CONDITION_RULES)) {
    if (rule.keywords.some((keyword) => value.includes(keyword))) return condition;
  }
  return undefined;
}

if (typeof window !== "undefined") window.detectFacilityCondition = detectCondition;
