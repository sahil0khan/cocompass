export const CENTRES = Object.freeze({
  mangaluru: Object.freeze({ lat: 12.9141, lng: 74.8560 }),
  moodbidri: Object.freeze({ lat: 13.0680, lng: 74.9950 })
});

export const RADIUS_KM = Object.freeze({ emergency: 20, same_day: 15, routine: 15 });
export const GROUP_LIMITS = Object.freeze({ bestEquipped: 2, otherOptions: 3 });

// Tune these only when the clinical/product team agrees on a new ranking policy.
export const CAPABILITY_WEIGHTS = Object.freeze({
  level: Object.freeze({ district_hospital: 40, taluk_hospital: 30, private_hospital: 30, CHC: 25, PHC: 10, clinic: 5 }),
  emergencyEligible: 30,
  ambulance: 10,
  specialty: 2,
  maxSpecialties: 5,
  verified: 5
});

export const COST_ORDER = Object.freeze({ government: 0, trust: 1, private: 2, unknown: 3 });
export const SERVICE_KEYS = Object.freeze(["general_medicine", "emergency_trauma", "cardiology", "neurology", "maternity_obstetrics", "pediatrics", "orthopedics_trauma", "surgery", "icu", "ent", "ophthalmology", "dental", "dermatology"]);
export const CATEGORY_WEIGHTS = Object.freeze({ government_health_centre: 24, general_clinic: 22, specialized_clinic: 20, hospital: 8, unknown: 0 });

export const LEVEL_LABEL_KEYS = Object.freeze({
  district_hospital: "levelDistrictHospital",
  taluk_hospital: "levelTalukHospital",
  private_hospital: "levelPrivateHospital",
  CHC: "levelChc",
  PHC: "levelPhc",
  clinic: "levelClinic",
  unknown: "levelUnknown"
});
