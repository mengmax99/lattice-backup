import fs from "node:fs";

const read = (file) => fs.readFileSync(file, "utf8");
const packageJson = JSON.parse(read("package.json"));
const packageLock = JSON.parse(read("package-lock.json"));
const tauriConfig = JSON.parse(read("src-tauri/tauri.conf.json"));
const cargoToml = read("src-tauri/Cargo.toml");
const cargoLock = read("src-tauri/Cargo.lock");

const listTsx = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const target = `${dir}/${entry.name}`;
    return entry.isDirectory()
      ? listTsx(target)
      : entry.name.endsWith(".tsx")
        ? [target]
        : [];
  });

let appVersion = null;
for (const file of listTsx("src")) {
  const match = read(file).match(/Lattice (\d+\.\d+\.\d+) · /);
  if (match) {
    appVersion = match[1];
    break;
  }
}

const cargoTomlVersion = cargoToml.match(/^version\s*=\s*"([^"]+)"/m)?.[1];
const cargoLockVersion = cargoLock.match(
  /\[\[package\]\]\r?\nname = "lattice-backup"\r?\nversion = "([^"]+)"/
)?.[1];

const versions = {
  "package.json": packageJson.version,
  "package-lock.json": packageLock.version,
  "package-lock root": packageLock.packages?.[""]?.version,
  "Cargo.toml": cargoTomlVersion,
  "Cargo.lock": cargoLockVersion,
  "tauri.conf.json": tauriConfig.version,
  "UI": appVersion
};

const expected = packageJson.version;
const mismatches = Object.entries(versions).filter(([, version]) => version !== expected);

if (!expected || mismatches.length > 0) {
  console.error(`Version mismatch; expected ${expected || "<missing>"}:`);
  for (const [file, version] of Object.entries(versions)) {
    console.error(`- ${file}: ${version || "<missing>"}`);
  }
  process.exit(1);
}

console.log(`Version consistency checked: ${expected}.`);
