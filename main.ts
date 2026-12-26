import { copyFile, mkdir, readFile, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const source = join(here, "entry.png");
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const destination = join(outDir, "entry.png");

const MAX_BYTES = 1_048_576;
const MAX_DIM = 1024;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * Validate the entry image before anything is written.
 * Throws on the first failed check; returns the image facts on success.
 */
async function validateEntry(path: string): Promise<{ width: number; height: number; size: number }> {
  // Must be a regular file (not a directory, device, etc.).
  const info = await stat(path);
  if (!info.isFile()) throw new Error(`${path} is not a regular file`);

  // Size limit, checked on the stat and again on the bytes actually read.
  const bytes = await readFile(path);
  for (const size of [info.size, bytes.length]) {
    if (size < 1 || size > MAX_BYTES) {
      throw new Error(`entry.png size ${size} outside 1..${MAX_BYTES} bytes`);
    }
  }

  // Signature (8) + IHDR length/type (8) + width/height (8) + rest of IHDR and CRC (9).
  if (bytes.length < 33) throw new Error("entry.png too short to be a PNG");

  // 8-byte PNG signature.
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) throw new Error("entry.png has no PNG signature");
  }

  // The first chunk must be IHDR with its fixed 13-byte payload.
  if (bytes.readUInt32BE(8) !== 13 || bytes.toString("latin1", 12, 16) !== "IHDR") {
    throw new Error("first PNG chunk is not a 13-byte IHDR");
  }

  // Dimensions: each within 1..MAX_DIM, and square (one square illustration).
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (width < 1 || width > MAX_DIM || height < 1 || height > MAX_DIM) {
    throw new Error(`dimensions ${width}x${height} outside 1..${MAX_DIM}`);
  }
  if (width !== height) throw new Error(`entry.png is not square (${width}x${height})`);

  return { width, height, size: bytes.length };
}

const { width, height, size } = await validateEntry(source);

// Validation passed: create the destination and copy the file byte-for-byte.
await mkdir(outDir, { recursive: true });
await copyFile(source, destination);
console.log(`copied entry.png (${width}x${height}, ${size} bytes) to ${destination}`);
