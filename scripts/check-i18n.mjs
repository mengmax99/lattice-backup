import fs from "node:fs";
import process from "node:process";
import ts from "typescript";

const parse = (path) =>
  ts.createSourceFile(path, fs.readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true);

const propertyName = (node) => {
  if (!node) return null;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  return null;
};

function listTsxFiles(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      files.push(...listTsxFiles(path));
    } else if (entry.name.endsWith(".tsx")) {
      files.push(path);
    }
  }
  return files;
}

function findObject(source, name) {
  let result = null;
  const visit = (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === name &&
      node.initializer &&
      ts.isObjectLiteralExpression(node.initializer)
    ) {
      result = node.initializer;
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return result;
}

const source = parse("src/i18n.ts");
const exact = findObject(source, "exactTranslations");
const multilingual = findObject(source, "multilingualTranslations");
if (!exact || !multilingual) {
  throw new Error("Could not locate translation catalogs in src/i18n.ts");
}

const exactEntries = [];
for (const property of exact.properties) {
  if (!ts.isPropertyAssignment(property) || !ts.isStringLiteral(property.initializer)) {
    continue;
  }
  const chinese = propertyName(property.name);
  if (chinese) exactEntries.push({ chinese, english: property.initializer.text });
}

const translatedEnglish = new Set();
for (const property of multilingual.properties) {
  if (!ts.isPropertyAssignment(property) || !ts.isArrayLiteralExpression(property.initializer)) {
    continue;
  }
  const english = propertyName(property.name);
  if (!english) continue;
  const values = property.initializer.elements;
  if (values.length !== 4 || !values.every(ts.isStringLiteral)) {
    throw new Error(`Translation for "${english}" must contain exactly four strings`);
  }
  translatedEnglish.add(english);
}

const missing = exactEntries
  .map(({ english }) => english)
  .filter((english) => english && !translatedEnglish.has(english));

const appSource = parse("src/App.tsx");
const chineseUi = new Set();
const collectAppText = (node) => {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    const value = node.text.trim();
    if (/[\u3400-\u9fff]/.test(value)) chineseUi.add(value);
  } else if (ts.isJsxText(node)) {
    const value = node.text.replace(/\s+/g, " ").trim();
    if (/[\u3400-\u9fff]/.test(value)) chineseUi.add(value);
  }
  ts.forEachChild(node, collectAppText);
};
collectAppText(appSource);
for (const file of listTsxFiles("src")) {
  if (file.endsWith("App.tsx")) continue;
  collectAppText(parse(file));
}
const sourceChinese = new Set(exactEntries.map(({ chinese }) => chinese));
const unmappedChinese = [...chineseUi].filter((message) => !sourceChinese.has(message));

const result = {
  exactTranslations: exactEntries.length,
  multilingualTranslations: translatedEnglish.size,
  missingCount: missing.length,
  missing,
  unmappedChineseCount: unmappedChinese.length,
  unmappedChinese
};

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(result, null, 2));
} else if (missing.length > 0 || unmappedChinese.length > 0) {
  if (missing.length > 0) {
    console.error(`Missing multilingual translations (${missing.length}):`);
    for (const message of missing) console.error(`- ${message}`);
  }
  if (unmappedChinese.length > 0) {
    console.error(`Unmapped Chinese UI strings (${unmappedChinese.length}):`);
    for (const message of unmappedChinese) console.error(`- ${message}`);
  }
  process.exitCode = 1;
} else {
  console.log(
    `Translation catalogs are complete: ${exactEntries.length} source strings, ${translatedEnglish.size} translated messages.`
  );
}
