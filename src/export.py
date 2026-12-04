from __future__ import annotations
from pathlib import Path
from .utils import read_json
import json
ROOT=Path(__file__).resolve().parents[1]
def emergency_eligible(r): return r.get("emergency_24x7") is True and r.get("data_quality",{}).get("verified") is True
def export_records(records):
    result=[]
    for r in records:
        result.append({"id":r["id"],"place_id":r.get("place_id"),"name":r["name"],"taluk":r["taluk"],"address":r["address"],"location":r["location"],"phone":r["phone"],"website":r["website"],"level":r["level"],"ownership":r.get("ownership"),"emergency_24x7":r.get("emergency_24x7"),"ambulance":r.get("ambulance"),"specialties":r.get("specialties",[]),"schemes_accepted":r.get("schemes_accepted",[]),"opening_hours_note":r.get("opening_hours_note"),"emergency_eligible":emergency_eligible(r),"call_before_you_go":(not r["data_quality"]["verified"] or r["data_quality"]["confidence"]=="low"),"verified":r["data_quality"]["verified"]})
    return result
def main():
    payload=json.dumps(export_records(read_json(ROOT/"data/processed/facilities.json",[])),separators=(",",":"))
    out=ROOT/"data/export/facilities.min.json"; out.parent.mkdir(parents=True,exist_ok=True); out.write_text(payload)
    (ROOT/"data/facilities.min.json").write_text(payload)
if __name__ == "__main__": main()
