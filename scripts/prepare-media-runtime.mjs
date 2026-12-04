import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ffmpegPath from "ffmpeg-static";
import ffprobeStatic from "ffprobe-static";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, "..");
const platform =
  process.platform === "win32"
    ? "windows"
    : process.platform === "darwin"
      ? "macos"
      : "linux";
const executableSuffix = platform === "windows" ? ".exe" : "";
const runtimeDirectory = path.join(
  projectRoot,
  "src-tauri",
  "resources",
  "bin",
  platform
);
const licenseDirectory = path.join(
  projectRoot,
  "src-tauri",
  "resources",
  "licenses"
);

if (!ffmpegPath || !ffprobeStatic?.path) {
  throw new Error("Could not resolve the bundled FFmpeg runtime.");
}

fs.mkdirSync(runtimeDirectory, { recursive: true });
fs.mkdirSync(licenseDirectory, { recursive: true });

const ffmpegDestination = path.join(
  runtimeDirectory,
  `ffmpeg${executableSuffix}`
);
const ffprobeDestination = path.join(
  runtimeDirectory,
  `ffprobe${executableSuffix}`
);

fs.copyFileSync(ffmpegPath, ffmpegDestination);
fs.copyFileSync(ffprobeStatic.path, ffprobeDestination);
if (platform !== "windows") {
  fs.chmodSync(ffmpegDestination, 0o755);
  fs.chmodSync(ffprobeDestination, 0o755);
}

const ffmpegPackage = path.dirname(
  fileURLToPath(import.meta.resolve("ffmpeg-static"))
);
const ffprobePackage = path.dirname(
  fileURLToPath(import.meta.resolve("ffprobe-static"))
);
for (const [source, destination] of [
  [path.join(ffmpegPackage, "LICENSE"), "FFmpeg-LICENSE.txt"],
  [path.join(ffprobePackage, "LICENSE"), "FFprobe-Package-LICENSE.txt"]
]) {
  if (fs.existsSync(source)) {
    fs.copyFileSync(source, path.join(licenseDirectory, destination));
  }
}

console.log(`Bundled media runtime ready: ${runtimeDirectory}`);
