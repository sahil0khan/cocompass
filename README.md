# Facility data pipeline

Curated, verifiable healthcare facilities for only the Mangaluru and Moodbidri taluks. Unknown facts remain null; this pipeline is deliberately safety-first.

The current branch also contains the latest `origin/main` mobile PWA/chatbot UI. Its nearby-care handoff now opens the curated facility picker; it does not call Google Places or an LLM from the browser.

## Setup

Use Python 3.11+, create a virtual environment, and install `requirements.txt`. Copy `.env.example` to `.env` and fill credentials. Never commit `.env` or `data/raw/`.

## Run order

```bash
python -m src.seed_google --limit 5 --dry-run
python -m src.seed_osm --limit 5 --dry-run
python -m src.merge --limit 5 --dry-run
python -m src.seed_google
python -m src.seed_osm
python -m src.merge
python -m src.classify --report
python -m src.enrich
python -m src.validate
python -m src.export
```

`--limit` limits returned records and `--dry-run` performs no network call or quota-consuming request. Google and OSM responses are cached under `data/raw/`; reruns reuse those files. Google seeding uses Places API New, a restricted field mask, throttling, and exponential retry. `--only-new-queries` runs only the pharmacy/category query set and preserves the existing Google seed cache. Do not run full seeding until you have confirmed it.

## Human verification

`validate` writes `data/review/needs_verification.csv`. A human can correct the listed fields, set `verified`, `verified_by`, and `verified_on`, then run:

```bash
python -m src.validate --apply-review
python -m src.export
```

Emergency eligibility is true only for a verified record with an explicitly evidenced `emergency_24x7=true`. Low-confidence or unverified records get `call_before_you_go=true`.

## Tests

```bash
pytest -q
```

## Known limitations and terms

Website pages may block automated retrieval, JavaScript-only content is not extracted, and third-party source data can become stale. Coordinates and taluk assignment are radius-based and should be manually checked. LLM output is accepted only with an exact evidence substring. For production, refresh Google fields live and do not rely on long-term caching; this repository stores `place_id` and limited fields for hackathon use.

## Nearby care options

The chatbot calls `window.openFacilityPicker({ band, condition, lat, lng })`. `band` is normalized to `same_day` when absent or invalid. `condition` is a care-type category from `src/features/facility-picker/conditions.js`, never a diagnosis. If coordinates are absent, the picker requests browser location; on denial it asks for Mangaluru or Moodbidri and labels centre-based distances as approximate. Pharmacy requests remain a plain Google Maps link because pharmacies are not in the curated dataset.

The picker loads `/data/facilities.min.json`, validates its shape at runtime, and uses only stored fields for card facts. Production data is currently pipeline output; `npm run data:status` prints its count, taluk counts, and null rates and clearly reports an empty dataset. For UI work only, `?dev=1` loads the clearly fake `data/dev/facilities.dev.json`; production never falls back to it. An empty or invalid production file shows the unavailable-data state and a Google Maps search button.

Suitability is deterministic: condition requirements are in `conditions.js`; distance, eligibility, coverage, referral wording, cost ordering, and grouping are pure functions in `ranking.js`; tunable level/service/emergency/ambulance/verification weights and radius limits are in `config.js`. Cards identify Closest, Lowest cost, and Best match, show only stored fee values with their `as_of` date, and use static referral text. The picker deliberately includes no fares, transit routes, Google API calls, LLM calls, diagnoses, or generated facility summaries. Directions are ordinary Google Maps links and calls require a valid Indian phone number.

### Data flow and overrides

The pipeline writes canonical records to `data/processed/facilities.json`; `src/export.py` writes the PWA payload to both `data/export/facilities.min.json` and `data/facilities.min.json`. `data/raw/` remains cached and gitignored. Hand-verified corrections belong in `data/overrides/facilities.overrides.json`, keyed by facility `id` or `place_id`, and are applied during export:

```bash
python -m src.export
python -m src.export --include-examples
```

Example override entries are prefixed `example-` and ignored by default. A record becomes verified through an override only when both `verified_by` and `verified_on` are present; exports add a `manual` source. Unknown specialty text is dropped after normalization and flagged rather than guessed. `src/classify_rules.py` is the editable source for category keywords, Kannada keywords, specialty terms, practice-system terms, and ordered rule inputs. Run `python -m src.classify --report` for category/specialty counts, the unknown percentage, and a deterministic 30-record spot-check; above 15% unknown it also prints common unclassified tokens. Edit `conditions.js` to change picker care-type keywords or required services, and edit `config.js` to tune ranking weights. Never put real facility data in `data/dev/`.

The service worker precaches the facility JSON and its versioned cache name is in `sw.js`; update that name when the dataset changes. Fake test-only records are in `tests/fixtures/facilities.fake.js`.

Tests:

```bash
npm run test:facility-picker
pytest -q
```

---

# Medical Record Keeper

A simple, accessible medical-record and reminder page. It uses plain HTML, CSS, and JavaScript; there are no packages or build steps.

## Open the app

Open `index.html` in a recent browser. The app works offline after the files are on your device. Your profiles, reminders, and display settings are saved in that browser's local storage.

## Using the app

- The profile card shows common details: name, age, weight, height, and blood group. Open **View details** for emergency information and the saved record list; choose **Add new record** there to add a record.
- Use **Edit profile** in the details panel to update personal details, including weight and height.
- Ask about saved health records by keyword or date using **How may I help you?**
- Add reminders and appointments, mark them done, or delete them. The app asks before deleting.
- Use **Print records** to print or save a PDF from your browser's print dialog.
- Open **Settings** to change text size, switch to high contrast, or clear all saved data.
- For SOS, choose **Call emergency**, then confirm with **Yes, call**. The emergency number can be changed in the profile.

## Reset data

Open **Settings** and choose **Clear all data**, then confirm. The app restores its sample profiles the next time it loads. You can also clear this page's site data in your browser settings.

The app does not send records to a server. For safety, do not rely on this page as a substitute for emergency services or professional medical advice.
