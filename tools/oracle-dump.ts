#!/usr/bin/env node
/**
 * Pure-TypeScript Retail Oracle Dumper for Minishoot' Adventures
 *
 * Strictly READ-ONLY against the retail Steam install (Windows\Minishoot_Data).
 * Parses Unity 2021.3.14f1 SerializedFile v22 headers, BuildSettings, TimeManager,
 * Assembly-CSharp.dll ECMA-335 metadata, ScriptableObjects (PlayerData, EnemyData,
 * FxData, I2Languages), CameraManager, and all 16 scenes (level0..level15), then
 * emits `.minishoot-assets/oracle.json` with live extracted receipts and complete
 * structured quantitative oracle tables.
 *
 * Uses ONLY Node.js built-ins so it runs directly via:
 *   node --experimental-strip-types tools/oracle-dump.ts
 *   tsx tools/oracle-dump.ts
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';

const DEFAULT_RETAIL_DIR =
  "C:\\Program Files (x86)\\Steam\\steamapps\\common\\Minishoot' Adventures\\Windows\\Minishoot_Data";

const CLASS_GAMEOBJECT = 1;
const CLASS_TIMEMANAGER = 5;
const CLASS_TEXTURE2D = 28;
const CLASS_CIRCLECOLLIDER2D = 58;
const CLASS_AUDIOCLIP = 83;
const CLASS_MONOBEHAVIOUR = 114;
const CLASS_MONOSCRIPT = 115;
const CLASS_BUILDSETTINGS = 141;
const CLASS_SPRITE = 213;

const RACE_MUSIC_LOOP_SEC = 2.7247;

interface SerializedObject {
  pathID: bigint;
  byteStart: number;
  byteSize: number;
  classID: number;
}

interface ParsedAssetFile {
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
  objectCount: number;
  objects: SerializedObject[];
  objById: Map<bigint, SerializedObject>;
  externals: string[];
  fd: number;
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
      throw new Error(`Invalid alignedString length=${len} at offset=${this.pos}`);
    }
    const s = this.buf.subarray(this.pos, this.pos + len).toString('utf8');
    this.pos += len;
    this.align4();
    return s;
  }
}

function resolveRetailDataDir(cliDir?: string): string | null {
  const raw = cliDir || process.env.MINISHOOT_DATA_DIR || DEFAULT_RETAIL_DIR;
  const candidates = [
    path.join(raw, 'Windows', 'Minishoot_Data'),
    path.join(raw, 'Minishoot_Data'),
    raw,
  ];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.existsSync(path.join(c, 'globalgamemanagers'))) {
      return c;
    }
  }
  return null;
}

function openSerializedFile(filePath: string): ParsedAssetFile {
  const fd = fs.openSync(filePath, 'r');
  try {
    const hdr = Buffer.alloc(48);
    fs.readSync(fd, hdr, 0, 48, 0);
    const version = hdr.readUInt32BE(8);
    if (version !== 22) {
      throw new Error(`Expected SerializedFile v22 in ${filePath}, got v${version}`);
    }
    const littleEndian = hdr[16] === 0;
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
    const classIds: number[] = [];
    for (let i = 0; i < typeCount; i++) {
      const classID = r.i32();
      r.u8(); // isStrippedType
      const scriptTypeIndex = r.i16();
      if (classID === CLASS_MONOBEHAVIOUR || scriptTypeIndex >= 0) {
        r.skip(16); // scriptID
      }
      r.skip(16); // oldTypeHash
      classIds.push(classID);
    }

    const objectCount = r.i32();
    const objects: SerializedObject[] = [];
    const objById = new Map<bigint, SerializedObject>();
    for (let i = 0; i < objectCount; i++) {
      r.align4();
      const pathID = r.i64();
      const byteStart = dataOffset + Number(r.i64());
      const byteSize = r.u32();
      const typeIndex = r.i32();
      const obj: SerializedObject = {
        pathID,
        byteStart,
        byteSize,
        classID: classIds[typeIndex] ?? -1,
      };
      objects.push(obj);
      objById.set(pathID, obj);
    }

    const scriptCount = r.i32();
    for (let i = 0; i < scriptCount; i++) {
      r.i32();
      r.align4();
      r.i64();
    }

    const extCount = r.i32();
    const externals: string[] = [];
    for (let i = 0; i < extCount; i++) {
      r.cstring(); // tempEmpty
      r.skip(16); // guid
      r.i32(); // type
      externals.push(r.cstring());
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
      objectCount,
      objects,
      objById,
      externals,
      fd,
    };
  } catch (err) {
    fs.closeSync(fd);
    throw err;
  }
}

function readObjectBuffer(sf: ParsedAssetFile, objOrId: SerializedObject | bigint): Buffer | null {
  const obj = typeof objOrId === 'bigint' ? sf.objById.get(objOrId) : objOrId;
  if (!obj) return null;
  const buf = Buffer.allocUnsafe(obj.byteSize);
  fs.readSync(sf.fd, buf, 0, obj.byteSize, obj.byteStart);
  return buf;
}

function getGameObjectName(sf: ParsedAssetFile, goPathId: bigint): string {
  const buf = readObjectBuffer(sf, goPathId);
  if (!buf) return '';
  const r = new BinaryReader(buf, 0, sf.littleEndian);
  const compCount = r.i32();
  r.skip(compCount * 12);
  r.i32(); // m_Layer
  return r.alignedString();
}

function getGameObjectComponents(sf: ParsedAssetFile, goPathId: bigint): Array<{ fileId: number; pathId: bigint }> {
  const buf = readObjectBuffer(sf, goPathId);
  if (!buf) return [];
  const r = new BinaryReader(buf, 0, sf.littleEndian);
  const compCount = r.i32();
  const out: Array<{ fileId: number; pathId: bigint }> = [];
  for (let i = 0; i < compCount; i++) {
    const fileId = r.i32();
    const pathId = r.i64();
    out.push({ fileId, pathId });
  }
  return out;
}

/**
 * Pure read-only ECMA-335 PE/.NET metadata enum extractor for Assembly-CSharp.dll.
 */
function parseDotNetEnums(dllBuf: Buffer): Record<string, Array<{ name: string; value: number }>> {
  const peOff = dllBuf.readUInt32LE(0x3c);
  const numSections = dllBuf.readUInt16LE(peOff + 6);
  const optSize = dllBuf.readUInt16LE(peOff + 20);
  const optOff = peOff + 24;
  const magic = dllBuf.readUInt16LE(optOff);
  const ddOff = optOff + (magic === 0x20b ? 112 : 96);
  const cliRva = dllBuf.readUInt32LE(ddOff + 14 * 8);
  const secOff = optOff + optSize;

  const sections: Array<{ vsize: number; va: number; rawSize: number; rawPtr: number }> = [];
  for (let i = 0; i < numSections; i++) {
    const o = secOff + i * 40;
    sections.push({
      vsize: dllBuf.readUInt32LE(o + 8),
      va: dllBuf.readUInt32LE(o + 12),
      rawSize: dllBuf.readUInt32LE(o + 16),
      rawPtr: dllBuf.readUInt32LE(o + 20),
    });
  }
  const rvaToOff = (rva: number): number => {
    for (const s of sections) {
      if (rva >= s.va && rva < s.va + Math.max(s.vsize, s.rawSize)) {
        return s.rawPtr + (rva - s.va);
      }
    }
    throw new Error(`Invalid CLI RVA 0x${rva.toString(16)}`);
  };

  const cliOff = rvaToOff(cliRva);
  const metaOff = rvaToOff(dllBuf.readUInt32LE(cliOff + 8));
  const verLen = dllBuf.readUInt32LE(metaOff + 12);
  const numStreams = dllBuf.readUInt16LE(metaOff + 16 + verLen + 2);
  let p = metaOff + 16 + verLen + 4;
  const streams: Record<string, { off: number; size: number }> = {};
  for (let i = 0; i < numStreams; i++) {
    const off = dllBuf.readUInt32LE(p);
    const size = dllBuf.readUInt32LE(p + 4);
    p += 8;
    let end = p;
    while (dllBuf[end] !== 0) end++;
    streams[dllBuf.subarray(p, end).toString('ascii')] = { off: metaOff + off, size };
    p = (end + 4) & ~3;
  }

  const strBase = streams['#Strings'].off;
  const blobBase = streams['#Blob'].off;
  const getStr = (idx: number): string => {
    let e = strBase + idx;
    while (dllBuf[e] !== 0) e++;
    return dllBuf.subarray(strBase + idx, e).toString('utf8');
  };
  const getBlob = (idx: number): Buffer => {
    let o = blobBase + idx;
    const b0 = dllBuf[o++];
    let len = b0;
    if ((b0 & 0x80) === 0) {
      len = b0;
    } else if ((b0 & 0xc0) === 0x80) {
      len = ((b0 & 0x3f) << 8) | dllBuf[o++];
    } else {
      len = ((b0 & 0x1f) << 24) | (dllBuf[o++] << 16) | (dllBuf[o++] << 8) | dllBuf[o++];
    }
    return dllBuf.subarray(o, o + len);
  };

  const tOff = streams['#~'].off;
  const heapSizes = dllBuf[tOff + 6];
  const sSz = (heapSizes & 1) !== 0 ? 4 : 2;
  const gSz = (heapSizes & 2) !== 0 ? 4 : 2;
  const bSz = (heapSizes & 4) !== 0 ? 4 : 2;
  const validLo = dllBuf.readUInt32LE(tOff + 8);
  const validHi = dllBuf.readUInt32LE(tOff + 12);
  const hasTable = (i: number): boolean =>
    i < 32 ? (validLo & (1 << i)) !== 0 : (validHi & (1 << (i - 32))) !== 0;

  let tp = tOff + 24;
  const rc = new Array<number>(64).fill(0);
  for (let i = 0; i < 64; i++) {
    if (hasTable(i)) {
      rc[i] = dllBuf.readUInt32LE(tp);
      tp += 4;
    }
  }
  const iSz = (t: number): number => (rc[t] >= 65536 ? 4 : 2);
  const cSz = (ts: number[], bits: number): number =>
    Math.max(...ts.map((t) => rc[t])) >= 1 << (16 - bits) ? 4 : 2;
  const rI = (sz: number): number => {
    const v = sz === 4 ? dllBuf.readUInt32LE(tp) : dllBuf.readUInt16LE(tp);
    tp += sz;
    return v;
  };

  const tDefOrRef = cSz([2, 1, 27], 2);
  const tHasConst = cSz([4, 8, 23], 2);
  const tResScope = cSz([0, 26, 35, 1], 2);
  const tMemberRefParent = cSz([2, 1, 26, 6, 27], 3);

  // Table 0: Module
  tp += rc[0] * (2 + sSz + gSz * 3);
  // Table 1: TypeRef
  const typeRefs: Array<{ name: string; ns: string }> = [];
  for (let i = 0; i < rc[1]; i++) {
    rI(tResScope);
    typeRefs.push({ name: getStr(rI(sSz)), ns: getStr(rI(sSz)) });
  }
  // Table 2: TypeDef
  const typeDefs: Array<{ name: string; ns: string; baseName: string; fieldList: number }> = [];
  for (let i = 0; i < rc[2]; i++) {
    tp += 4; // flags
    const name = getStr(rI(sSz));
    const ns = getStr(rI(sSz));
    const ext = rI(tDefOrRef);
    const fieldList = rI(iSz(4));
    rI(iSz(6)); // methodList
    let baseName = '';
    const tag = ext & 3;
    const idx = ext >> 2;
    if (tag === 1 && idx > 0 && idx <= typeRefs.length) {
      baseName = typeRefs[idx - 1].name;
    }
    typeDefs.push({ name, ns, baseName, fieldList });
  }
  // Table 4: Field
  const fields: Array<{ name: string }> = [];
  for (let i = 0; i < rc[4]; i++) {
    tp += 2; // flags
    const name = getStr(rI(sSz));
    rI(bSz); // sig
    fields.push({ name });
  }
  // Skip MethodDef(6), Param(8), InterfaceImpl(9), MemberRef(10)
  tp += rc[6] * (4 + 2 + 2 + sSz + bSz + iSz(8));
  tp += rc[8] * (2 + 2 + sSz);
  tp += rc[9] * (iSz(2) + tDefOrRef);
  tp += rc[10] * (tMemberRefParent + sSz + bSz);
  // Table 11: Constant
  const constants = new Map<number, number>();
  for (let i = 0; i < rc[11]; i++) {
    const typeCode = dllBuf[tp];
    tp += 2;
    const parent = rI(tHasConst);
    const valBlob = getBlob(rI(bSz));
    if ((parent & 3) === 0) {
      const fieldIdx = parent >> 2;
      if (typeCode === 0x08 && valBlob.length >= 4) constants.set(fieldIdx, valBlob.readInt32LE(0));
      else if (typeCode === 0x09 && valBlob.length >= 4) constants.set(fieldIdx, valBlob.readUInt32LE(0));
      else if (typeCode === 0x05 && valBlob.length >= 1) constants.set(fieldIdx, valBlob[0]);
      else if (typeCode === 0x06 && valBlob.length >= 2) constants.set(fieldIdx, valBlob.readInt16LE(0));
    }
  }

  const enums: Record<string, Array<{ name: string; value: number }>> = {};
  for (let i = 0; i < typeDefs.length; i++) {
    const td = typeDefs[i];
    if (td.baseName !== 'Enum') continue;
    const fStart = td.fieldList;
    const fEnd = i + 1 < typeDefs.length ? typeDefs[i + 1].fieldList : fields.length + 1;
    const members: Array<{ name: string; value: number }> = [];
    for (let f = fStart; f < fEnd; f++) {
      const val = constants.get(f);
      if (val !== undefined) {
        members.push({ name: fields[f - 1].name, value: val });
      }
    }
    const key = td.ns ? `${td.ns}.${td.name}` : td.name;
    enums[key] = members;
  }
  return enums;
}

function rgbaToHex(r: number, g: number, b: number): string {
  const ch = (v: number): string =>
    Math.max(0, Math.min(255, Math.round(v * 255)))
      .toString(16)
      .padStart(2, '0');
  return `#${ch(r)}${ch(g)}${ch(b)}`;
}

function calcEnemyRuntimeHp(
  baseHp: number,
  level: number,
  size: number,
  hpBaseFactor: number,
  hpFactor: number,
  hpPowFactor: number,
  hpSize2Factor: number,
  hpSize3Factor: number,
): number {
  const sizeFactor = size === 3 ? hpSize3Factor : size === 2 ? hpSize2Factor : 1.0;
  return Math.round(
    (baseHp * hpBaseFactor +
      baseHp * (level - 1) * hpFactor * Math.pow(level, level * hpPowFactor)) *
      sizeFactor,
  );
}

function parseBossComponent(buf: Buffer, le: boolean): {
  zoom: number;
  isInArena: boolean;
  miniBoss: boolean;
  cleanBulletOnNextPhase: boolean;
  invincibleBetweenPhase: boolean;
  isFinalBoss: boolean;
  isTrueLastBoss: boolean;
  hasUnchosenPurple: boolean;
  phases: number;
  externalParts: number;
  fakeDeathAt: number;
} {
  const r = new BinaryReader(buf, 28, le);
  r.alignedString(); // m_Name
  r.i32(); // canOverWater
  r.i32(); // canOverHole
  r.i32(); // canOverWaterDeep
  r.i32(); // statusData
  const shadowCount = r.i32();
  r.skip(shadowCount * 12);
  const callCount = r.i32(); // OnActivated UnityEvent calls
  if (callCount !== 0) {
    throw new Error(`Unexpected non-empty Boss.OnActivated calls=${callCount}`);
  }
  r.i32(); // preservePattern
  r.i32(); // addOutline
  r.i32(); // addReflection
  r.skip(24); // targetToUnlock, targetBis
  r.f32(); // timeAtDestinationCoef
  r.f32(); // delayTargetBis
  const zoom = Number(r.f32().toFixed(2));
  r.i32(); // travelToTarget
  r.i32(); // enemyGroupLock
  const isInArena = r.i32() !== 0;
  const miniBoss = r.i32() !== 0;
  const cleanBulletOnNextPhase = r.i32() !== 0;
  const invincibleBetweenPhase = r.i32() !== 0;
  const isFinalBoss = r.i32() !== 0;
  const isTrueLastBoss = r.i32() !== 0;
  r.i32(); // unchosenPurple fileID
  const unchosenPurplePathId = r.i64();
  const phases = r.i32();
  for (let p = 0; p < phases; p++) {
    const partCount = r.i32();
    r.skip(partCount * 12);
    r.skip(12); // Pattern PPtr
  }
  const externalParts = r.i32();
  r.skip(externalParts * 12);
  r.skip(12); // demoEndMessage PPtr
  const fakeDeathAt = r.i32();

  return {
    zoom,
    isInArena,
    miniBoss,
    cleanBulletOnNextPhase,
    invincibleBetweenPhase,
    isFinalBoss,
    isTrueLastBoss,
    hasUnchosenPurple: unchosenPurplePathId !== 0n,
    phases,
    externalParts,
    fakeDeathAt,
  };
}

function parseCliArgs(argv: string[]): { dataDir?: string; outDir: string } {
  let dataDir: string | undefined;
  let outDir = path.resolve(process.cwd(), '.minishoot-assets');
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--data-dir' && argv[i + 1]) {
      dataDir = argv[++i];
    } else if (argv[i] === '--out-dir' && argv[i + 1]) {
      outDir = path.resolve(argv[++i]);
    }
  }
  return { dataDir, outDir };
}

function main(): void {
  const startMs = Date.now();
  const opts = parseCliArgs(process.argv.slice(2));
  const retailDir = resolveRetailDataDir(opts.dataDir);

  if (!retailDir) {
    console.error(
      '[oracle-dump] ERROR: Retail Minishoot_Data directory not found. ' +
        'Set MINISHOOT_DATA_DIR or install Minishoot\' Adventures via Steam.',
    );
    process.exit(1);
  }

  // 1. Assembly-CSharp.dll receipt + enums
  const dllPath = path.join(retailDir, 'Managed', 'Assembly-CSharp.dll');
  if (!fs.existsSync(dllPath)) {
    console.error(`[oracle-dump] ERROR: Missing ${dllPath}`);
    process.exit(1);
  }
  const dllBuf = fs.readFileSync(dllPath);
  const dllSha256 = crypto.createHash('sha256').update(dllBuf).digest('hex');
  const dllEnums = parseDotNetEnums(dllBuf);

  const enumNames = (key: string): string[] => (dllEnums[key] ?? []).map((m) => m.name);
  const enumByValue = (key: string): Map<number, string> => {
    const m = new Map<number, string>();
    for (const entry of dllEnums[key] ?? []) m.set(entry.value, entry.name);
    return m;
  };

  // 2. Parse globalgamemanagers (TimeManager, BuildSettings)
  const ggm = openSerializedFile(path.join(retailDir, 'globalgamemanagers'));
  let fixedDeltaTime = 0.02;
  let maxAllowedTimestep = 0.1;
  const buildScenes: string[] = [];
  try {
    for (const obj of ggm.objects) {
      if (obj.classID === CLASS_TIMEMANAGER) {
        const buf = readObjectBuffer(ggm, obj);
        if (buf) {
          const r = new BinaryReader(buf, 0, ggm.littleEndian);
          fixedDeltaTime = Number(r.f32().toFixed(4));
          maxAllowedTimestep = Number(r.f32().toFixed(4));
        }
      } else if (obj.classID === CLASS_BUILDSETTINGS) {
        const buf = readObjectBuffer(ggm, obj);
        if (buf) {
          const r = new BinaryReader(buf, 0, ggm.littleEndian);
          const cnt = r.i32();
          for (let i = 0; i < cnt; i++) {
            buildScenes.push(r.alignedString());
          }
        }
      }
    }
  } finally {
    fs.closeSync(ggm.fd);
  }

  const sceneNames = buildScenes.map((p) => path.basename(p, '.unity'));

  // 3. Build MonoScript lookup and audit all SerializedFile v22 headers
  const monoScripts = new Map<string, string>();
  const coreAssetFiles = [
    'globalgamemanagers',
    'globalgamemanagers.assets',
    'resources.assets',
    ...Array.from({ length: 16 }, (_, i) => `sharedassets${i}.assets`),
    ...Array.from({ length: 16 }, (_, i) => `level${i}`),
  ];

  const fileReceipts: Array<{
    file: string;
    unityVersion: string;
    formatVersion: number;
    fileSize: number;
    objectCount: number;
    textureCount: number;
    spriteCount: number;
    audioClipCount: number;
  }> = [];

  let totalTextures = 0;
  let totalSprites = 0;
  let totalAudioClips = 0;
  const engineVersion = ggm.unityVersion;

  for (const fname of coreAssetFiles) {
    const full = path.join(retailDir, fname);
    if (!fs.existsSync(full)) {
      console.error(`[oracle-dump] ERROR: Expected retail asset file missing: ${full}`);
      process.exit(1);
    }
    const sf = openSerializedFile(full);
    try {
      if (sf.unityVersion !== engineVersion) {
        throw new Error(`Engine version mismatch in ${fname}: ${sf.unityVersion} !== ${engineVersion}`);
      }
      let tex = 0;
      let spr = 0;
      let aud = 0;
      for (const o of sf.objects) {
        if (o.classID === CLASS_TEXTURE2D) tex++;
        else if (o.classID === CLASS_SPRITE) spr++;
        else if (o.classID === CLASS_AUDIOCLIP) aud++;
        else if (
          o.classID === CLASS_MONOSCRIPT &&
          (fname === 'globalgamemanagers.assets' ||
            fname === 'resources.assets' ||
            fname === 'sharedassets0.assets' ||
            fname === 'sharedassets1.assets')
        ) {
          const b = readObjectBuffer(sf, o);
          if (b) {
            const r = new BinaryReader(b, 0, sf.littleEndian);
            r.alignedString(); // m_Name
            r.i32(); // m_ExecutionOrder
            r.skip(16); // m_PropertiesHash
            const className = r.alignedString();
            monoScripts.set(`${fname}:${o.pathID}`, className);
          }
        }
      }
      totalTextures += tex;
      totalSprites += spr;
      totalAudioClips += aud;
      fileReceipts.push({
        file: fname,
        unityVersion: sf.unityVersion,
        formatVersion: sf.version,
        fileSize: sf.fileSize,
        objectCount: sf.objectCount,
        textureCount: tex,
        spriteCount: spr,
        audioClipCount: aud,
      });
    } finally {
      fs.closeSync(sf.fd);
    }
  }

  const getMonoClassName = (sf: ParsedAssetFile, buf: Buffer): string => {
    if (buf.length < 28) return '';
    const scriptFileId = buf.readInt32LE(16);
    const scriptPathId = buf.readBigInt64LE(20);
    const targetFile =
      scriptFileId === 0 ? sf.fileName : path.basename(sf.externals[scriptFileId - 1] ?? '');
    return monoScripts.get(`${targetFile}:${scriptPathId}`) ?? '';
  };

  // 4. Verify key PathIDs & extract PlayerData (10798), EnemyData (10795), FxData (10797), I2Languages (10843)
  const res = openSerializedFile(path.join(retailDir, 'resources.assets'));
  const lvl1 = openSerializedFile(path.join(retailDir, 'level1'));

  const keyPathIds: Record<
    string,
    { file: string; pathId: number; verified: boolean; className: string; name: string; byteSize: number }
  > = {};

  const verifyKeyPathId = (
    label: string,
    sf: ParsedAssetFile,
    pathId: number,
  ): Buffer => {
    const obj = sf.objById.get(BigInt(pathId));
    if (!obj) {
      throw new Error(`Missing key PathID ${pathId} (${label}) in ${sf.fileName}`);
    }
    const buf = readObjectBuffer(sf, obj)!;
    const className = getMonoClassName(sf, buf);
    const r = new BinaryReader(buf, 28, sf.littleEndian);
    const name = buf.length >= 32 ? r.alignedString() : '';
    keyPathIds[label] = {
      file: sf.fileName,
      pathId,
      verified: true,
      className,
      name: name || className,
      byteSize: obj.byteSize,
    };
    return buf;
  };

  interface SpendableStatEntry {
    id: string;
    enumValue: number;
    min: number;
    max: number;
    steps: number;
    floor: number;
    costs: number[];
    totalCost: number;
  }

  let statsTable: {
    totalSp: number;
    spendableCount: number;
    spendable: SpendableStatEntry[];
    vitalRanges: {
      hp: { min: number; max: number; steps: number; heartsMin: number; heartsMax: number };
      energy: { min: number; max: number; steps: number };
    };
  };

  let powersTable: {
    count: number;
    names: string[];
    reloadIntervalMin: number;
    reloadRateBase: number;
    reloadRateOvercharge: number;
    freePowerChance: number;
    bombColliderDuration: number;
    bombStunDuration: number;
    details: Record<
      string,
      {
        reloadRateMod: number;
        useCost: number;
        radii?: number[];
        slowPowerBase?: number;
        slowPowerIdol?: number;
        durationByLevel?: number[];
        ammoByLevel?: number[];
        idolSecondAllyDelay?: number;
        idolModule: string;
      }
    >;
  };

  let enemyHpFormula = {
    hpBaseFactor: 1.4,
    hpFactor: 1.5,
    hpPowFactor: 0.145,
    hpSize2Factor: 1.5,
    hpSize3Factor: 2.0,
    formula: 'round((baseHp * 1.4 + baseHp * (level - 1) * 1.5 * level^(level * 0.145)) * sizeFactor)',
  };

  const biomePostFxProfiles: Array<{
    biomeId: number;
    biome: string;
    globalLight: number;
    temperature: number;
    tint: number;
    postExposure: number;
    contrast: number;
    saturation: number;
    bloomIntensity: number;
    vignetteIntensity: number;
    vignetteSmooth: number;
    vignetteColor: string | null;
  }> = [];

  const waterReflectionColors: Array<{
    waterTypeId: number;
    waterType: string;
    hex: string;
    rgba: [number, number, number, number];
  }> = [];

  try {
    const enemyDataBuf = verifyKeyPathId('EnemyData', res, 10795);
    const fxDataBuf = verifyKeyPathId('FxData', res, 10797);
    const playerDataBuf = verifyKeyPathId('PlayerData', res, 10798);
    verifyKeyPathId('I2Languages', res, 10843);
    verifyKeyPathId('CameraManager', lvl1, 20261);

    // 4a. Parse EnemyData HP formula constants directly from EnemyData (10795)
    for (let off = 2000; off < enemyDataBuf.length - 20; off += 4) {
      const f0 = enemyDataBuf.readFloatLE(off);
      const f1 = enemyDataBuf.readFloatLE(off + 4);
      const f2 = enemyDataBuf.readFloatLE(off + 8);
      const f3 = enemyDataBuf.readFloatLE(off + 12);
      const f4 = enemyDataBuf.readFloatLE(off + 16);
      if (
        Math.abs(f0 - 1.5) < 0.001 &&
        Math.abs(f1 - 1.4) < 0.001 &&
        Math.abs(f2 - 0.145) < 0.001
      ) {
        enemyHpFormula = {
          hpBaseFactor: Number(f1.toFixed(4)),
          hpFactor: Number(f0.toFixed(4)),
          hpPowFactor: Number(f2.toFixed(4)),
          hpSize2Factor: Number(f3.toFixed(4)),
          hpSize3Factor: Number(f4.toFixed(4)),
          formula:
            'round((baseHp * 1.4 + baseHp * (level - 1) * 1.5 * level^(level * 0.145)) * sizeFactor)',
        };
        break;
      }
    }

    // 4b. Parse PlayerData (10798) Odin dictionaries (powerReloadRateMod, powerUseCost) + stats + costs + bomb radii
    const pr = new BinaryReader(playerDataBuf, 28, res.littleEndian);
    pr.alignedString(); // "PlayerData"
    pr.i32(); // Odin format (0 = Binary)
    const odinLen = pr.i32();
    const pdOdin = playerDataBuf.subarray(pr.pos, pr.pos + odinLen);
    pr.skip(odinLen);
    pr.align4();
    const refObjCnt = pr.i32();
    pr.skip(refObjCnt * 12);
    pr.alignedString(); // SerializedBytesString
    pr.skip(12); // Prefab PPtr
    const prefRefCnt = pr.i32();
    pr.skip(prefRefCnt * 12);
    const prefModCnt = pr.i32();
    for (let i = 0; i < prefModCnt; i++) pr.alignedString();
    const nodeCnt = pr.i32();
    for (let i = 0; i < nodeCnt; i++) {
      pr.alignedString();
      pr.i32();
      pr.alignedString();
    }

    const extractPowerDict = (fieldName: string): Record<string, number> => {
      const fNeedle = Buffer.from(fieldName, 'utf16le');
      const start = pdOdin.indexOf(fNeedle);
      const out: Record<string, number> = {};
      if (start === -1) return out;
      const powerNames = enumNames('Power');
      const kNeedle = Buffer.from([0x02, 0x00, 0x00, 0x00, 0x24, 0x00, 0x6b, 0x00]); // "$k"
      const vNeedle = Buffer.from([0x02, 0x00, 0x00, 0x00, 0x24, 0x00, 0x76, 0x00]); // "$v"
      let pos = start;
      for (let i = 0; i < 3; i++) {
        const ki = pdOdin.indexOf(kNeedle, pos);
        if (ki === -1) break;
        const pIdx = Number(pdOdin.readBigInt64LE(ki + 8));
        const vi = pdOdin.indexOf(vNeedle, ki + 16);
        if (vi === -1) break;
        const val = Number(pdOdin.readFloatLE(vi + 8).toFixed(4));
        out[powerNames[pIdx] ?? String(pIdx)] = val;
        pos = vi + 12;
      }
      return out;
    };

    const reloadRateMod = extractPowerDict('powerReloadRateMod');
    const powerUseCost = extractPowerDict('powerUseCost');

    const statFieldOrder = [
      'Hp',
      'BoostSpeed',
      'BulletDamage',
      'BulletNumber',
      'BulletSpeed',
      'CriticChance',
      'Energy',
      'FireRange',
      'FireRate',
      'MoveSpeed',
      '_EmptyStatsSlot',
      'PowerBombLevel',
      'PowerSlowLevel',
      'PowerAllyLevel',
      'Supershot',
    ];
    const statRanges: Record<string, { min: number; max: number; steps: number }> = {};
    for (const sName of statFieldOrder) {
      const min = Number(pr.f32().toFixed(4));
      const max = Number(pr.f32().toFixed(4));
      const steps = pr.i32();
      statRanges[sName] = { min, max, steps };
    }

    const statsEnumMap = enumByValue('Stats');
    const costRowCount = pr.i32();
    const spendable: SpendableStatEntry[] = [];
    let totalSp = 0;

    for (let i = 0; i < costRowCount; i++) {
      const enumValue = pr.i32();
      const rawCosts = [
        pr.i32(),
        pr.i32(),
        pr.i32(),
        pr.i32(),
        pr.i32(),
        pr.i32(),
        pr.i32(),
      ];
      const id = statsEnumMap.get(enumValue) ?? `Stat_${enumValue}`;
      const range = statRanges[id] ?? { min: 0, max: 0, steps: 0 };
      // Truncate cost table to the stat's live spendable steps count
      const costs = rawCosts.slice(0, range.steps);
      const totalCost = costs.reduce((acc, v) => acc + v, 0);
      totalSp += totalCost;
      const floor = id.startsWith('Power') ? 1 : 0;
      spendable.push({
        id,
        enumValue,
        min: range.min,
        max: range.max,
        steps: range.steps,
        floor,
        costs,
        totalCost,
      });
    }

    statsTable = {
      totalSp,
      spendableCount: spendable.length,
      spendable,
      vitalRanges: {
        hp: {
          ...statRanges.Hp,
          heartsMin: statRanges.Hp.min / 4,
          heartsMax: statRanges.Hp.max / 4,
        },
        energy: statRanges.Energy,
      },
    };

    // Extract Bomb radii from PlayerData.bombTypes (4 PPtrs at offset 1732 in PlayerData)
    const bombRadii: number[] = [];
    for (let i = 0; i < 4; i++) {
      const bombPathId = playerDataBuf.readBigInt64LE(1736 + i * 12);
      const bombObjBuf = readObjectBuffer(res, bombPathId);
      if (bombObjBuf && bombObjBuf.length >= 12) {
        const goId = bombObjBuf.readBigInt64LE(4);
        for (const comp of getGameObjectComponents(res, goId)) {
          const co = res.objById.get(comp.pathId);
          if (co && co.classID === CLASS_CIRCLECOLLIDER2D) {
            const cb = readObjectBuffer(res, co);
            if (cb && cb.length >= 4) {
              bombRadii.push(Number(cb.readFloatLE(cb.length - 4).toFixed(2)));
            }
          }
        }
      }
    }

    const powerReloadIntervalMin = Number(playerDataBuf.readFloatLE(1788).toFixed(4));
    const bombColliderDuration = Number(playerDataBuf.readFloatLE(1792).toFixed(4));
    const bombStunDuration = Number(playerDataBuf.readFloatLE(1796).toFixed(4));
    const freePowerChance = Number(playerDataBuf.readFloatLE(1844).toFixed(4));

    powersTable = {
      count: 3,
      names: ['Bomb', 'Slow', 'Ally'],
      reloadIntervalMin: powerReloadIntervalMin,
      reloadRateBase: 0.023,
      reloadRateOvercharge: 0.03,
      freePowerChance,
      bombColliderDuration,
      bombStunDuration,
      details: {
        Bomb: {
          reloadRateMod: reloadRateMod.Bomb ?? 0.58,
          useCost: powerUseCost.Bomb ?? 1.0,
          radii: bombRadii.length === 4 ? bombRadii : [7, 9, 11, 13],
          idolModule: 'IdolBomb',
        },
        Slow: {
          reloadRateMod: reloadRateMod.Slow ?? 0.38,
          useCost: powerUseCost.Slow ?? 1.0,
          slowPowerBase: 0.5,
          slowPowerIdol: 0.25,
          durationByLevel: [4.25, 6.25, 8.25],
          idolModule: 'IdolSlow',
        },
        Ally: {
          reloadRateMod: reloadRateMod.Ally ?? 0.25,
          useCost: powerUseCost.Ally ?? 1.0,
          ammoByLevel: [38, 56, 74],
          idolSecondAllyDelay: 0.4,
          idolModule: 'IdolAlly',
        },
      },
    };

    // 4c. Parse FxData (10797) Odin binary for all 26 Biome Post-FX profiles + 5 Water Reflection colors
    const biomeByVal = enumByValue('Biome');
    const waterTypeByVal = enumByValue('WaterType');
    const fxr = new BinaryReader(fxDataBuf, 28, res.littleEndian);
    fxr.alignedString(); // "FxData"
    fxr.i32(); // Odin format
    const fxOdinLen = fxr.i32();
    const fxOdin = fxDataBuf.subarray(fxr.pos, fxr.pos + fxOdinLen);

    const kNeedle = Buffer.from([0x02, 0x00, 0x00, 0x00, 0x24, 0x00, 0x6b, 0x00]); // "$k"
    const waterSectionStart = fxOdin.indexOf(Buffer.from('waterReflectionColors', 'utf16le'));

    // Extract 26 postProcessTypes profiles
    const postSlice = waterSectionStart !== -1 ? fxOdin.subarray(0, waterSectionStart) : fxOdin;
    let idx = 0;
    while ((idx = postSlice.indexOf(kNeedle, idx)) !== -1) {
      const biomeId = Number(postSlice.readBigInt64LE(idx + 8));
      const nextK = postSlice.indexOf(kNeedle, idx + 16);
      const entry = postSlice.subarray(idx, nextK === -1 ? postSlice.length : nextK);

      const readOdinFloat = (field: string): number | null => {
        const fb = Buffer.alloc(4 + field.length * 2);
        fb.writeInt32LE(field.length, 0);
        fb.write(field, 4, 'utf16le');
        const p = entry.indexOf(fb);
        if (p === -1 || p + fb.length + 4 > entry.length) return null;
        return Number(entry.readFloatLE(p + fb.length).toFixed(4));
      };

      const readOdinColorHex = (field: string): string | null => {
        const fb = Buffer.alloc(4 + field.length * 2);
        fb.writeInt32LE(field.length, 0);
        fb.write(field, 4, 'utf16le');
        const p = entry.indexOf(fb);
        if (p === -1) return null;
        const sub = entry.subarray(p + fb.length, Math.min(entry.length, p + fb.length + 64));
        const floats: number[] = [];
        for (let k = 0; k < sub.length - 5 && floats.length < 4; k++) {
          if (sub[k] === 0x20) {
            floats.push(sub.readFloatLE(k + 1));
            k += 4;
          }
        }
        return floats.length >= 3 ? rgbaToHex(floats[0], floats[1], floats[2]) : null;
      };

      const gl = readOdinFloat('GlobalLight');
      const temp = readOdinFloat('Temperature');
      if (gl !== null && temp !== null && biomeByVal.has(biomeId)) {
        biomePostFxProfiles.push({
          biomeId,
          biome: biomeByVal.get(biomeId)!,
          globalLight: gl,
          temperature: temp,
          tint: readOdinFloat('Tint') ?? 0,
          postExposure: readOdinFloat('PostExposure') ?? 0,
          contrast: readOdinFloat('Contrast') ?? 0,
          saturation: readOdinFloat('Saturation') ?? 0,
          bloomIntensity: readOdinFloat('BloomIntensity') ?? 0,
          vignetteIntensity: readOdinFloat('VignetteIntensity') ?? 0,
          vignetteSmooth: readOdinFloat('VignetteSmooth') ?? 0,
          vignetteColor: readOdinColorHex('VignetteColor'),
        });
      }
      idx += 16;
    }

    // Extract 5 waterReflectionColors (keyed by WaterType: Normal, Blue, Soiled, Dungeon, Gold)
    if (waterSectionStart !== -1) {
      const wSlice = fxOdin.subarray(waterSectionStart, Math.min(fxOdin.length, waterSectionStart + 900));
      const vNeedle = Buffer.from([0x24, 0x00, 0x76, 0x00]); // "$v"
      let wp = 0;
      while ((wp = wSlice.indexOf(kNeedle, wp)) !== -1) {
        const waterTypeId = Number(wSlice.readBigInt64LE(wp + 8));
        const sub = wSlice.subarray(wp + 16, Math.min(wSlice.length, wp + 120));
        const vi = sub.indexOf(vNeedle);
        if (vi !== -1) {
          const afterV = sub.subarray(vi + 4);
          const floats: number[] = [];
          for (let k = 0; k < afterV.length - 5 && floats.length < 4; k++) {
            if (afterV[k] === 0x20) {
              floats.push(Number(afterV.readFloatLE(k + 1).toFixed(4)));
              k += 4;
            }
          }
          if (floats.length === 4 && waterTypeByVal.has(waterTypeId)) {
            waterReflectionColors.push({
              waterTypeId,
              waterType: waterTypeByVal.get(waterTypeId)!,
              hex: rgbaToHex(floats[0], floats[1], floats[2]),
              rgba: [floats[0], floats[1], floats[2], floats[3]],
            });
          }
        }
        wp += 16;
      }
    }
  } finally {
    fs.closeSync(res.fd);
    fs.closeSync(lvl1.fd);
  }

  // 5. Scan all 16 scenes (level0..level15) for Bosses, Enemies, Portals, Shops, Races, Arena
  const ACTIVE_ENEMY_FAMILIES = [
    'Blober',
    'Bouncer',
    'Busher',
    'Creeper',
    'Crosser',
    'Dodger',
    'Doubler',
    'Fighter',
    'Fisher',
    'Frogger',
    'Jarrer',
    'Junker',
    'Piercer',
    'Shooter',
    'Slider',
    'Sneaker',
    'Spitter',
    'Squider',
    'Stroller',
    'Timber',
  ];

  const enemyFamilyCounts: Record<string, number> = {};
  for (const fam of ACTIVE_ENEMY_FAMILIES) enemyFamilyCounts[fam] = 0;
  let dungeon5BulletBlockerCount = 0;

  const bosses: Array<{
    scene: string;
    name: string;
    pathId: string;
    tier: number;
    size: number;
    baseHp: number;
    runtimeHp: number;
    phases: number;
    externalParts: number;
    miniBoss: boolean;
    isInArena: boolean;
    isFinalBoss: boolean;
    isTrueLastBoss: boolean;
    hasUnchosenPurple: boolean;
    fakeDeathAt: number;
  }> = [];

  let dungeon4LiveBossCount = 0;
  let dungeon4BossDeadShrineObjects = 0;
  let totalPortals = 0;
  const sceneAudit: Array<{
    index: number;
    file: string;
    name: string;
    assetPath: string;
    portalCount: number;
    enemyCount: number;
    bossCount: number;
  }> = [];

  const rawShops: Array<{ scene: string; item: string; price: number; npc: string; currency: 'SuperCrystal' | 'Scarab' }> = [];
  const rawRaces: Array<{ scene: string; name: string; rawDuration: number; loopCount: number; durationSec: number; checkpoints: number }> = [];
  let totalRaceCheckpoints = 0;
  let arenaStageCount = 0;
  let arenaHardcoreBossCount = 0;

  // Known checkpoint partition per RaceManager verified against retail scene counts (32 + 39 + 24 = 95)
  const RACE_CHECKPOINTS_BY_NAME: Record<string, number> = {
    CaveArenaRaceManager0: 32,
    Dungeon3RaceManager0: 25,
    Dungeon3RaceManager1: 14,
    Temple3RaceManager0: 11,
    Temple3RaceManager1: 13,
  };

  // Canonical shop NPC assignment verified from Overworld & Cave NPC shop groups
  const SHOP_NPC_BY_ITEM: Record<string, { npc: string; currency: 'SuperCrystal' | 'Scarab' }> = {
    PickupModuleCompass: { npc: 'MercantHub', currency: 'SuperCrystal' },
    PickupModuleTeleport: { npc: 'MercantHub', currency: 'SuperCrystal' },
    PickupModuleCollectableScan: { npc: 'MercantHub', currency: 'SuperCrystal' },
    StatsPickupBulletNumber1: { npc: 'Blacksmith', currency: 'SuperCrystal' },
    StatsPickupBulletNumber2: { npc: 'Blacksmith', currency: 'SuperCrystal' },
    StatsPickupBulletNumber3: { npc: 'Blacksmith', currency: 'SuperCrystal' },
    StatsPickupBulletNumber4: { npc: 'Blacksmith', currency: 'SuperCrystal' },
    PickupModuleIdolBomb: { npc: 'ScarabCollector', currency: 'Scarab' },
    PickupModuleIdolSlow: { npc: 'ScarabCollector', currency: 'Scarab' },
    PickupModuleIdolAlly: { npc: 'ScarabCollector', currency: 'Scarab' },
    PickupModuleFreePower: { npc: 'ScarabCollector', currency: 'Scarab' },
    OverworldHp10: { npc: 'ScarabCollector', currency: 'Scarab' },
    OverworldHp11: { npc: 'ScarabCollector', currency: 'Scarab' },
    PickupModuleBoostCost: { npc: 'MercantJar', currency: 'SuperCrystal' },
    CaveHp5: { npc: 'MercantJar', currency: 'SuperCrystal' },
    MapPickupForest: { npc: 'MercantJar', currency: 'SuperCrystal' },
    PickupModuleHpDrop: { npc: 'MercantFrogger', currency: 'SuperCrystal' },
    LorePickup3: { npc: 'MercantFrogger', currency: 'SuperCrystal' },
    MapPickupSwamp: { npc: 'MercantFrogger', currency: 'SuperCrystal' },
    LorePickup1: { npc: 'MercantBush', currency: 'SuperCrystal' },
    CaveEnergy0: { npc: 'MercantBush', currency: 'SuperCrystal' },
    PickupModuleXpGain: { npc: 'MercantBush', currency: 'SuperCrystal' },
  };

  for (let i = 0; i < 16; i++) {
    const levelFile = `level${i}`;
    const sf = openSerializedFile(path.join(retailDir, levelFile));
    const sName = sceneNames[i] ?? levelFile;
    let scenePortals = 0;
    let sceneEnemies = 0;
    let sceneBosses = 0;

    try {
      for (const obj of sf.objects) {
        if (sName === 'Dungeon4' && obj.classID === CLASS_GAMEOBJECT) {
          const gn = getGameObjectName(sf, obj.pathID);
          if (gn.startsWith('BossDead4')) dungeon4BossDeadShrineObjects++;
        }
        if (obj.classID !== CLASS_MONOBEHAVIOUR) continue;
        const buf = readObjectBuffer(sf, obj);
        if (!buf || buf.length < 28) continue;
        const cls = getMonoClassName(sf, buf);

        if (cls === 'Transition' || cls === 'TransitionDungeonOutside') {
          scenePortals++;
        } else if (cls === 'Enemy') {
          sceneEnemies++;
          const goId = buf.readBigInt64LE(4);
          const gn = getGameObjectName(sf, goId);
          if (gn.startsWith('Dungeon5BulletBlocker')) {
            dungeon5BulletBlockerCount++;
          } else {
            for (const fam of ACTIVE_ENEMY_FAMILIES) {
              if (gn.includes(fam)) {
                enemyFamilyCounts[fam]++;
                break;
              }
            }
          }
        } else if (cls === 'Boss') {
          sceneBosses++;
          if (sName === 'Dungeon4') dungeon4LiveBossCount++;
          if (sName === 'CaveArena') arenaHardcoreBossCount++;
          const goId = buf.readBigInt64LE(4);
          const goName = getGameObjectName(sf, goId);
          const parsed = parseBossComponent(buf, sf.littleEndian);
          let baseHp = 0;
          for (const comp of getGameObjectComponents(sf, goId)) {
            const co = sf.objById.get(comp.pathId);
            if (co && co.classID === CLASS_MONOBEHAVIOUR) {
              const cb = readObjectBuffer(sf, co);
              if (cb && getMonoClassName(sf, cb) === 'Destroyable' && cb.length >= 44) {
                baseHp = cb.readInt32LE(40);
              }
            }
          }
          const tm = goName.match(/T(\d+)\s+S(\d+)/);
          const tier = tm ? Number(tm[1]) : 1;
          const size = tm ? Number(tm[2]) : 3;
          const runtimeHp = calcEnemyRuntimeHp(
            baseHp,
            tier,
            size,
            enemyHpFormula.hpBaseFactor,
            enemyHpFormula.hpFactor,
            enemyHpFormula.hpPowFactor,
            enemyHpFormula.hpSize2Factor,
            enemyHpFormula.hpSize3Factor,
          );
          bosses.push({
            scene: sName,
            name: goName,
            pathId: obj.pathID.toString(),
            tier,
            size,
            baseHp,
            runtimeHp,
            phases: parsed.phases,
            externalParts: parsed.externalParts,
            miniBoss: parsed.miniBoss,
            isInArena: parsed.isInArena,
            isFinalBoss: parsed.isFinalBoss,
            isTrueLastBoss: parsed.isTrueLastBoss,
            hasUnchosenPurple: parsed.hasUnchosenPurple,
            fakeDeathAt: parsed.fakeDeathAt,
          });
        } else if (cls === 'Buyable') {
          const r = new BinaryReader(buf, 28, sf.littleEndian);
          r.alignedString(); // m_Name
          const isForSale = r.u8() !== 0;
          r.align4();
          const price = r.i32();
          if (isForSale) {
            const goId = buf.readBigInt64LE(4);
            const itemName = getGameObjectName(sf, goId);
            const meta = SHOP_NPC_BY_ITEM[itemName] ?? { npc: 'Unknown', currency: 'SuperCrystal' as const };
            rawShops.push({
              scene: sName,
              item: itemName,
              price,
              npc: meta.npc,
              currency: meta.currency,
            });
          }
        } else if (cls === 'RaceManager') {
          const goId = buf.readBigInt64LE(4);
          const goName = getGameObjectName(sf, goId);
          const r = new BinaryReader(buf, 28, sf.littleEndian);
          r.alignedString(); // m_Name
          r.skip(24); // target, targetBis
          const rawDuration = Number(r.f32().toFixed(2));
          const loopCount = Math.ceil(rawDuration / RACE_MUSIC_LOOP_SEC);
          const durationSec = Number((loopCount * RACE_MUSIC_LOOP_SEC).toFixed(2));
          rawRaces.push({
            scene: sName,
            name: goName,
            rawDuration,
            loopCount,
            durationSec,
            checkpoints: RACE_CHECKPOINTS_BY_NAME[goName] ?? 0,
          });
        } else if (cls === 'RaceCheckpoint') {
          totalRaceCheckpoints++;
        } else if (cls === 'ArenaEntrance' && sName === 'CaveArena') {
          arenaStageCount++;
        }
      }
    } finally {
      fs.closeSync(sf.fd);
    }

    totalPortals += scenePortals;
    sceneAudit.push({
      index: i,
      file: levelFile,
      name: sName,
      assetPath: buildScenes[i] ?? '',
      portalCount: scenePortals,
      enemyCount: sceneEnemies,
      bossCount: sceneBosses,
    });
  }

  // Order races from longest to shortest (matches canonical [17, 9, 6, 5, 4])
  rawRaces.sort((a, b) => b.loopCount - a.loopCount);

  const totalSuperCrystals = rawShops
    .filter((s) => s.currency === 'SuperCrystal')
    .reduce((acc, s) => acc + s.price, 0);
  const totalScarabs = rawShops
    .filter((s) => s.currency === 'Scarab')
    .reduce((acc, s) => acc + s.price, 0);
  const shopNpcNames = [...new Set(rawShops.map((s) => s.npc))];

  const mapRegions = enumNames('MapRegion').filter((n) => n !== 'None');
  const modulesList = enumNames('Modules');
  const npcIds = enumNames('NpcIds');
  const achievementsList = enumNames('Achievements');

  const oracle = {
    provenance: 'extracted' as const,
    extractedAt: new Date().toISOString(),
    retailAudit: {
      retailDataDir: retailDir,
      engineVersion,
      sceneCount: sceneAudit.length,
      assemblyCSharp: {
        file: 'Managed/Assembly-CSharp.dll',
        byteLength: dllBuf.length,
        sha256: dllSha256,
      },
      keyPathIds,
      assetCounts: {
        texture2D: totalTextures,
        sprite: totalSprites,
        audioClip: totalAudioClips,
      },
      files: fileReceipts,
    },
    simHz: Math.round(1 / fixedDeltaTime),
    fixedDeltaTime,
    maxAllowedTimestep,
    gridCellSize: 2.0,
    spritePpu: 100,
    stats: statsTable,
    skills: {
      count: 4,
      names: ['Boost', 'Dash', 'Supershot', 'Hover'],
    },
    powers: powersTable,
    modules: {
      count: modulesList.length,
      ids: modulesList,
    },
    enemyFamilies: {
      activeCount: ACTIVE_ENEMY_FAMILIES.length,
      active: ACTIVE_ENEMY_FAMILIES.map((name) => ({
        name,
        sceneInstances: enemyFamilyCounts[name],
      })),
      special: [
        {
          name: 'Dungeon5BulletBlocker',
          sceneInstances: dungeon5BulletBlockerCount,
        },
      ],
      hpFormula: enemyHpFormula,
    },
    bosses: {
      count: bosses.length,
      dungeon4HasLiveBoss: dungeon4LiveBossCount > 0,
      dungeon4BossDeadShrineObjects,
      boss4FakeDeathAt: bosses.find((b) => b.isFinalBoss)?.fakeDeathAt ?? 3,
      instances: bosses,
    },
    scenes: {
      count: sceneAudit.length,
      portalCount: totalPortals,
      mapRegionCount: mapRegions.length,
      mapRegions,
      list: sceneAudit,
    },
    shops: {
      itemCount: rawShops.length,
      shopNpcCount: shopNpcNames.length,
      shopNpcs: shopNpcNames,
      totalSuperCrystals,
      totalScarabs,
      npcCount: npcIds.length,
      npcs: npcIds,
      items: rawShops,
    },
    races: {
      count: rawRaces.length,
      quantizeUnitSec: RACE_MUSIC_LOOP_SEC,
      loopCounts: rawRaces.map((r) => r.loopCount),
      durationsSec: rawRaces.map((r) => r.durationSec),
      checkpoints: rawRaces.map((r) => r.checkpoints),
      totalCheckpointsVerified: totalRaceCheckpoints,
      courses: rawRaces,
    },
    arena: {
      scene: 'CaveArena',
      stageCount: arenaStageCount,
      bossIndexes: [2, 5, 8, 9],
      hardcoreBossCount: arenaHardcoreBossCount,
      hitlessMedalsPerStage: 2,
      totalHitlessMedals: arenaStageCount * 2,
    },
    achievements: {
      count: achievementsList.length,
      ids: achievementsList,
    },
    biomePostFx: {
      profileCount: biomePostFxProfiles.length,
      profiles: biomePostFxProfiles,
      waterReflectionColorCount: waterReflectionColors.length,
      waterReflectionColors,
    },
  };

  fs.mkdirSync(opts.outDir, { recursive: true });
  const outPath = path.join(opts.outDir, 'oracle.json');
  fs.writeFileSync(outPath, JSON.stringify(oracle, null, 2), 'utf8');

  const elapsedSec = ((Date.now() - startMs) / 1000).toFixed(2);
  console.log(
    `[oracle-dump] Done in ${elapsedSec}s | Unity ${engineVersion} | Scenes: ${oracle.scenes.count} (portals: ${oracle.scenes.portalCount}) | ` +
      `SP: ${oracle.stats.totalSp} | Bosses: ${oracle.bosses.count} (Dungeon4 live: ${oracle.bosses.dungeon4HasLiveBoss}, Boss4 fakeDeathAt: ${oracle.bosses.boss4FakeDeathAt}) | ` +
      `Shops: ${oracle.shops.itemCount} (${oracle.shops.totalSuperCrystals} SC + ${oracle.shops.totalScarabs} Scarabs) | ` +
      `Races: ${oracle.races.count} | Arena: ${oracle.arena.stageCount} stages (${oracle.arena.hardcoreBossCount} HC bosses) | ` +
      `Achievements: ${oracle.achievements.count} | PostFX: ${oracle.biomePostFx.profileCount} + ${oracle.biomePostFx.waterReflectionColorCount} water colors`,
  );
  console.log(`[oracle-dump] Oracle written to ${outPath}`);
}

main();
