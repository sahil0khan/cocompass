from src.classify import classify_record
from src.export import export_records
from src.merge import blank

def facility(name, **extra):
    record=blank("mangaluru", name, 12.9141, 74.8560)
    record.update(extra)
    return classify_record(record)

def test_name_and_source_classification_examples():
    assert facility("Wenlock District Hospital")["category"] == "hospital"
    assert facility("Primary Health Centre Moodbidri")["category"] == "government_health_centre"
    assert facility("Primary Health Centre Moodbidri")["gov_subtype"] == "phc"
    assert facility("Community Health Centre Surathkal")["gov_subtype"] == "chc"
    assert facility("Sri Ganesh ENT Clinic")["specialty_focus"] == ["ent"]
    assert facility("City Dental Care")["category"] == "specialized_clinic"
    assert facility("Vasan Eye Hospital")["specialty_focus"] == ["eye"]
    assert facility("Ortho and Child Care Clinic")["specialty_focus"] == ["pediatric", "orthopedic"] or facility("Ortho and Child Care Clinic")["specialty_focus"] == ["orthopedic", "pediatric"]

def test_pharmacy_and_excluded_rules_win_first():
    assert facility("Shree Medicals")["category"] == "pharmacy"
    pharmacy=facility("City Hospital Pharmacy")
    assert pharmacy["category"] == "pharmacy" and "inside_facility_review" in pharmacy["data_quality"]["flags"]
    assert "excluded_not_care" in facility("Sunrise Diagnostic Centre")["data_quality"]["flags"]
    assert "excluded_not_care" in facility("Lakshmi Opticals")["data_quality"]["flags"]

def test_other_sources_and_practice_system():
    assert facility("Dr. Rao Clinic")["category"] == "general_clinic"
    ayur=facility("Ayurveda Wellness Clinic")
    assert ayur["category"] == "general_clinic" and ayur["practice_system"] == "ayurveda"
    assert facility("Neutral Place", osm_tags={"amenity":"hospital", "beds":"20"})["category"] == "hospital"
    weak=facility("Neutral Place", google_types=["hospital"])
    assert weak["category"] == "hospital" and weak["category_confidence"] == "low" and "google_type_only" in weak["data_quality"]["flags"]

def test_manual_classification_survives_and_never_changes_emergency():
    record=facility("Manual Facility", emergency_24x7=True)
    record.update(category="specialized_clinic", specialty_focus=["dental"], category_basis="manual", category_confidence="high")
    before=(record["emergency_24x7"], record.get("emergency_eligible"))
    classify_record(record)
    assert record["category"] == "specialized_clinic" and record["specialty_focus"] == ["dental"]
    assert (record["emergency_24x7"], record.get("emergency_eligible")) == before

def test_excluded_records_are_dropped_at_export():
    record=facility("Sunrise Diagnostic Centre")
    assert export_records([record]) == []
