// Keep this object shaped for future hi/kn locale files. Facility data itself
// is never translated or paraphrased.
export const facilityPickerI18n = {
  en: {
    loading: "Loading nearby care options…",
    title: "Nearby care options",
    emergencyBannerPrefix: "Call ",
    emergencyBannerAmbulance: "108 (ambulance)",
    emergencyBannerOr: " or ",
    emergencyBannerEmergency: "112",
    emergencyBannerSuffix: " now",
    emergencyLabel: "Emergency",
    sameDayLabel: "Same-day care",
    routineLabel: "Routine care",
    approximateDistance: "Distances are approximate.",
    widenedNotice: "We widened the search once to show more options.",
    noOptions: "We could not find a verified option nearby",
    dataError: "Nearby care options could not be loaded.",
    retry: "Try again",
    close: "Close nearby care options",
    chooseTaluk: "Choose a taluk to find nearby options",
    chooseMangaluru: "Mangaluru",
    chooseMoodbidri: "Moodbidri",
    closest: "Closest",
    bestEquipped: "Best equipped",
    otherOptions: "Other options",
    aboutAway: "about {distance} km away (straight line)",
    directions: "Directions",
    call: "Call",
    callBefore: "Please call before you go. Details not fully verified.",
    emergencyVerified: "24x7 emergency (verified)",
    emergencyUnverified: "24x7 emergency (not yet verified)",
    emergencyNotConfirmed: "Emergency service: not confirmed",
    needsInternet: "Needs internet to open maps",
    howWeRank: "How we rank these",
    rankingRules: "Closest is the nearest eligible facility. Best equipped uses facility level, verified 24x7 emergency status, ambulance availability, up to five listed specialties, and human verification. Ties are broken by distance, then name.",
    address: "Address",
    levelDistrictHospital: "District hospital",
    levelTalukHospital: "Taluk hospital",
    levelPrivateHospital: "Private hospital",
    levelChc: "Community health centre",
    levelPhc: "Primary health centre",
    levelClinic: "Clinic",
    levelUnknown: "Not stated",
    ownershipGovernment: "Government",
    ownershipPrivate: "Private",
    ownershipTrust: "Trust",
    ownershipUnknown: "Not stated",
    ambulanceYes: "Ambulance: available",
    ambulanceNo: "Ambulance: not confirmed",
    specialty: "Specialties: {value}",
    schemes: "Schemes accepted: {value}",
    openingHours: "Opening hours: {value}",
    noPhone: "Call unavailable",
    searchGoogle: "Search in Google Maps",
    call108: "Call 108",
    call112: "Call 112"
  }
};

export const t = (key, values = {}, locale = "en") => {
  let value = facilityPickerI18n[locale]?.[key] || facilityPickerI18n.en[key] || key;
  Object.entries(values).forEach(([name, replacement]) => { value = value.replace(`{${name}}`, String(replacement)); });
  return value;
};
