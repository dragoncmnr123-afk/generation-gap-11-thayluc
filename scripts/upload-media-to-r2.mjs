#!/usr/bin/env node
/**
 * Upload all local image & audio files to Cloudflare R2 via the Worker's
 * authenticated /api/teacher/media/<key> endpoint.
 *
 * Usage:
 *   TEACHER_PIN=thayluc11 BASE_URL=https://english11-thayluc.dragoncmnr123.workers.dev node scripts/upload-media-to-r2.mjs [dir]
 */
import fs from "node:fs";
import path from "node:path";

const BASE_URL = (process.env.BASE_URL || "https://english11-thayluc.dragoncmnr123.workers.dev").replace(/\/+$/, "");
const TEACHER_PIN = process.env.TEACHER_PIN || "thayluc11";
const ROOT_DIR = path.resolve(process.argv[2] || "public");

const MEDIA_EXT = /\.(png|jpe?g|webp|gif|svg|ico|mp3|wav|m4a|ogg|aac|mp4|webm)$/i;
const MIME = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  ico: "image/x-icon",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  aac: "audio/aac",
  mp4: "video/mp4",
  webm: "video/webm",
};

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (MEDIA_EXT.test(entry.name)) out.push(full);
  }
  return out;
}

const files = walk(ROOT_DIR);
if (!files.length) {
  console.log("No media files found in", ROOT_DIR);
  process.exit(0);
}

console.log(`Uploading ${files.length} media files to ${BASE_URL} (R2)...`);
for (const file of files) {
  const rel = path.relative(ROOT_DIR, file).split(path.sep).join("/");
  const ext = rel.split(".").pop().toLowerCase();
  const contentType = MIME[ext] || "application/octet-stream";
  const body = fs.readFileSync(file);

  const res = await fetch(`${BASE_URL}/api/teacher/media/${encodeURI(rel)}`, {
    method: "PUT",
    headers: {
      "X-Teacher-Pin": TEACHER_PIN,
      "Content-Type": contentType,
    },
    body,
  });

  const text = await res.text();
  if (!res.ok) {
    console.error(`FAILED ${rel}: HTTP ${res.status} ${text}`);
    process.exit(1);
  }
  console.log(`OK ${rel} (${body.length} bytes, ${contentType})`);
}
console.log("All media uploaded to Cloudflare R2!");
