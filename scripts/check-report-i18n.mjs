import fs from "node:fs";
import process from "node:process";

const reportSource = fs.readFileSync("src-tauri/src/report.rs", "utf8");
const catalogSource = fs.readFileSync("src-tauri/src/report_i18n.rs", "utf8");

const reportTextPattern =
  /report_text\(\s*[^,]+,\s*"(?:\\.|[^"\\])*"\s*,\s*"((?:\\.|[^"\\])*)"/g;
const reportKeys = new Set();
for (const match of reportSource.matchAll(reportTextPattern)) {
  reportKeys.add(match[1]);
}

const languageFunctions = {
  "fr-FR": "french",
  "ru-RU": "russian",
  "ko-KR": "korean",
  "ar-SA": "arabic"
};

function functionBody(name) {
  const start = catalogSource.indexOf(`fn ${name}(`);
  if (start < 0) throw new Error(`Missing report translation function: ${name}`);
  const matchStart = catalogSource.indexOf("match english {", start);
  if (matchStart < 0) throw new Error(`Missing match block in ${name}`);
  let depth = 0;
  for (let index = matchStart; index < catalogSource.length; index += 1) {
    if (catalogSource[index] === "{") depth += 1;
    if (catalogSource[index] === "}") {
      depth -= 1;
      if (depth === 0) return catalogSource.slice(matchStart, index + 1);
    }
  }
  throw new Error(`Unterminated match block in ${name}`);
}

function translationKeys(name) {
  const body = functionBody(name);
  const keys = new Set();
  const armPattern =
    /((?:(?:"(?:\\.|[^"\\])*")\s*(?:\|\s*)?)+)=>\s*(?:"(?:\\.|[^"\\])*"|[^,\n]+)/gs;
  for (const match of body.matchAll(armPattern)) {
    for (const literal of match[1].matchAll(/"((?:\\.|[^"\\])*)"/g)) {
      keys.add(literal[1]);
    }
  }
  return keys;
}

const result = {};
let failed = false;
for (const [locale, functionName] of Object.entries(languageFunctions)) {
  const keys = translationKeys(functionName);
  const missing = [...reportKeys].filter(
    (key) => !keys.has(key) && !key.startsWith("LATTICE BACKUP")
  );
  result[locale] = { missingCount: missing.length, missing };
  if (missing.length > 0) failed = true;
}

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ reportKeys: reportKeys.size, ...result }, null, 2));
} else if (failed) {
  for (const [locale, { missing }] of Object.entries(result)) {
    if (missing.length === 0) continue;
    console.error(`Missing ${locale} report translations (${missing.length}):`);
    for (const key of missing) console.error(`- ${key}`);
  }
  process.exitCode = 1;
} else {
  console.log(`Report translation catalogs are complete for ${reportKeys.size} strings.`);
}
