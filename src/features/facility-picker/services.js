import { SERVICE_KEYS } from "./config.js";

export const SERVICE_NORMALIZATION = Object.freeze({
  general: "general_medicine", physician: "general_medicine", "general medicine": "general_medicine",
  emergency: "emergency_trauma", trauma: "emergency_trauma", cardiology: "cardiology", cardiac: "cardiology",
  neurology: "neurology", neuro: "neurology", maternity: "maternity_obstetrics", obstetrics: "maternity_obstetrics", antenatal: "maternity_obstetrics",
  paediatrics: "pediatrics", pediatrics: "pediatrics", children: "pediatrics", orthopaedics: "orthopedics_trauma", orthopedics: "orthopedics_trauma",
  surgery: "surgery", icu: "icu", ent: "ent", ophthalmology: "ophthalmology", eye: "ophthalmology", dental: "dental", dermatology: "dermatology"
});

export function normalizeService(value) {
  const key = String(value || "").trim().toLowerCase();
  const canonical = SERVICE_NORMALIZATION[key] || (SERVICE_KEYS.includes(key) ? key : null);
  return canonical;
}

export function normalizeServices(values) { return (Array.isArray(values) ? values : []).map(normalizeService).filter(Boolean); }
