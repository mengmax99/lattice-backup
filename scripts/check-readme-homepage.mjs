#!/usr/bin/env node
// The GitHub homepage README must stay English. The Gitee mirror intentionally
// replaces README.md with the Chinese copy, so checkouts whose origin is Gitee
// skip this guard. See docs/RELEASING.md section 7.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const ENGLISH_MARKER =
  "Local-first, verifiable, and auditable multi-destination file backup.";
const CHINESE_MARKER = "本地优先、可验证、可审计的多目标文件备份工具。";

let origin = "";
try {
  origin = execFileSync("git", ["remote", "get-url", "origin"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"]
  }).trim();
} catch {
  // Not a git checkout (for example a source archive); keep checking content.
}

if (/gitee\.com/i.test(origin) && !process.env.GITHUB_ACTIONS) {
  console.log("README homepage check skipped: Gitee mirror checkout.");
  process.exit(0);
}

const readme = readFileSync("README.md", "utf8");
const chinese = readFileSync("README.zh-CN.md", "utf8");
const failures = [];

if (!readme.includes(ENGLISH_MARKER)) {
  failures.push("README.md is missing the English homepage introduction.");
}
if (readme.includes(CHINESE_MARKER)) {
  failures.push(
    "README.md contains the Chinese homepage introduction; the GitHub homepage must be English."
  );
}
if (!chinese.includes(CHINESE_MARKER)) {
  failures.push("README.zh-CN.md is missing the Chinese homepage introduction.");
}
if (readme.trim() === chinese.trim()) {
  failures.push("README.md and README.zh-CN.md must not be identical.");
}

if (failures.length > 0) {
  for (const failure of failures) {
    console.error(failure);
  }
  console.error(
    "The Chinese copy belongs on Gitee; create GitHub PR branches from origin/main, never from gitee-sync."
  );
  process.exit(1);
}

console.log("README homepage check passed.");
