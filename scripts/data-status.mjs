import { readFile } from "node:fs/promises";

const path = new URL("../data/facilities.min.json", import.meta.url);
const fields = ["level", "ownership", "emergency_24x7", "ambulance", "specialties", "schemes_accepted", "consult_fee_inr", "phone"];
let records;
try { records = JSON.parse(await readFile(path, "utf8")); } catch (error) { console.error("FACILITY DATA EMPTY: data/facilities.min.json could not be loaded."); process.exitCode = 1; process.exit(); }
if (!Array.isArray(records)) { console.error("FACILITY DATA EMPTY: data/facilities.min.json is not an array."); process.exitCode = 1; process.exit(); }
console.log(`Records: ${records.length}`);
if (!records.length) { console.log("FACILITY DATA EMPTY: no curated records are available. Run the pipeline and human verification before using this in production."); process.exit(); }
for (const taluk of ["mangaluru", "moodbidri"]) console.log(`${taluk}: ${records.filter((record) => record.taluk === taluk).length}`);
for (const field of fields) {
  const nulls = records.filter((record) => record[field] == null || (Array.isArray(record[field]) && record[field].length === 0) || (field === "consult_fee_inr" && record[field]?.min == null && record[field]?.max == null)).length;
  console.log(`${field} null-rate: ${(nulls / records.length * 100).toFixed(1)}% (${nulls}/${records.length})`);
}
