import fs from "node:fs";
import path from "node:path";
import process from "node:process";

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith("--")) {
      continue;
    }
    const key = token.slice(2);
    const value = argv[index + 1];
    if (value && !value.startsWith("--")) {
      args[key] = value;
      index += 1;
    } else {
      args[key] = true;
    }
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const bundleDirectory = path.resolve(
  args["bundle-dir"] ?? "src-tauri/target/release/bundle"
);
const output = path.resolve(
  args.output ?? path.join(bundleDirectory, "latest.json")
);
const configPath = path.resolve(
  args.config ?? "src-tauri/tauri.conf.json"
);

const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
const version = String(args.version ?? config.version ?? "").trim();
if (!version) {
  console.error("Unable to determine the release version.");
  process.exit(2);
}

const endpoint = typeof args.endpoint === "string" ? args.endpoint.trim() : "";
let baseUrl = typeof args["base-url"] === "string" ? args["base-url"].trim() : "";
if (endpoint) {
  if (!endpoint.endsWith("/latest.json")) {
    console.error("--endpoint must point to the latest.json file.");
    process.exit(2);
  }
  baseUrl = endpoint.slice(0, -"/latest.json".length);
}
if (!baseUrl) {
  console.error("Provide --endpoint or --base-url.");
  process.exit(2);
}
if (!baseUrl.startsWith("https://")) {
  console.error("The updater endpoint must use HTTPS.");
  process.exit(2);
}

const nsisDirectory = path.join(bundleDirectory, "nsis");
if (!fs.existsSync(nsisDirectory)) {
  console.error(`NSIS bundle directory not found: ${nsisDirectory}`);
  process.exit(2);
}
const installers = fs
  .readdirSync(nsisDirectory)
  .filter(
    (name) =>
      name.endsWith("-setup.exe") && name.includes(`_${version}_`)
  );
if (installers.length !== 1) {
  console.error(
    `Expected exactly one NSIS installer for version ${version} in ${nsisDirectory}, found ${installers.length}.`
  );
  process.exit(2);
}
const installer = installers[0];
const signaturePath = path.join(nsisDirectory, `${installer}.sig`);
if (!fs.existsSync(signaturePath)) {
  console.error(
    `Signature not found: ${signaturePath}\nBuild with an updater signing key so that createUpdaterArtifacts produces .sig files.`
  );
  process.exit(2);
}
const signature = fs.readFileSync(signaturePath, "utf8").trim();
if (!signature) {
  console.error(`Signature file is empty: ${signaturePath}`);
  process.exit(2);
}

// GitHub replaces spaces with periods in release asset names; Gitee keeps them
// as uploaded, so callers can pass the exact asset name.
const assetName =
  typeof args["asset-name"] === "string" && args["asset-name"].trim()
    ? args["asset-name"].trim()
    : installer.replaceAll(" ", ".");
const url = `${baseUrl}/${encodeURIComponent(assetName)}`;

let notes = typeof args.notes === "string" ? args.notes : "";
if (args["notes-file"]) {
  notes = fs
    .readFileSync(path.resolve(args["notes-file"]), "utf8")
    .trim();
}

const platform = typeof args.platform === "string" ? args.platform : "windows-x86_64";
const manifest = {
  version,
  notes,
  pub_date: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
  platforms: {
    [platform]: {
      signature,
      url
    }
  }
};

fs.writeFileSync(output, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
console.log(`Wrote updater manifest: ${output}`);
console.log(`Version: ${version}`);
console.log(`Platform: ${platform}`);
console.log(`Installer: ${url}`);
