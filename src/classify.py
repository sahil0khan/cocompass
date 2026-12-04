from __future__ import annotations
import argparse, random, re
from collections import Counter
from pathlib import Path
from .classify_rules import *
from .utils import read_json, write_json
ROOT=Path(__file__).resolve().parents[1]
FIELDS=("category","specialty_focus","gov_subtype","practice_system")
def normalize_name(value):
    value=str(value or "").lower().replace("&"," and ").replace("paediatric","pediatric").replace("gynaecology","gynecology")
    for source,target in KANNADA.items(): value=value.replace(source,target)
    return re.sub(r"\s+"," ",re.sub(r"[^\w\s]"," ",value,flags=re.UNICODE)).strip()
def sources(record):
    types={str(item).lower() for item in record.get("google_types",[])}; primary=str(record.get("google_primary_type") or "").lower(); tags={str(k).lower():str(v).lower() for k,v in (record.get("osm_tags") or {}).items()}; return types,primary,tags
def keyword_hit(text, term):
    return bool(re.search(rf"\b{re.escape(term)}\b", text, re.I)) if term.isalnum() and len(term) <= 4 else term in text
def specialty_focus(name,types,tags):
    found=[]
    for focus,terms in SPECIALTY_PATTERNS.items():
        positions=[name.find(term) for term in terms if keyword_hit(name, term)]
        if positions: found.append((min(positions), focus))
    result=[focus for _,focus in sorted(found)]
    for key,focus in GOOGLE_TYPE_SPECIALTY.items():
        if key in types and focus not in result: result.append(focus)
    value=tags.get("healthcare:speciality","")
    for key,focus in OSM_SPECIALTY.items():
        if key in value and focus not in result: result.append(focus)
    return result
def practice_system(name):
    for term,value in PRACTICE_TERMS.items():
        if term in name: return value
    return "unknown"
def classify_record(record):
    if record.get("category_basis")=="manual": return record
    name=normalize_name(record.get("name")); types,primary,tags=sources(record); all_types=types|({primary} if primary else set()); flags=record.setdefault("data_quality",{}).setdefault("flags",[]); focus=specialty_focus(name,types,tags)
    if any(term in name or any(term in value for value in all_types) for term in EXCLUDE_TERMS): category,basis,confidence="unknown","R0_exclude","high"; flags.append("excluded_not_care")
    else:
        pharmacy=any(key in all_types for key in ("pharmacy","drugstore")) or tags.get("amenity")=="pharmacy" or any(keyword_hit(name, term) for term in PHARMACY_TERMS) or "ಔಷಧಾಲಯ" in str(record.get("name", ""))
        if pharmacy:
            category,basis,confidence="pharmacy","R1_pharmacy","high" if tags.get("amenity")=="pharmacy" or any(keyword_hit(name, term) for term in PHARMACY_TERMS) else "low"
            if "hospital" in name or "clinic" in name: flags.append("inside_facility_review")
        elif pattern_hit(name,GOVERNMENT_PATTERNS):
            category,basis,confidence="government_health_centre","R2_gov_name","medium"; record["ownership"]=record.get("ownership") or "government"
        else:
            beds=tags.get("beds"); osm_hospital=tags.get("amenity")=="hospital"; hospital_name=pattern_hit(name,HOSPITAL_PATTERNS)
            if osm_hospital or (beds and beds.isdigit() and int(beds)>0) or hospital_name: category,basis,confidence="hospital","R3_osm_hospital" if osm_hospital or beds else "R3_hospital_name","high" if osm_hospital or beds else "medium"
            elif focus: category,basis,confidence="specialized_clinic","R4_specialty","medium"
            elif any(key in types for key in ("doctor","health")) or tags.get("amenity") in ("clinic","doctors") or tags.get("healthcare") in ("clinic","doctor") or pattern_hit(name,CLINIC_PATTERNS): category,basis,confidence="general_clinic","R5_clinic","medium"
            elif "hospital" in all_types: category,basis,confidence="hospital","R6_google_type_only","low"; flags.append("google_type_only")
            else: category,basis,confidence="unknown","R7_unclassified","low"; flags.append("unclassified")
        record["gov_subtype"]=None
        if category=="government_health_centre":
            if re.search(r"phc|primary health",name): record["gov_subtype"]="phc"
            elif re.search(r"chc|community health",name): record["gov_subtype"]="chc"
            elif re.search(r"uphc|urban health",name): record["gov_subtype"]="uphc"
            elif re.search(r"hwc|ayushman|arogya mandir|health and wellness",name): record["gov_subtype"]="hwc"
            elif "sub centre" in name: record["gov_subtype"]="sub_centre"
            elif "dispensary" in name: record["gov_subtype"]="dispensary"
    record["category"],record["category_basis"],record["category_confidence"]=category,basis,confidence; record["specialty_focus"]=focus; record["practice_system"]=practice_system(name); return record
def apply_manual_overrides(records,overrides):
    for record in records:
        override=overrides.get(record.get("id")) or overrides.get(record.get("place_id"))
        if override:
            for field in FIELDS:
                if field in override: record[field]=override[field]
            record["category_basis"]="manual"; record["category_confidence"]="high"
    return records
def main():
    parser=argparse.ArgumentParser(); parser.add_argument("--report",action="store_true"); args=parser.parse_args(); records=read_json(ROOT/"data/processed/facilities.json",[]) or []; overrides=read_json(ROOT/"data/overrides/facilities.overrides.json",{}) or {}; records=apply_manual_overrides([classify_record(record) for record in records],overrides); write_json(ROOT/"data/processed/facilities.json",records)
    if args.report:
        categories=Counter(r.get("category","unknown") for r in records); specialties=Counter(s for r in records for s in r.get("specialty_focus",[])); unknown=categories.get("unknown",0); print("Categories:",dict(categories)); print("Specialties:",dict(specialties)); print(f"Unknown: {(unknown/len(records)*100 if records else 0):.1f}%")
        for record in random.Random(7).sample(records,min(30,len(records))): print(f"{record.get('name')} | {record.get('category')} | {record.get('category_basis')}")
        if records and unknown/len(records)>.15:
            tokens=Counter(token for record in records if record.get("category")=="unknown" for token in normalize_name(record.get("name")).split()); print("Most common unclassified tokens:",tokens.most_common(20))
if __name__=="__main__": main()
