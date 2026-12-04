SERVICE_NORMALIZATION = {
    "general": "general_medicine", "physician": "general_medicine", "general medicine": "general_medicine",
    "emergency": "emergency_trauma", "trauma": "emergency_trauma", "cardiac": "cardiology", "neuro": "neurology",
    "maternity": "maternity_obstetrics", "obstetrics": "maternity_obstetrics", "antenatal": "maternity_obstetrics",
    "paediatrics": "pediatrics", "children": "pediatrics", "orthopaedics": "orthopedics_trauma", "orthopedics": "orthopedics_trauma", "eye": "ophthalmology"
}
SERVICES = {"general_medicine", "emergency_trauma", "cardiology", "neurology", "maternity_obstetrics", "pediatrics", "orthopedics_trauma", "surgery", "icu", "ent", "ophthalmology", "dental", "dermatology"}

def normalize_services(values):
    normalized, unknown = [], []
    for value in values or []:
        key = str(value).strip().casefold(); service = SERVICE_NORMALIZATION.get(key, key if key in SERVICES else None)
        if service: normalized.append(service)
        else: unknown.append(value)
    return list(dict.fromkeys(normalized)), unknown
