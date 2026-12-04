import json
from pathlib import Path
from jsonschema import validate
from src.enrich import evidence_present
from src.export import emergency_eligible
from src.merge import merge_records, within_taluk, blank

def test_evidence_is_case_insensitive_substring():
    assert evidence_present("Open 24 hours", "The clinic is OPEN 24 HOURS daily.")
    assert not evidence_present("24x7", "The clinic is open during the day.")

def test_merge_requires_name_and_distance():
    g={"id":"g","place_id":"p","osm_id":None,"name":"City Hospital","taluk":"mangaluru","address":"a","location":{"lat":12.9141,"lng":74.856},"phone":None,"website":None,"sources":[]}
    o={"name":"City Hospital","taluk":"mangaluru","lat":12.9142,"lng":74.8561,"osm_id":"node/1"}
    assert merge_records([g],[o])[0]["osm_id"] == "node/1"

def test_schema_validation():
    schema=json.loads(Path("schema/facility.schema.json").read_text())
    record=blank("mangaluru","Test Clinic",12.9141,74.8560)
    validate(record,schema)

def test_emergency_requires_verification():
    assert not emergency_eligible({"emergency_24x7":True,"data_quality":{"verified":False}})
    assert emergency_eligible({"emergency_24x7":True,"data_quality":{"verified":True}})

def test_taluk_radius_filter():
    assert within_taluk(12.9141,74.8560) == "mangaluru"
    assert within_taluk(0,0) is None
