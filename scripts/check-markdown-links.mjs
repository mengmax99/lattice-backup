import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const root = process.cwd();
const files = execFileSync("git", ["ls-files", "*.md"], {
  cwd: root,
  encoding: "utf8"
})
  .split(/\r?\n/)
  .filter(Boolean)
  .filter((file) => !file.startsWith("vendor/"));

const linkPattern = /!?\[[^\]]*\]\(([^)]+)\)/g;
const htmlLinkPattern = /<(?:img|a)\b[^>]*(?:src|href)="([^"]+)"/gi;
const missing = [];
let checked = 0;

function checkTarget(file, target, line) {
  let value = target.trim();
  if (value.startsWith("<") && value.endsWith(">")) {
    value = value.slice(1, -1);
  }
  if (
    !value ||
    value.startsWith("#") ||
    /^[a-z][a-z0-9+.-]*:/i.test(value)
  ) {
    return;
  }

  value = value.split("#", 1)[0].split("?", 1)[0];
  if (!value) return;

  const resolved = path.resolve(root, path.dirname(file), decodeURIComponent(value));
  checked += 1;
  if (!fs.existsSync(resolved)) {
    missing.push(`${file}:${line}: ${target}`);
  }
}

for (const file of files) {
  const content = fs.readFileSync(path.join(root, file), "utf8");
  for (const pattern of [linkPattern, htmlLinkPattern]) {
    for (const match of content.matchAll(pattern)) {
      const line = content.slice(0, match.index).split(/\r?\n/).length;
      checkTarget(file, match[1], line);
    }
  }
}

if (missing.length > 0) {
  console.error("Missing Markdown links:");
  for (const item of missing) console.error(`- ${item}`);
  process.exit(1);
}

console.log(`Markdown links checked: ${checked} local targets across ${files.length} files.`);
