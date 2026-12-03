#!/usr/bin/env node
/**
 * Pure-TypeScript Unity 2021.3.14f1 SerializedFile v22 Asset Extractor
 *
 * Strictly READ-ONLY against the retail Steam install of Minishoot' Adventures.
 * Uses ONLY Node.js built-in modules so it runs directly via:
 *   node --experimental-strip-types tools/extract-assets.ts
 *   tsx tools/extract-assets.ts
 *
 * Audio policy: NEVER invokes ffmpeg (fails on FSB5 Vorbis mode=15).
 * Indexes all FSB5 AudioClips into .minishoot-assets/manifest.json with
 * audioFallback: "procedural"; only invokes vgmstream-cli if explicitly
 * detected on PATH.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import * as childProcess from 'node:child_process';

const DEFAULT_RETAIL_DIR =
  "C:\\Program Files (x86)\\Steam\\steamapps\\common\\Minishoot' Adventures\\Windows\\Minishoot_Data";

const CLASS_TEXTURE2D = 28;
const CLASS_AUDIOCLIP = 83;
const CLASS_SPRITE = 213;

const TEXTURE_FORMAT_NAMES: Record<number, string> = {
  1: 'Alpha8',
  3: 'RGB24',
  4: 'RGBA32',
  10: 'DXT1',
  12: 'DXT5',
  25: 'BC7',
  26: 'BC4',
};

const SUPPORTED_TEXTURE_FORMATS = new Set<number>([1, 3, 4, 10, 12, 26]);

interface SerializedType {
  classID: number;
  isStrippedType: number;
  scriptTypeIndex: number;
}

interface SerializedObject {
  pathID: bigint;
  byteStart: number;
  byteSize: number;
  typeIndex: number;
  classID: number;
}

interface SerializedFile {
  filePath: string;
  fileName: string;
  version: number;
  littleEndian: boolean;
  metadataSize: number;
  fileSize: number;
  dataOffset: number;
  unityVersion: string;
  targetPlatform: number;
  enableTypeTree: boolean;
  types: SerializedType[];
  objects: SerializedObject[];
}

interface TextureEntry {
  name: string;
  pathId: string;
  sourceFile: string;
  width: number;
  height: number;
  format: number;
  formatName: string;
  mipCount: number;
  decoded: boolean;
  file: string | null;
  skipReason?: string;
}

interface SpriteEntry {
  name: string;
  pathId: string;
  sourceFile: string;
  rect: { x: number; y: number; width: number; height: number };
  pivot: { x: number; y: number };
  pixelsToUnits: number;
  textureFileId: number;
  texturePathId: string;
}

interface AudioEntry {
  name: string;
  pathId: string;
  sourceFile: string;
  channels: number;
  frequency: number;
  bitsPerSample: number;
  duration: number;
  loadType: number;
  compressionFormat: number;
  streamSource: string;
  streamOffset: number;
  streamSize: number;
  audioFallback: 'procedural' | 'vgmstream';
  file: string | null;
}

interface AssetManifest {
  provenance: 'extracted';
  extractedAt: string;
  gameVersion: string;
  retailDataDir: string;
  vgmstreamAvailable: boolean;
  textureCount: number;
  decodedTextureCount: number;
  skippedTextureCount: number;
  spriteCount: number;
  audioCount: number;
  audioFallbackCount: number;
  textures: TextureEntry[];
  sprites: SpriteEntry[];
  audio: AudioEntry[];
}

class BinaryReader {
  buf: Buffer;
  pos: number;
  le: boolean;

  constructor(buf: Buffer, pos = 0, le = true) {
    this.buf = buf;
    this.pos = pos;
    this.le = le;
  }

  align4(): void {
    this.pos = (this.pos + 3) & ~3;
  }

  skip(n: number): void {
    this.pos += n;
  }

  u8(): number {
    return this.buf[this.pos++];
  }

  i16(): number {
    const v = this.le ? this.buf.readInt16LE(this.pos) : this.buf.readInt16BE(this.pos);
    this.pos += 2;
    return v;
  }

  i32(): number {
    const v = this.le ? this.buf.readInt32LE(this.pos) : this.buf.readInt32BE(this.pos);
    this.pos += 4;
    return v;
  }

  u32(): number {
    const v = this.le ? this.buf.readUInt32LE(this.pos) : this.buf.readUInt32BE(this.pos);
    this.pos += 4;
    return v;
  }

  i64(): bigint {
    const v = this.le ? this.buf.readBigInt64LE(this.pos) : this.buf.readBigInt64BE(this.pos);
    this.pos += 8;
    return v;
  }

  u64(): bigint {
    const v = this.le ? this.buf.readBigUInt64LE(this.pos) : this.buf.readBigUInt64BE(this.pos);
    this.pos += 8;
    return v;
  }

  f32(): number {
    const v = this.le ? this.buf.readFloatLE(this.pos) : this.buf.readFloatBE(this.pos);
    this.pos += 4;
    return v;
  }

  cstring(): string {
    const end = this.buf.indexOf(0, this.pos);
    if (end === -1) {
      const s = this.buf.subarray(this.pos).toString('utf8');
      this.pos = this.buf.length;
      return s;
    }
    const s = this.buf.subarray(this.pos, end).toString('utf8');
    this.pos = end + 1;
    return s;
  }

  alignedString(): string {
    const len = this.i32();
    if (len < 0 || len > this.buf.length - this.pos) {
      throw new Error(`Invalid alignedString length ${len} at offset ${this.pos}`);
    }
    const s = this.buf.subarray(this.pos, this.pos + len).toString('utf8');
    this.pos += len;
    this.align4();
    return s;
  }

  bytes(len: number): Buffer {
    if (len < 0 || len > this.buf.length - this.pos) {
      throw new Error(`Invalid byte slice length ${len} at offset ${this.pos}`);
    }
    const out = this.buf.subarray(this.pos, this.pos + len);
    this.pos += len;
    return out;
  }
}

/**
 * Resolve Minishoot_Data directory from CLI arg, env var, or default Steam path.
 * If pointed at Steam root or Windows\, resolves Windows\Minishoot_Data first
 * with fallback to Minishoot_Data.
 */
function resolveRetailDataDir(cliDir?: string): string | null {
  const candidates: string[] = [];
  const raw = cliDir || process.env.MINISHOOT_DATA_DIR || DEFAULT_RETAIL_DIR;
  if (raw) {
    candidates.push(path.join(raw, 'Windows', 'Minishoot_Data'));
    candidates.push(path.join(raw, 'Minishoot_Data'));
    candidates.push(raw);
  }
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.existsSync(path.join(c, 'globalgamemanagers'))) {
      return c;
    }
  }
  return null;
}

/**
 * Parse a Unity 2021.3.14f1 SerializedFile v22 header (read-only).
 */
function parseSerializedFileHeader(filePath: string): SerializedFile {
  const fd = fs.openSync(filePath, 'r');
  try {
    const hdr = Buffer.alloc(48);
    const bytesRead = fs.readSync(fd, hdr, 0, 48, 0);
    if (bytesRead < 48) {
      throw new Error(`Truncated SerializedFile header in ${filePath}`);
    }
    const version = hdr.readUInt32BE(8);
    if (version !== 22) {
      throw new Error(`Unsupported SerializedFile version ${version} in ${filePath} (expected 22)`);
    }
    const endianFlag = hdr[16];
    const littleEndian = endianFlag === 0;
    const metadataSize = hdr.readUInt32BE(20);
    const fileSize = Number(hdr.readBigInt64BE(24));
    const dataOffset = Number(hdr.readBigInt64BE(32));

    const metaBuf = Buffer.alloc(metadataSize);
    fs.readSync(fd, metaBuf, 0, metadataSize, 48);
    const r = new BinaryReader(metaBuf, 0, littleEndian);

    const unityVersion = r.cstring();
    const targetPlatform = r.i32();
    const enableTypeTree = r.u8() !== 0;

    const typeCount = r.i32();
    const types: SerializedType[] = [];
    for (let i = 0; i < typeCount; i++) {
      const classID = r.i32();
      const isStrippedType = r.u8();
      const scriptTypeIndex = r.i16();
      if (classID === 114 || scriptTypeIndex >= 0) {
        r.skip(16); // scriptID hash
      }
      r.skip(16); // oldTypeHash
      if (enableTypeTree) {
        throw new Error(`enableTypeTree=true is not expected in retail build (${filePath})`);
      }
      types.push({ classID, isStrippedType, scriptTypeIndex });
    }

    const objectCount = r.i32();
    const objects: SerializedObject[] = [];
    for (let i = 0; i < objectCount; i++) {
      r.align4();
      const pathID = r.i64();
      const byteStart = dataOffset + Number(r.i64());
      const byteSize = r.u32();
      const typeIndex = r.i32();
      const classID = types[typeIndex]?.classID ?? -1;
      objects.push({ pathID, byteStart, byteSize, typeIndex, classID });
    }

    return {
      filePath,
      fileName: path.basename(filePath),
      version,
      littleEndian,
      metadataSize,
      fileSize,
      dataOffset,
      unityVersion,
      targetPlatform,
      enableTypeTree,
      types,
      objects,
    };
  } finally {
    fs.closeSync(fd);
  }
}

// ============================================================================
// Pure-TS Texture Decoders (Alpha8, RGB24, RGBA32, DXT1, DXT5, BC4)
// ============================================================================

function decodeRgb565(c: number): [number, number, number] {
  const r5 = (c >> 11) & 0x1f;
  const g6 = (c >> 5) & 0x3f;
  const b5 = c & 0x1f;
  return [
    (r5 << 3) | (r5 >> 2),
    (g6 << 2) | (g6 >> 4),
    (b5 << 3) | (b5 >> 2),
  ];
}

function decodeDxt1(src: Buffer, width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height * 4);
  const blocksX = Math.max(1, (width + 3) >> 2);
  const blocksY = Math.max(1, (height + 3) >> 2);
  const palette = new Uint8Array(16);
  let offset = 0;

  for (let by = 0; by < blocksY; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      if (offset + 8 > src.length) break;
      const c0 = src.readUInt16LE(offset);
      const c1 = src.readUInt16LE(offset + 2);
      const bits = src.readUInt32LE(offset + 4);
      offset += 8;

      const [r0, g0, b0] = decodeRgb565(c0);
      const [r1, g1, b1] = decodeRgb565(c1);

      palette[0] = r0; palette[1] = g0; palette[2] = b0; palette[3] = 255;
      palette[4] = r1; palette[5] = g1; palette[6] = b1; palette[7] = 255;

      if (c0 > c1) {
        palette[8] = ((2 * r0 + r1) / 3) | 0;
        palette[9] = ((2 * g0 + g1) / 3) | 0;
        palette[10] = ((2 * b0 + b1) / 3) | 0;
        palette[11] = 255;
        palette[12] = ((r0 + 2 * r1) / 3) | 0;
        palette[13] = ((g0 + 2 * g1) / 3) | 0;
        palette[14] = ((b0 + 2 * b1) / 3) | 0;
        palette[15] = 255;
      } else {
        palette[8] = (r0 + r1) >> 1;
        palette[9] = (g0 + g1) >> 1;
        palette[10] = (b0 + b1) >> 1;
        palette[11] = 255;
        palette[12] = 0; palette[13] = 0; palette[14] = 0; palette[15] = 0;
      }

      for (let py = 0; py < 4; py++) {
        const y = (by << 2) + py;
        if (y >= height) continue;
        for (let px = 0; px < 4; px++) {
          const x = (bx << 2) + px;
          if (x >= width) continue;
          const idx = ((bits >>> ((py * 4 + px) * 2)) & 0x3) << 2;
          const dst = (y * width + x) << 2;
          out[dst] = palette[idx];
          out[dst + 1] = palette[idx + 1];
          out[dst + 2] = palette[idx + 2];
          out[dst + 3] = palette[idx + 3];
        }
      }
    }
  }
  return out;
}

function decodeBc4BlockAlphas(src: Buffer, offset: number, alphas: Uint8Array): void {
  const a0 = src[offset];
  const a1 = src[offset + 1];
  alphas[0] = a0;
  alphas[1] = a1;
  if (a0 > a1) {
    alphas[2] = ((6 * a0 + 1 * a1) / 7) | 0;
    alphas[3] = ((5 * a0 + 2 * a1) / 7) | 0;
    alphas[4] = ((4 * a0 + 3 * a1) / 7) | 0;
    alphas[5] = ((3 * a0 + 4 * a1) / 7) | 0;
    alphas[6] = ((2 * a0 + 5 * a1) / 7) | 0;
    alphas[7] = ((1 * a0 + 6 * a1) / 7) | 0;
  } else {
    alphas[2] = ((4 * a0 + 1 * a1) / 5) | 0;
    alphas[3] = ((3 * a0 + 2 * a1) / 5) | 0;
    alphas[4] = ((2 * a0 + 3 * a1) / 5) | 0;
    alphas[5] = ((1 * a0 + 4 * a1) / 5) | 0;
    alphas[6] = 0;
    alphas[7] = 255;
  }
}

function decodeDxt5(src: Buffer, width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height * 4);
  const blocksX = Math.max(1, (width + 3) >> 2);
  const blocksY = Math.max(1, (height + 3) >> 2);
  const alphas = new Uint8Array(8);
  const palette = new Uint8Array(12);
  let offset = 0;

  for (let by = 0; by < blocksY; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      if (offset + 16 > src.length) break;
      decodeBc4BlockAlphas(src, offset, alphas);
      // 48-bit alpha lookup table across bytes offset+2 .. offset+7
      const lo = src[offset + 2] | (src[offset + 3] << 8) | (src[offset + 4] << 16);
      const hi = src[offset + 5] | (src[offset + 6] << 8) | (src[offset + 7] << 16);

      const c0 = src.readUInt16LE(offset + 8);
      const c1 = src.readUInt16LE(offset + 10);
      const bits = src.readUInt32LE(offset + 12);
      offset += 16;

      const [r0, g0, b0] = decodeRgb565(c0);
      const [r1, g1, b1] = decodeRgb565(c1);
      palette[0] = r0; palette[1] = g0; palette[2] = b0;
      palette[3] = r1; palette[4] = g1; palette[5] = b1;
      palette[6] = ((2 * r0 + r1) / 3) | 0;
      palette[7] = ((2 * g0 + g1) / 3) | 0;
      palette[8] = ((2 * b0 + b1) / 3) | 0;
      palette[9] = ((r0 + 2 * r1) / 3) | 0;
      palette[10] = ((g0 + 2 * g1) / 3) | 0;
      palette[11] = ((b0 + 2 * b1) / 3) | 0;

      for (let py = 0; py < 4; py++) {
        const y = (by << 2) + py;
        if (y >= height) continue;
        for (let px = 0; px < 4; px++) {
          const x = (bx << 2) + px;
          if (x >= width) continue;
          const pIdx = py * 4 + px;
          const aCode = pIdx < 8 ? (lo >>> (pIdx * 3)) & 0x7 : (hi >>> ((pIdx - 8) * 3)) & 0x7;
          const cIdx = ((bits >>> (pIdx * 2)) & 0x3) * 3;
          const dst = (y * width + x) << 2;
          out[dst] = palette[cIdx];
          out[dst + 1] = palette[cIdx + 1];
          out[dst + 2] = palette[cIdx + 2];
          out[dst + 3] = alphas[aCode];
        }
      }
    }
  }
  return out;
}

function decodeBc4(src: Buffer, width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height * 4);
  const blocksX = Math.max(1, (width + 3) >> 2);
  const blocksY = Math.max(1, (height + 3) >> 2);
  const vals = new Uint8Array(8);
  let offset = 0;

  for (let by = 0; by < blocksY; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      if (offset + 8 > src.length) break;
      decodeBc4BlockAlphas(src, offset, vals);
      const lo = src[offset + 2] | (src[offset + 3] << 8) | (src[offset + 4] << 16);
      const hi = src[offset + 5] | (src[offset + 6] << 8) | (src[offset + 7] << 16);
      offset += 8;

      for (let py = 0; py < 4; py++) {
        const y = (by << 2) + py;
        if (y >= height) continue;
        for (let px = 0; px < 4; px++) {
          const x = (bx << 2) + px;
          if (x >= width) continue;
          const pIdx = py * 4 + px;
          const code = pIdx < 8 ? (lo >>> (pIdx * 3)) & 0x7 : (hi >>> ((pIdx - 8) * 3)) & 0x7;
          const v = vals[code];
          const dst = (y * width + x) << 2;
          out[dst] = v;
          out[dst + 1] = v;
          out[dst + 2] = v;
          out[dst + 3] = 255;
        }
      }
    }
  }
  return out;
}

function decodeTextureToRgba(
  src: Buffer,
  width: number,
  height: number,
  format: number,
): Uint8Array | null {
  const pixelCount = width * height;
  if (pixelCount <= 0) return null;

  switch (format) {
    case 1: {
      // Alpha8
      if (src.length < pixelCount) return null;
      const out = new Uint8Array(pixelCount * 4);
      for (let i = 0; i < pixelCount; i++) {
        const d = i << 2;
        out[d] = 255;
        out[d + 1] = 255;
        out[d + 2] = 255;
        out[d + 3] = src[i];
      }
      return out;
    }
    case 3: {
      // RGB24
      if (src.length < pixelCount * 3) return null;
      const out = new Uint8Array(pixelCount * 4);
      for (let i = 0; i < pixelCount; i++) {
        const s = i * 3;
        const d = i << 2;
        out[d] = src[s];
        out[d + 1] = src[s + 1];
        out[d + 2] = src[s + 2];
        out[d + 3] = 255;
      }
      return out;
    }
    case 4: {
      // RGBA32
      if (src.length < pixelCount * 4) return null;
      return new Uint8Array(src.buffer, src.byteOffset, pixelCount * 4);
    }
    case 10:
      return decodeDxt1(src, width, height);
    case 12:
      return decodeDxt5(src, width, height);
    case 26:
      return decodeBc4(src, width, height);
    default:
      return null;
  }
}

// ============================================================================
// Pure-TS PNG Encoder (node:zlib deflateSync + CRC-32 + vertical flip)
// ============================================================================

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? (0xedb88320 ^ (c >>> 1)) >>> 0 : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer, start = 0, end = buf.length): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const chunk = Buffer.allocUnsafe(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write(type, 4, 4, 'ascii');
  data.copy(chunk, 8);
  const crc = crc32(chunk, 4, 8 + data.length);
  chunk.writeUInt32BE(crc, 8 + data.length);
  return chunk;
}

/**
 * Vertically flip Unity Texture2D RGBA pixels (bottom-up -> top-down) and
 * encode as a valid 8-bit RGBA PNG using fast zlib deflate.
 */
function encodeFlippedRgbaToPng(rgba: Uint8Array, width: number, height: number): Buffer {
  const rowBytes = width * 4;
  const raw = Buffer.allocUnsafe((rowBytes + 1) * height);
  const srcBuf = Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength);

  for (let y = 0; y < height; y++) {
    const srcRow = (height - 1 - y) * rowBytes;
    const dstRow = y * (rowBytes + 1);
    raw[dstRow] = 0; // PNG filter type 0 (None)
    srcBuf.copy(raw, dstRow + 1, srcRow, srcRow + rowBytes);
  }

  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression method
  ihdr[11] = 0; // filter method
  ihdr[12] = 0; // interlace method

  const compressed = zlib.deflateSync(raw, { level: 1 });
  return Buffer.concat([
    PNG_SIGNATURE,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ============================================================================
// Object Parsers (Texture2D, Sprite, AudioClip)
// ============================================================================

interface ParsedTexture2D {
  name: string;
  width: number;
  height: number;
  completeImageSize: number;
  textureFormat: number;
  mipCount: number;
  embeddedImageData: Buffer;
  streamOffset: number;
  streamSize: number;
  streamPath: string;
}

function parseTexture2D(buf: Buffer, le: boolean): ParsedTexture2D {
  const r = new BinaryReader(buf, 0, le);
  const name = r.alignedString();
  r.i32(); // m_ForcedFallbackFormat
  r.u8(); // m_DownscaleFallback
  r.u8(); // m_IsAlphaChannelOptional
  r.align4();
  const width = r.i32();
  const height = r.i32();
  const completeImageSize = r.u32();
  r.i32(); // m_MipsStripped
  const textureFormat = r.i32();
  const mipCount = r.i32();
  r.u8(); // m_IsReadable
  r.u8(); // m_IsPreProcessed
  r.u8(); // m_IgnoreMasterTextureLimit
  r.u8(); // m_StreamingMipmaps
  r.i32(); // m_StreamingMipmapsPriority
  r.i32(); // m_ImageCount
  r.i32(); // m_TextureDimension
  r.skip(24); // m_TextureSettings (GLTextureSettings)
  r.i32(); // m_LightmapFormat
  r.i32(); // m_ColorSpace
  const blobLen = r.i32();
  r.skip(blobLen);
  r.align4();
  const imgLen = r.i32();
  const embeddedImageData = imgLen > 0 ? r.bytes(imgLen) : Buffer.alloc(0);
  r.align4();
  const streamOffset = Number(r.u64());
  const streamSize = r.u32();
  const streamPath = r.alignedString();

  return {
    name,
    width,
    height,
    completeImageSize,
    textureFormat,
    mipCount,
    embeddedImageData,
    streamOffset,
    streamSize,
    streamPath,
  };
}

function parseSprite(buf: Buffer, le: boolean, pathId: string, sourceFile: string): SpriteEntry {
  const r = new BinaryReader(buf, 0, le);
  const name = r.alignedString();
  const rx = r.f32();
  const ry = r.f32();
  const rw = r.f32();
  const rh = r.f32();
  r.f32(); // m_Offset.x
  r.f32(); // m_Offset.y
  r.skip(16); // m_Border (Vector4)
  const pixelsToUnits = r.f32();
  const px = r.f32();
  const py = r.f32();
  r.u32(); // m_Extrude
  r.u8(); // m_IsPolygon
  r.align4();
  r.skip(24); // m_RenderDataKey (GUID 16 + int64 8)
  const atlasTagCount = r.i32();
  for (let i = 0; i < atlasTagCount; i++) {
    r.alignedString();
  }
  r.i32(); // m_SpriteAtlas.fileID
  r.i64(); // m_SpriteAtlas.pathID
  // m_RD (SpriteRenderData)
  const textureFileId = r.i32();
  const texturePathId = r.i64().toString();

  return {
    name,
    pathId,
    sourceFile,
    rect: {
      x: Number(rx.toFixed(3)),
      y: Number(ry.toFixed(3)),
      width: Number(rw.toFixed(3)),
      height: Number(rh.toFixed(3)),
    },
    pivot: {
      x: Number(px.toFixed(4)),
      y: Number(py.toFixed(4)),
    },
    pixelsToUnits: Number(pixelsToUnits.toFixed(3)),
    textureFileId,
    texturePathId,
  };
}

function parseAudioClip(buf: Buffer, le: boolean, pathId: string, sourceFile: string): AudioEntry {
  const r = new BinaryReader(buf, 0, le);
  const name = r.alignedString();
  const loadType = r.i32();
  const channels = r.i32();
  const frequency = r.i32();
  const bitsPerSample = r.i32();
  const duration = r.f32();
  r.u8(); // m_IsTrackerFormat
  r.align4();
  r.i32(); // m_SubsoundIndex
  r.u8(); // m_PreloadAudioData
  r.u8(); // m_LoadInBackground
  r.u8(); // m_Legacy3D
  r.align4();
  const streamSource = r.alignedString();
  const streamOffset = Number(r.u64());
  const streamSize = Number(r.u64());
  const compressionFormat = r.i32();

  return {
    name,
    pathId,
    sourceFile,
    channels,
    frequency,
    bitsPerSample,
    duration: Number(duration.toFixed(4)),
    loadType,
    compressionFormat,
    streamSource,
    streamOffset,
    streamSize,
    audioFallback: 'procedural',
    file: null,
  };
}

function detectVgmstreamCli(): string | null {
  try {
    const cmd = process.platform === 'win32' ? 'where' : 'which';
    const res = childProcess.spawnSync(cmd, ['vgmstream-cli'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 3000,
    });
    if (res.status === 0 && res.stdout) {
      const firstLine = res.stdout.trim().split(/\r?\n/)[0]?.trim();
      if (firstLine && fs.existsSync(firstLine)) {
        return firstLine;
      }
    }
  } catch {
    // vgmstream-cli not present on PATH
  }
  return null;
}

function sanitizeFileSegment(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 80) : 'unnamed';
}

function discoverAssetFiles(dataDir: string): string[] {
  const entries = fs.readdirSync(dataDir);
  const ordered: string[] = [];
  if (entries.includes('globalgamemanagers.assets')) ordered.push('globalgamemanagers.assets');
  if (entries.includes('resources.assets')) ordered.push('resources.assets');
  const shared = entries
    .filter((f) => /^sharedassets\d+\.assets$/i.test(f))
    .sort((a, b) => {
      const na = Number(a.match(/\d+/)?.[0] ?? 0);
      const nb = Number(b.match(/\d+/)?.[0] ?? 0);
      return na - nb;
    });
  ordered.push(...shared);
  return ordered;
}

function parseCliArgs(argv: string[]): {
  dataDir?: string;
  outDir: string;
  limitTextures: number | null;
  requireRetail: boolean;
  decodeAudio: boolean;
} {
  let dataDir: string | undefined;
  let outDir = path.resolve(process.cwd(), '.minishoot-assets');
  let limitTextures: number | null = null;
  let requireRetail = false;
  let decodeAudio = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--data-dir' && argv[i + 1]) {
      dataDir = argv[++i];
    } else if (arg === '--out-dir' && argv[i + 1]) {
      outDir = path.resolve(argv[++i]);
    } else if (arg === '--limit-textures' && argv[i + 1]) {
      const parsed = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(parsed) && parsed >= 0) limitTextures = parsed;
    } else if (arg === '--require-retail') {
      requireRetail = true;
    } else if (arg === '--decode-audio') {
      decodeAudio = true;
    }
  }
  return { dataDir, outDir, limitTextures, requireRetail, decodeAudio };
}

function main(): void {
  const startMs = Date.now();
  const opts = parseCliArgs(process.argv.slice(2));
  const retailDir = resolveRetailDataDir(opts.dataDir);

  if (!retailDir) {
    const msg =
      '[extract-assets] Retail Minishoot_Data directory not found. ' +
      'Set MINISHOOT_DATA_DIR or install Minishoot\' Adventures via Steam.';
    if (opts.requireRetail) {
      console.error(`${msg} (--require-retail set; exiting 1)`);
      process.exit(1);
    }
    console.log(`${msg} Skipping extraction gracefully (exit 0).`);
    process.exit(0);
  }

  const texturesDir = path.join(opts.outDir, 'textures');
  fs.mkdirSync(texturesDir, { recursive: true });

  const vgmstreamPath = detectVgmstreamCli();
  const assetFiles = discoverAssetFiles(retailDir);

  const textures: TextureEntry[] = [];
  const sprites: SpriteEntry[] = [];
  const audio: AudioEntry[] = [];

  const resSFdCache = new Map<string, number>();
  const usedTextureFiles = new Set<string>();
  const decodedStreamCache = new Map<string, string>();
  let gameVersion = '';
  let decodedTextureCount = 0;
  let skippedTextureCount = 0;
  let audioFallbackCount = 0;

  const getResSFd = (streamPath: string): number | null => {
    const baseName = path.basename(streamPath);
    const full = path.join(retailDir, baseName);
    if (resSFdCache.has(full)) return resSFdCache.get(full)!;
    if (!fs.existsSync(full)) return null;
    const fd = fs.openSync(full, 'r');
    resSFdCache.set(full, fd);
    return fd;
  };

  try {
    for (const fileName of assetFiles) {
      const fullPath = path.join(retailDir, fileName);
      const sf = parseSerializedFileHeader(fullPath);
      if (!gameVersion) gameVersion = sf.unityVersion;

      const fd = fs.openSync(fullPath, 'r');
      try {
        for (const obj of sf.objects) {
          if (obj.classID === CLASS_TEXTURE2D) {
            const objBuf = Buffer.allocUnsafe(obj.byteSize);
            fs.readSync(fd, objBuf, 0, obj.byteSize, obj.byteStart);
            const tex = parseTexture2D(objBuf, sf.littleEndian);
            const pathIdStr = obj.pathID.toString();
            const formatName = TEXTURE_FORMAT_NAMES[tex.textureFormat] ?? `Unknown(${tex.textureFormat})`;

            if (tex.width <= 0 || tex.height <= 0) {
              skippedTextureCount++;
              textures.push({
                name: tex.name,
                pathId: pathIdStr,
                sourceFile: fileName,
                width: tex.width,
                height: tex.height,
                format: tex.textureFormat,
                formatName,
                mipCount: tex.mipCount,
                decoded: false,
                file: null,
                skipReason: 'empty-dimensions',
              });
              continue;
            }

            if (!SUPPORTED_TEXTURE_FORMATS.has(tex.textureFormat)) {
              skippedTextureCount++;
              textures.push({
                name: tex.name,
                pathId: pathIdStr,
                sourceFile: fileName,
                width: tex.width,
                height: tex.height,
                format: tex.textureFormat,
                formatName,
                mipCount: tex.mipCount,
                decoded: false,
                file: null,
                skipReason: `unsupported-format-${formatName}`,
              });
              continue;
            }

            if (opts.limitTextures !== null && decodedTextureCount >= opts.limitTextures) {
              skippedTextureCount++;
              textures.push({
                name: tex.name,
                pathId: pathIdStr,
                sourceFile: fileName,
                width: tex.width,
                height: tex.height,
                format: tex.textureFormat,
                formatName,
                mipCount: tex.mipCount,
                decoded: false,
                file: null,
                skipReason: 'limit-textures-reached',
              });
              continue;
            }

            // Deduplicate identical external .resS slices so shared atlases aren't re-encoded twice
            const streamKey =
              tex.streamPath && tex.streamSize > 0
                ? `${path.basename(tex.streamPath)}:${tex.streamOffset}:${tex.streamSize}:${tex.width}x${tex.height}:${tex.textureFormat}`
                : null;
            if (streamKey && decodedStreamCache.has(streamKey)) {
              const existingRel = decodedStreamCache.get(streamKey)!;
              decodedTextureCount++;
              textures.push({
                name: tex.name,
                pathId: pathIdStr,
                sourceFile: fileName,
                width: tex.width,
                height: tex.height,
                format: tex.textureFormat,
                formatName,
                mipCount: tex.mipCount,
                decoded: true,
                file: existingRel,
              });
              continue;
            }

            let rawBytes: Buffer | null = null;
            if (tex.embeddedImageData.length > 0) {
              rawBytes = tex.embeddedImageData;
            } else if (tex.streamPath && tex.streamSize > 0) {
              const resFd = getResSFd(tex.streamPath);
              if (resFd !== null) {
                const slice = Buffer.allocUnsafe(tex.streamSize);
                const got = fs.readSync(resFd, slice, 0, tex.streamSize, tex.streamOffset);
                if (got === tex.streamSize) rawBytes = slice;
              }
            }

            if (!rawBytes || rawBytes.length === 0) {
              skippedTextureCount++;
              textures.push({
                name: tex.name,
                pathId: pathIdStr,
                sourceFile: fileName,
                width: tex.width,
                height: tex.height,
                format: tex.textureFormat,
                formatName,
                mipCount: tex.mipCount,
                decoded: false,
                file: null,
                skipReason: 'missing-image-data',
              });
              continue;
            }

            const rgba = decodeTextureToRgba(rawBytes, tex.width, tex.height, tex.textureFormat);
            if (!rgba) {
              skippedTextureCount++;
              textures.push({
                name: tex.name,
                pathId: pathIdStr,
                sourceFile: fileName,
                width: tex.width,
                height: tex.height,
                format: tex.textureFormat,
                formatName,
                mipCount: tex.mipCount,
                decoded: false,
                file: null,
                skipReason: 'decode-failed',
              });
              continue;
            }

            const safeBase = sanitizeFileSegment(tex.name);
            let pngName = `${safeBase}_${pathIdStr}.png`;
            if (usedTextureFiles.has(pngName)) {
              const srcTag = sanitizeFileSegment(fileName.replace(/\.assets$/i, ''));
              pngName = `${safeBase}_${srcTag}_${pathIdStr}.png`;
            }
            usedTextureFiles.add(pngName);

            const pngBuf = encodeFlippedRgbaToPng(rgba, tex.width, tex.height);
            fs.writeFileSync(path.join(texturesDir, pngName), pngBuf);
            const relFile = `textures/${pngName}`;
            if (streamKey) decodedStreamCache.set(streamKey, relFile);

            decodedTextureCount++;
            textures.push({
              name: tex.name,
              pathId: pathIdStr,
              sourceFile: fileName,
              width: tex.width,
              height: tex.height,
              format: tex.textureFormat,
              formatName,
              mipCount: tex.mipCount,
              decoded: true,
              file: relFile,
            });
          } else if (obj.classID === CLASS_SPRITE) {
            const objBuf = Buffer.allocUnsafe(obj.byteSize);
            fs.readSync(fd, objBuf, 0, obj.byteSize, obj.byteStart);
            try {
              sprites.push(parseSprite(objBuf, sf.littleEndian, obj.pathID.toString(), fileName));
            } catch {
              // Skip malformed sprite record without aborting extraction
            }
          } else if (obj.classID === CLASS_AUDIOCLIP) {
            const objBuf = Buffer.allocUnsafe(obj.byteSize);
            fs.readSync(fd, objBuf, 0, obj.byteSize, obj.byteStart);
            try {
              const clip = parseAudioClip(objBuf, sf.littleEndian, obj.pathID.toString(), fileName);
              // Optional vgmstream-cli decode ONLY if explicitly detected on PATH and requested
              if (vgmstreamPath && opts.decodeAudio && clip.streamSource && clip.streamSize > 0) {
                const audioDir = path.join(opts.outDir, 'audio');
                fs.mkdirSync(audioDir, { recursive: true });
                const srcRes = path.join(retailDir, path.basename(clip.streamSource));
                if (fs.existsSync(srcRes)) {
                  const tmpFsb = path.join(audioDir, `.tmp_${clip.pathId}.fsb`);
                  const wavName = `${sanitizeFileSegment(clip.name)}_${clip.pathId}.wav`;
                  const wavPath = path.join(audioDir, wavName);
                  const rfd = fs.openSync(srcRes, 'r');
                  try {
                    const fsbData = Buffer.allocUnsafe(clip.streamSize);
                    fs.readSync(rfd, fsbData, 0, clip.streamSize, clip.streamOffset);
                    fs.writeFileSync(tmpFsb, fsbData);
                    const dec = childProcess.spawnSync(vgmstreamPath, ['-o', wavPath, tmpFsb], {
                      stdio: 'ignore',
                      timeout: 15000,
                    });
                    if (dec.status === 0 && fs.existsSync(wavPath)) {
                      clip.audioFallback = 'vgmstream';
                      clip.file = `audio/${wavName}`;
                    }
                  } finally {
                    fs.closeSync(rfd);
                    if (fs.existsSync(tmpFsb)) fs.unlinkSync(tmpFsb);
                  }
                }
              }
              if (clip.audioFallback === 'procedural') {
                audioFallbackCount++;
              }
              audio.push(clip);
            } catch {
              // Skip malformed audio clip record without aborting
            }
          }
        }
      } finally {
        fs.closeSync(fd);
      }
    }
  } finally {
    for (const rfd of resSFdCache.values()) {
      fs.closeSync(rfd);
    }
  }

  const manifest: AssetManifest = {
    provenance: 'extracted',
    extractedAt: new Date().toISOString(),
    gameVersion: gameVersion || '2021.3.14f1',
    retailDataDir: retailDir,
    vgmstreamAvailable: vgmstreamPath !== null,
    textureCount: textures.length,
    decodedTextureCount,
    skippedTextureCount,
    spriteCount: sprites.length,
    audioCount: audio.length,
    audioFallbackCount,
    textures,
    sprites,
    audio,
  };

  const manifestPath = path.join(opts.outDir, 'manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

  const elapsedSec = ((Date.now() - startMs) / 1000).toFixed(2);
  console.log(
    `[extract-assets] Done in ${elapsedSec}s | Unity ${manifest.gameVersion} | ` +
      `Textures: ${decodedTextureCount}/${textures.length} decoded (${skippedTextureCount} skipped) | ` +
      `Sprites: ${sprites.length} | AudioClips: ${audio.length} (procedural fallback: ${audioFallbackCount}, vgmstream: ${manifest.vgmstreamAvailable})`,
  );
  console.log(`[extract-assets] Manifest written to ${manifestPath}`);
}

main();
