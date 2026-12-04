from __future__ import annotations
import argparse, json
from pathlib import Path
from .utils import read_json, today
from .services import normalize_services

ROOT = Path(__file__).resolve().parents[1]
OVERRIDE_FIELDS = ("level", "ownership", "emergency_24x7", "ambulance", "specialties", "schemes_accepted", "consult_fee_inr", "opening_hours_note", "category", "specialty_focus", "gov_subtype", "practice_system")

def emergency_eligible(record): return record.get("emergency_24x7") is True and record.get("data_quality", {}).get("verified") is True
def cost_tier(ownership): return ownership if ownership in ("government", "trust", "private") else "unknown"
def accepts_scheme(schemes):
    if not schemes: return None
    return True if any(any(key in str(scheme).casefold() for key in ("ayushman bharat", "pm-jay", "arogya karnataka")) for scheme in schemes) else None

def load_overrides(include_examples=False):
    overrides = read_json(ROOT / "data/overrides/facilities.overrides.json", {}) or {}
    return overrides if include_examples else {key: value for key, value in overrides.items() if not key.startswith("example-")}

def apply_overrides(records, overrides):
    for record in records:
        key = record.get("id")
        override = overrides.get(key) or overrides.get(record.get("place_id"))
        if not override: continue
        for field in OVERRIDE_FIELDS:
            if field in override: record[field] = override[field]
        if any(field in override for field in ("category", "specialty_focus", "gov_subtype", "practice_system")):
            record["category_basis"] = "manual"; record["category_confidence"] = "high"
        if "verified_by" in override: record["data_quality"]["verified_by"] = override["verified_by"]
        if "verified_on" in override: record["data_quality"]["verified_on"] = override["verified_on"]
        record["data_quality"]["verified"] = bool(record["data_quality"].get("verified_by") and record["data_quality"].get("verified_on"))
        record["sources"].append({"type": "manual", "url": None, "retrieved_on": today(), "evidence": "Hand-verified override"})
    return records

def export_records(records, overrides=None):
    records = apply_overrides(records, overrides or {})
    result = []
    for record in records:
        quality = record.get("data_quality", {})
        schemes = record.get("schemes_accepted", [])
        specialties, unknown_services = normalize_services(record.get("specialties", []))
        if unknown_services:
            record.setdefault("data_quality", {}).setdefault("flags", []).append("unknown_specialty")
        if "excluded_not_care" in quality.get("flags", []): continue
        result.append({
            "id": record["id"], "place_id": record.get("place_id"), "name": record["name"], "taluk": record["taluk"], "address": record["address"], "location": record["location"],
            "phone": record.get("phone"), "website": record.get("website"), "level": record.get("level"), "ownership": record.get("ownership"), "emergency_24x7": record.get("emergency_24x7"), "ambulance": record.get("ambulance"),
            "category": record.get("category", "unknown"), "specialty_focus": record.get("specialty_focus", []), "gov_subtype": record.get("gov_subtype"), "practice_system": record.get("practice_system", "unknown"), "category_confidence": record.get("category_confidence", "low"),
            "specialties": specialties, "schemes_accepted": schemes, "consult_fee_inr": record.get("consult_fee_inr", {"min": None, "max": None, "as_of": None}), "opening_hours_note": record.get("opening_hours_note"),
            "emergency_eligible": emergency_eligible(record), "cost_tier": cost_tier(record.get("ownership")), "accepts_scheme": accepts_scheme(schemes),
            "call_before_you_go": (not quality.get("verified", False) or quality.get("confidence") == "low"), "verified": quality.get("verified", False)
        })
    return result

def main():
    parser = argparse.ArgumentParser(); parser.add_argument("--include-examples", action="store_true"); args = parser.parse_args()
    records = read_json(ROOT / "data/processed/facilities.json", []) or []
    payload = json.dumps(export_records(records, load_overrides(args.include_examples)), separators=(",", ":"))
    (ROOT / "data/export").mkdir(parents=True, exist_ok=True); (ROOT / "data/export/facilities.min.json").write_text(payload); (ROOT / "data/facilities.min.json").write_text(payload)
if __name__ == "__main__": main()
