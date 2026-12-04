from __future__ import annotations
import argparse, json, re
from pathlib import Path
from rapidfuzz.fuzz import ratio
from .config import TALUK_CENTRES, TALUK_RADII_KM
from .utils import distance_km, stable_id, now_iso, read_json, write_json
ROOT=Path(__file__).resolve().parents[1]

def within_taluk(lat,lng):
    nearest=min(TALUK_CENTRES,key=lambda t: distance_km(lat,lng,*TALUK_CENTRES[t]))
    return nearest if distance_km(lat,lng,*TALUK_CENTRES[nearest]) <= TALUK_RADII_KM[nearest] else None

def names_match(a,b): return ratio(re.sub(r"[^a-z0-9]","",a.lower()),re.sub(r"[^a-z0-9]","",b.lower())) >= 78
def blank(taluk,name,lat,lng,address=""):
    stamp=now_iso(); return {"id":stable_id(taluk,name,f"{lat},{lng}"),"place_id":None,"osm_id":None,"name":name,"name_kn":None,"taluk":taluk,"address":address,"pincode":None,"location":{"lat":lat,"lng":lng},"phone":None,"website":None,"level":None,"ownership":None,"category":"unknown","specialty_focus":[],"gov_subtype":None,"practice_system":"unknown","category_basis":None,"category_confidence":"low","google_types":[],"google_primary_type":None,"osm_tags":{},"emergency_24x7":None,"ambulance":None,"specialties":[],"schemes_accepted":[],"consult_fee_inr":{"min":None,"max":None,"as_of":None},"opening_hours_note":None,"transit_notes":None,"data_quality":{"verified":False,"verified_by":None,"verified_on":None,"confidence":"low","flags":[]},"sources":[],"created_at":stamp,"updated_at":stamp}

def google_record(item):
    p=item["place"]; loc=p.get("location",{}); t=within_taluk(loc.get("latitude"),loc.get("longitude")) if loc else None
    if not t: return None
    r=blank(t,p.get("displayName",{}).get("text", "Unknown"),loc["latitude"],loc["longitude"],p.get("formattedAddress", "")); r.update(place_id=p.get("id"),phone=p.get("nationalPhoneNumber"),website=p.get("websiteUri"),google_types=item.get("google_types",p.get("types",[])),google_primary_type=item.get("google_primary_type",p.get("primaryType"))); r["sources"]=[{"type":"google_places","url":p.get("websiteUri"),"retrieved_on":item.get("retrieved_on",now_iso()[:10]),"evidence":None}]; return r

def merge_records(google, osm):
    out=[]; used=set()
    for g in google:
        match=None
        for i,o in enumerate(osm):
            if i not in used and g["taluk"]==o["taluk"] and names_match(g["name"],o["name"]) and distance_km(g["location"]["lat"],g["location"]["lng"],o["lat"],o["lng"]) < .15: match=(i,o); break
        if match:
            i,o=match; used.add(i); g["osm_id"]=o["osm_id"]; g["phone"]=g["phone"] or o.get("phone"); g["website"]=g["website"] or o.get("website"); g["osm_tags"]=o.get("osm_tags",o.get("tags",{})); g["sources"].append({"type":"osm","url":o.get("website"),"retrieved_on":now_iso()[:10],"evidence":None})
        out.append(g)
    for i,o in enumerate(osm):
        if i in used: continue
        r=blank(o["taluk"],o["name"],o["lat"],o["lng"]); r.update(osm_id=o["osm_id"],phone=o.get("phone"),website=o.get("website"),osm_tags=o.get("osm_tags",o.get("tags",{}))); r["sources"]=[{"type":"osm","url":o.get("website"),"retrieved_on":now_iso()[:10],"evidence":None}]; out.append(r)
    for r in out: r["id"]=stable_id(r["taluk"],r["name"],r.get("place_id") or r.get("osm_id") or "")
    return out

def main():
    p=argparse.ArgumentParser(); p.add_argument("--limit",type=int); p.add_argument("--dry-run",action="store_true"); a=p.parse_args()
    if a.dry_run: return
    g=[google_record(x) for x in read_json(ROOT/"data/raw/google/seed.json",[])]; g=[x for x in g if x]
    o=read_json(ROOT/"data/raw/osm/seed.json",[]); write_json(ROOT/"data/processed/facilities.json",merge_records(g,o))
if __name__ == "__main__": main()
