from __future__ import annotations
import argparse, json, re
from pathlib import Path
import pandas as pd
import requests
from jsonschema import Draft202012Validator
from .config import TALUK_CENTRES, TALUK_RADII_KM
from .models import Facility
from .utils import distance_km, now_iso, read_json, write_json
ROOT=Path(__file__).resolve().parents[1]
PHONE=re.compile(r"(?:\+91[\s-]?)?(?:[6-9]\d{9}|0?[1-9]\d{2,4}[\s-]?\d{5,8})")
def validate_records(records):
    schema=json.loads((ROOT/"schema/facility.schema.json").read_text()); validator=Draft202012Validator(schema); seen_ids=set(); seen_places=set()
    for r in records:
        flags=r["data_quality"]["flags"]
        for e in validator.iter_errors(r): flags.append("schema_invalid:"+".".join(map(str,e.path)))
        t=r["taluk"]; loc=r["location"]
        if distance_km(loc["lat"],loc["lng"],*TALUK_CENTRES[t]) > TALUK_RADII_KM[t]: flags.append("outside_taluk_radius")
        if r.get("phone") and not PHONE.fullmatch(re.sub(r"[()]","",r["phone"]).strip()): flags.append("invalid_phone")
        if r["website"]:
            try:
                if requests.head(r["website"],timeout=5,allow_redirects=True).status_code >= 400: flags.append("website_unreachable")
            except requests.RequestException: flags.append("website_unreachable")
        if r["id"] in seen_ids: flags.append("duplicate_id")
        if r.get("place_id") and r["place_id"] in seen_places: flags.append("duplicate_place_id")
        seen_ids.add(r["id"]); seen_places.add(r.get("place_id"))
        enriched=["level","ownership","emergency_24x7","ambulance","specialties","schemes_accepted","opening_hours_note"]
        for field in enriched:
            if r.get(field) not in (None,[],{}) and not any(s.get("type")=="website" and s.get("evidence") and field in s["evidence"] for s in r["sources"]): flags.append("missing_evidence:"+field)
    return records
def review_path(): return ROOT/"data/review/needs_verification.csv"
def write_review(records):
    rows=[]
    for r in records:
        rows.append({"id":r["id"],"name":r["name"],"taluk":r["taluk"],"phone":r["phone"],"address":r["address"],"level":r["level"],"emergency_24x7":r["emergency_24x7"],"ambulance":r["ambulance"],"schemes_accepted":"; ".join(r["schemes_accepted"]),"consult_fee_min":r["consult_fee_inr"]["min"],"consult_fee_max":r["consult_fee_inr"]["max"],"flags":"; ".join(sorted(set(r["data_quality"]["flags"]))),"verified":r["data_quality"]["verified"],"verified_by":r["data_quality"]["verified_by"],"verified_on":r["data_quality"]["verified_on"],"notes":""})
    review_path().parent.mkdir(parents=True,exist_ok=True); pd.DataFrame(rows).to_csv(review_path(),index=False)
def apply_review(records):
    if not review_path().exists(): return records
    for row in pd.read_csv(review_path(),keep_default_na=False).to_dict("records"):
        r=next((x for x in records if x["id"]==row["id"]),None)
        if not r: continue
        for f in ("name","taluk","phone","address","level","emergency_24x7","ambulance","verified_by","verified_on"):
            if row.get(f,"") != "": r[f]=row[f]
        if row.get("schemes_accepted","") != "": r["schemes_accepted"]=[x.strip() for x in row["schemes_accepted"].split(";") if x.strip()]
        for key in ("min","max"):
            col="consult_fee_"+key
            if row.get(col,"") != "": r["consult_fee_inr"][key]=float(row[col])
        r["data_quality"]["verified"]=str(row.get("verified","")).lower() in ("true","1","yes")
        if row.get("flags",""): r["data_quality"]["flags"]= [x.strip() for x in row["flags"].split(";") if x.strip()]
    return records
def main():
    p=argparse.ArgumentParser(); p.add_argument("--apply-review",action="store_true"); a=p.parse_args(); records=read_json(ROOT/"data/processed/facilities.json",[])
    if a.apply_review: write_json(ROOT/"data/processed/facilities.json",apply_review(records)); return
    records=validate_records(records); write_json(ROOT/"data/processed/facilities.json",records); write_review(records)
if __name__ == "__main__": main()
