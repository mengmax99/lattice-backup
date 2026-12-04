import fs from "node:fs";
import process from "node:process";

const output = process.argv[2];
const endpoint = process.env.LATTICE_UPDATE_ENDPOINT?.trim();
const pubkey = process.env.LATTICE_UPDATER_PUBLIC_KEY?.trim();
const signingKey =
  process.env.TAURI_SIGNING_PRIVATE_KEY?.trim() ||
  process.env.TAURI_SIGNING_PRIVATE_KEY_PATH?.trim();

if (!output) {
  console.error("Usage: node scripts/prepare-updater-config.mjs <output.json>");
  process.exit(2);
}
if (!endpoint || !pubkey || !signingKey) {
  console.error(
    "Updater builds require LATTICE_UPDATE_ENDPOINT, LATTICE_UPDATER_PUBLIC_KEY, and TAURI_SIGNING_PRIVATE_KEY or TAURI_SIGNING_PRIVATE_KEY_PATH."
  );
  process.exit(2);
}

let parsedEndpoint;
try {
  parsedEndpoint = new URL(endpoint);
} catch {
  console.error("LATTICE_UPDATE_ENDPOINT must be a valid HTTPS URL.");
  process.exit(2);
}
if (parsedEndpoint.protocol !== "https:") {
  console.error("LATTICE_UPDATE_ENDPOINT must use HTTPS.");
  process.exit(2);
}

const config = {
  plugins: {
    updater: {
      endpoints: [endpoint],
      pubkey,
      requireSignedVersion: true,
      windows: {
        installMode: "passive"
      }
    }
  },
  bundle: {
    createUpdaterArtifacts: true
  }
};

fs.writeFileSync(output, `${JSON.stringify(config, null, 2)}\n`, "utf8");
console.log(`Generated updater configuration: ${output}`);
