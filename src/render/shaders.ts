/**
 * WebGL2 GLSL ES 3.00 Shaders & Color Grading Utilities
 * Krunked Minishoot Adventures — Multi-Pass Storybook Gouache Diorama Pipeline
 */

import {
  INK_OUTLINE_HEX,
  type BiomePostFxProfile,
  type ColorBlindMode,
  type HexColor,
} from '../contracts';

export interface RgbTuple {
  r: number;
  g: number;
  b: number;
}

const HEX_COLOR_CACHE = new Map<string, RgbTuple>();

/** Parse #RGB or #RRGGBB hex string into normalized [0..1] RGB (cached, zero per-frame allocs). */
export function hexToRgb(hex: HexColor): RgbTuple {
  const cached = HEX_COLOR_CACHE.get(hex);
  if (cached) return cached;

  let clean = hex.trim();
  if (clean.startsWith('#')) clean = clean.slice(1);
  let r = 1;
  let g = 1;
  let b = 1;
  if (clean.length === 3) {
    r = parseInt(clean[0] + clean[0], 16) / 255;
    g = parseInt(clean[1] + clean[1], 16) / 255;
    b = parseInt(clean[2] + clean[2], 16) / 255;
  } else if (clean.length >= 6) {
    r = parseInt(clean.slice(0, 2), 16) / 255;
    g = parseInt(clean.slice(2, 4), 16) / 255;
    b = parseInt(clean.slice(4, 6), 16) / 255;
  }
  const tuple: RgbTuple = {
    r: Number.isFinite(r) ? r : 1,
    g: Number.isFinite(g) ? g : 1,
    b: Number.isFinite(b) ? b : 1,
  };
  HEX_COLOR_CACHE.set(hex, tuple);
  return tuple;
}

export function colorBlindModeToInt(mode: ColorBlindMode): number {
  switch (mode) {
    case 'protanopia':
      return 1;
    case 'deuteranopia':
      return 2;
    case 'tritanopia':
      return 3;
    case 'high_contrast':
      return 4;
    case 'none':
    default:
      return 0;
  }
}

export function isDungeonLikeBiome(biome: string): boolean {
  return (
    biome === 'Dungeon' ||
    biome === 'Cave' ||
    biome === 'Void' ||
    biome === 'Sewer' ||
    biome === 'Abyss' ||
    biome === 'Primordial' ||
    biome === 'JunkyardCave' ||
    biome === 'BeachCave' ||
    biome === 'SwampCave' ||
    biome === 'CaveRace' ||
    biome === 'Cemetery' ||
    biome === 'Arena'
  );
}

export const DEFAULT_FALLBACK_BIOME_PROFILE: BiomePostFxProfile = {
  biome: 'Overworld',
  tint: '#fff6e8',
  ambientLight: '#fff4df',
  ambientIntensity: 0.95,
  bloomThreshold: 0.78,
  bloomIntensity: 0.22,
  saturation: 0,
  contrast: 0,
  vignette: 0.24,
  fogDensity: 0.04,
  waterType: 'Normal',
  groundPalette: ['#9ac767', '#84b857', '#74a84c', '#a9d072'],
  cliffBands: ['#d6cf8e', '#a8915c', '#745238', INK_OUTLINE_HEX],
  outlineColor: INK_OUTLINE_HEX,
  musicClip: 'Overworld',
};

// ============================================================================
// Shader Compilation Helpers
// ============================================================================

export function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
  label: string,
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error(`[Render] Failed to create shader object (${label})`);
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? 'Unknown compile error';
    gl.deleteShader(shader);
    throw new Error(`[Render] Shader compile failed (${label}): ${log}`);
  }
  return shader;
}

export function createProgram(
  gl: WebGL2RenderingContext,
  vertSrc: string,
  fragSrc: string,
  label: string,
): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc, `${label}.vert`);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc, `${label}.frag`);
  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    throw new Error(`[Render] Failed to create WebGLProgram (${label})`);
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) ?? 'Unknown link error';
    gl.deleteProgram(prog);
    throw new Error(`[Render] Program link failed (${label}): ${log}`);
  }
  return prog;
}

// ============================================================================
// 1. Fullscreen Quad Vertex Shader (shared by Terrain, Bloom, Blur, Composite)
// ============================================================================

export const FULLSCREEN_VERT = `#version 300 es
precision highp float;

out vec2 vUv;

void main() {
  // Fullscreen triangle covering [-1, 1] without VBO allocations
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

// ============================================================================
// 2. Pass 0: Gouache Painterly Terrain Shader
// ============================================================================

export const TERRAIN_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uCamPos;
uniform vec2 uHalfView;
uniform float uShakeAngle;
uniform float uTime;
uniform float uCellSize;
uniform vec3 uGround0;
uniform vec3 uGround1;
uniform vec3 uGround2;
uniform vec3 uGround3;
uniform vec3 uOutlineColor;
uniform vec4 uSceneBounds; // x, y, w, h

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += amp * noise2(p);
    p = rot * p * 2.04 + vec2(11.3, 7.1);
    amp *= 0.5;
  }
  return v;
}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec2 viewPt = ndc * uHalfView;
  float ca = cos(uShakeAngle);
  float sa = sin(uShakeAngle);
  vec2 worldPos = uCamPos + vec2(
    viewPt.x * ca - viewPt.y * sa,
    viewPt.x * sa + viewPt.y * ca
  );

  // Soft painterly gouache macro pigment patches
  float macroPatch = fbm(worldPos * 0.14);
  float midPatch = fbm(worldPos * 0.42 + vec2(4.7, -3.2));
  // Subtle directional bristle brush texture (sunlit upper-left to lower-right)
  float brush = noise2(vec2(worldPos.x * 2.2 + worldPos.y * 0.8, worldPos.y * 5.2 - worldPos.x * 0.6));
  float paperGrain = noise2(worldPos * 8.5) * 0.045 - 0.0225;

  // Blend 4-color storybook biome ground palette smoothly
  vec3 col = mix(uGround1, uGround0, smoothstep(0.28, 0.72, macroPatch));
  col = mix(col, uGround2, smoothstep(0.55, 0.86, midPatch) * 0.55);
  col = mix(col, uGround3, smoothstep(0.60, 0.88, brush * macroPatch) * 0.45);

  // Subtle organic diorama stepping-stone / meadow tuft cadence aligned to cell grid
  float invCell = 1.0 / max(1.0, uCellSize);
  vec2 cellUv = fract(worldPos * invCell);
  vec2 cellId = floor(worldPos * invCell);
  float cellRand = hash21(cellId);

  // Soft painterly meadow blades / pebbles inside selected tiles (never blocky grid lines)
  vec2 tuftCenter = vec2(0.25 + 0.5 * hash21(cellId + 3.1), 0.25 + 0.5 * hash21(cellId + 9.7));
  float distTuft = length(cellUv - tuftCenter);
  float tuftMask = smoothstep(0.24, 0.05, distTuft) * step(0.58, cellRand);
  col = mix(col, mix(uGround0, uGround3, 0.45) * 1.05, tuftMask * 0.22);

  // Subtle dappled canopy/cloud sunlight waves
  float sunDapple = smoothstep(0.45, 0.85, noise2(worldPos * 0.08 + vec2(uTime * 0.015, -uTime * 0.01)));
  col *= 0.94 + sunDapple * 0.10;
  col += paperGrain;

  // Softly darken outside scene playable bounds to frame the diorama cleanly
  vec2 bMin = uSceneBounds.xy;
  vec2 bMax = uSceneBounds.xy + uSceneBounds.zw;
  vec2 outDist = max(max(bMin - worldPos, worldPos - bMax), vec2(0.0));
  float outside = length(outDist);
  float edgeFade = smoothstep(0.0, 5.5, outside);
  col = mix(col, mix(uGround2 * 0.45, uOutlineColor, 0.55), edgeFade * 0.78);

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

// ============================================================================
// 3. Pass 1: Animated 5-Color Translucent Gouache Water Shader
// ============================================================================

export const WATER_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;      // World position
layout(location = 1) in vec2 aLocal;    // [-1, 1] inside water rect
layout(location = 2) in vec2 aHalfSize; // Half-width, half-height in world units
layout(location = 3) in float aDeep;    // 0.0 = Water, 1.0 = WaterDeep

uniform mat4 uViewProj;

out vec2 vWorldPos;
out vec2 vLocal;
out vec2 vHalfSize;
out float vDeep;

void main() {
  vWorldPos = aPos;
  vLocal = aLocal;
  vHalfSize = aHalfSize;
  vDeep = aDeep;
  gl_Position = uViewProj * vec4(aPos, 0.0, 1.0);
}
`;

export const WATER_FRAG = `#version 300 es
precision highp float;

in vec2 vWorldPos;
in vec2 vLocal;
in vec2 vHalfSize;
in float vDeep;

out vec4 fragColor;

uniform float uTime;
uniform vec3 uBaseColor;
uniform vec3 uDeepColor;
uniform vec3 uReflectionColor;
uniform vec3 uFoamColor;
uniform float uReflectionAlpha;
uniform vec3 uOutlineColor;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 19.19);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
  vec2 p = vLocal * vHalfSize;
  float cornerR = min(0.65, min(vHalfSize.x, vHalfSize.y) * 0.45);
  float distEdge = sdRoundedBox(p, vHalfSize, cornerR);

  // Subtle organic coastline ripple along edge
  float edgeWave = (noise2(vWorldPos * 1.4 + vec2(uTime * 0.28, -uTime * 0.22)) - 0.5) * 0.14;
  float d = distEdge + edgeWave;

  float aa = max(fwidth(d), 0.025);
  float insideMask = 1.0 - smoothstep(-aa, aa, d);
  if (insideMask <= 0.002) discard;

  float depthIn = max(0.0, -d);

  // Depth gradient: shallow translucent edge -> deeper saturated center
  float deepFactor = smoothstep(0.15, 2.2, depthIn);
  deepFactor = mix(deepFactor * 0.72, 0.55 + deepFactor * 0.45, vDeep);
  vec3 waterCol = mix(uBaseColor, uDeepColor, clamp(deepFactor, 0.0, 1.0));

  // Dual-layer animated storybook caustics & shimmering water ripples
  vec2 wp1 = vWorldPos * 0.72 + vec2(uTime * 0.34, uTime * 0.19);
  vec2 wp2 = vWorldPos * 1.08 + vec2(-uTime * 0.26, uTime * 0.31);
  float n1 = noise2(wp1);
  float n2 = noise2(wp2);
  float caustic = smoothstep(0.54, 0.86, 1.0 - abs(n1 - n2) * 2.1);
  float shimmerWave = sin(vWorldPos.x * 2.1 + vWorldPos.y * 1.3 + uTime * 1.7) * 0.5 + 0.5;
  float sparkle = smoothstep(0.76, 0.96, n1 * 0.6 + shimmerWave * 0.4);

  // Apply canonical reflection tint at reflectionAlpha (~0.502)
  waterCol = mix(waterCol, uReflectionColor, caustic * uReflectionAlpha * 0.85);
  waterCol = mix(waterCol, uFoamColor, sparkle * 0.24 * (1.0 - vDeep * 0.35));

  // Concentric shoreline ripple bands + bright foam contour
  float shoreRipple = sin(depthIn * 9.5 - uTime * 2.6 + n1 * 3.0) * 0.5 + 0.5;
  float outerFoam = smoothstep(0.32, 0.04, depthIn) * (0.72 + 0.28 * shoreRipple);
  float innerFoamBand = smoothstep(0.58, 0.42, abs(depthIn - 0.52)) * smoothstep(0.45, 0.85, shoreRipple) * 0.45;
  waterCol = mix(waterCol, uFoamColor, clamp(outerFoam * 0.88 + innerFoamBand, 0.0, 0.95));

  // Warm espresso bank rim where water meets earth
  float bankRim = smoothstep(0.11, 0.0, depthIn);
  waterCol = mix(waterCol, uOutlineColor, bankRim * 0.65);

  float alpha = insideMask * mix(0.88, 0.97, clamp(depthIn * 1.6 + vDeep * 0.3, 0.0, 1.0));
  fragColor = vec4(waterCol, alpha);
}
`;

// ============================================================================
// 4. Pass 2: 4-Band Terraced Gouache Cliffs, Bridges, Walls, Portals, Holes
// ============================================================================

export const CLIFF_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;      // World position
layout(location = 1) in vec2 aLocal;    // [-1, 1] local coordinates
layout(location = 2) in vec2 aHalfSize; // Half-width, half-height in world units
layout(location = 3) in float aElev;    // 1..4 elevation / param
layout(location = 4) in float aKind;    // 0=Cliff, 1=Wall, 2=WallLow, 3=Hole, 4=Bridge, 5=CrystalWall, 6=BossDoor, 7=Hazard, 8=Springboard, 9=TileShadow

uniform mat4 uViewProj;

out vec2 vWorldPos;
out vec2 vLocal;
out vec2 vHalfSize;
out float vElev;
out float vKind;

void main() {
  vWorldPos = aPos;
  vLocal = aLocal;
  vHalfSize = aHalfSize;
  vElev = aElev;
  vKind = aKind;
  gl_Position = uViewProj * vec4(aPos, 0.0, 1.0);
}
`;

export const CLIFF_FRAG = `#version 300 es
precision highp float;

in vec2 vWorldPos;
in vec2 vLocal;
in vec2 vHalfSize;
in float vElev;
in float vKind;

out vec4 fragColor;

uniform float uTime;
uniform vec3 uBand0;       // Sunlit top rim
uniform vec3 uBand1;       // Warm mid grass/stone plateau
uniform vec3 uBand2;       // Shaded rock slope
uniform vec3 uBand3;       // Deep #270804 grounded base skirt
uniform vec3 uOutlineColor;
uniform vec3 uTileShadowColor;
uniform float uTileShadowAlpha;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
  vec2 p = vLocal * vHalfSize;
  float minHalf = min(vHalfSize.x, vHalfSize.y);
  int kind = int(vKind + 0.5);

  // Soft angled tile cast shadow
  if (kind == 9) {
    float r = min(0.55, minHalf * 0.45);
    float d = sdRoundedBox(p, vHalfSize * 0.96, r);
    float shadow = 1.0 - smoothstep(-0.22, 0.22, d);
    if (shadow <= 0.002) discard;
    fragColor = vec4(uTileShadowColor, shadow * uTileShadowAlpha);
    return;
  }

  float grain = (noise2(vWorldPos * 3.8) - 0.5) * 0.08;
  float inkWobble = (noise2(vWorldPos * 4.5) - 0.5) * 0.032;

  // Hole / Abyss Chasm (kind == 3)
  if (kind == 3) {
    float r = min(0.55, minHalf * 0.45);
    float d = sdRoundedBox(p, vHalfSize, r) + inkWobble;
    float aa = max(fwidth(d), 0.025);
    float mask = 1.0 - smoothstep(-aa, aa, d);
    if (mask <= 0.002) discard;
    float depthIn = max(0.0, -d);
    vec3 abyssDeep = vec3(0.06, 0.025, 0.05);
    vec3 col = mix(uBand2 * 0.65, abyssDeep, smoothstep(0.08, 0.72, depthIn));
    float rim = smoothstep(0.11, 0.0, depthIn);
    col = mix(col, uOutlineColor, rim * 0.9);
    fragColor = vec4(col + grain * 0.3, mask);
    return;
  }

  // Wooden Plank Bridge (kind == 4)
  if (kind == 4) {
    float r = min(0.22, minHalf * 0.25);
    float d = sdRoundedBox(p, vHalfSize, r) + inkWobble * 0.5;
    float aa = max(fwidth(d), 0.02);
    float mask = 1.0 - smoothstep(-aa, aa, d);
    if (mask <= 0.002) discard;
    float depthIn = max(0.0, -d);
    // Determine plank orientation along longer axis
    bool horiz = vHalfSize.x >= vHalfSize.y;
    float along = horiz ? vWorldPos.x : vWorldPos.y;
    float across = horiz ? abs(p.y) / max(0.001, vHalfSize.y) : abs(p.x) / max(0.001, vHalfSize.x);
    float plankIdx = floor(along * 2.2);
    float plankFrac = fract(along * 2.2);
    float plankVar = hash21(vec2(plankIdx, 7.3)) * 0.14 - 0.07;
    vec3 woodLight = vec3(0.76, 0.56, 0.35) + plankVar;
    vec3 woodDark = vec3(0.52, 0.35, 0.21) + plankVar;
    vec3 col = mix(woodLight, woodDark, smoothstep(0.6, 1.0, across) * 0.45);
    // Plank seam ink line
    float seam = smoothstep(0.08, 0.015, min(plankFrac, 1.0 - plankFrac));
    col = mix(col, uOutlineColor, seam * 0.68);
    // Side wooden guard rails
    float rail = smoothstep(0.76, 0.86, across);
    col = mix(col, vec3(0.84, 0.65, 0.41), rail * 0.55);
    // Crisp espresso outer ink border
    float outline = smoothstep(0.11, 0.02, depthIn);
    col = mix(col, uOutlineColor, outline);
    fragColor = vec4(col + grain * 0.5, mask);
    return;
  }

  // Crystal Wall (kind == 5) — smooth angular crystalline facets (zero blocky pixel grid!)
  if (kind == 5) {
    float r = min(0.45, minHalf * 0.45);
    float d = sdRoundedBox(p, vHalfSize, r) + inkWobble * 0.75;
    float aa = max(fwidth(d), 0.02);
    float mask = 1.0 - smoothstep(-aa, aa, d);
    if (mask <= 0.002) discard;
    float depthIn = max(0.0, -d);

    // Smooth angular crystal planes via rotated triangular/diamond folds
    vec2 cp = p * 0.95;
    float planeA = abs(sin(cp.x * 1.45 + cp.y * 0.95));
    float planeB = abs(cos(cp.x * 0.85 - cp.y * 1.55));
    float ridge = smoothstep(0.18, 0.88, max(planeA * 0.75 + planeB * 0.35, 1.0 - abs(planeA - planeB)));
    float innerCore = smoothstep(0.08, minHalf * 0.82, depthIn);
    float bevel = smoothstep(0.12, 0.52, depthIn) * (1.0 - smoothstep(0.55, 1.15, depthIn));
    float diagSpec = smoothstep(0.68, 0.96, dot(normalize(vLocal + vec2(0.001)), normalize(vec2(-0.55, 0.84))) * 0.5 + 0.5);
    float pulse = 0.92 + 0.08 * sin(uTime * 3.0 + vWorldPos.x * 0.6 + vWorldPos.y * 0.4);

    vec3 crysDeep = vec3(0.12, 0.40, 0.56);
    vec3 crysMid = vec3(0.24, 0.78, 0.88);
    vec3 crysHi = vec3(0.84, 0.99, 1.0);
    vec3 col = mix(crysDeep, crysMid, clamp(ridge * 0.65 + innerCore * 0.45, 0.0, 1.0));
    col = mix(col, crysHi, clamp(bevel * 0.45 + diagSpec * ridge * 0.52, 0.0, 0.85)) * pulse;
    // Crisp crystalline ridge glint + painterly gouache grain
    float glint = smoothstep(0.86, 0.98, planeA * planeB + diagSpec * 0.35);
    col += vec3(0.28, 0.36, 0.38) * glint;
    col += grain * 0.35;
    // Crisp warm espresso ink outline
    float outline = smoothstep(0.13, 0.025, depthIn);
    col = mix(col, uOutlineColor, outline);
    fragColor = vec4(col, mask);
    return;
  }

  // Boss Door (kind == 6)
  if (kind == 6) {
    float r = min(0.32, minHalf * 0.3);
    float d = sdRoundedBox(p, vHalfSize, r) + inkWobble * 0.4;
    float aa = max(fwidth(d), 0.02);
    float mask = 1.0 - smoothstep(-aa, aa, d);
    if (mask <= 0.002) discard;
    float depthIn = max(0.0, -d);
    vec3 doorMetal = vec3(0.34, 0.24, 0.32);
    vec3 doorGold = vec3(0.92, 0.74, 0.34);
    vec3 col = mix(doorMetal, doorMetal * 1.35, vLocal.y * 0.4 + 0.5);
    // Vertical ornate bars & central glowing rune medallion
    float bar = smoothstep(0.18, 0.06, abs(fract(vLocal.x * 2.5) - 0.5));
    col = mix(col, doorGold * 0.75, bar * 0.45);
    float emblemDist = length(vLocal * vec2(1.0, vHalfSize.y / max(0.01, vHalfSize.x)));
    float ring = smoothstep(0.08, 0.02, abs(emblemDist - 0.36));
    float core = smoothstep(0.22, 0.05, emblemDist);
    float pulse = 0.75 + 0.25 * sin(uTime * 4.0);
    col = mix(col, doorGold, ring * 0.9);
    col = mix(col, vec3(1.0, 0.52, 0.32) * pulse, core * 0.9);
    float outline = smoothstep(0.13, 0.02, depthIn);
    col = mix(col, uOutlineColor, outline);
    fragColor = vec4(col, mask);
    return;
  }

  // Hazard Floor (kind == 7)
  if (kind == 7) {
    float r = min(0.35, minHalf * 0.35);
    float d = sdRoundedBox(p, vHalfSize, r) + inkWobble;
    float aa = max(fwidth(d), 0.02);
    float mask = 1.0 - smoothstep(-aa, aa, d);
    if (mask <= 0.002) discard;
    float depthIn = max(0.0, -d);
    float pulse = 0.5 + 0.5 * sin(uTime * 4.5 + length(vWorldPos) * 1.4);
    vec3 col = mix(vec3(0.62, 0.14, 0.16), vec3(0.96, 0.42, 0.18), pulse * 0.75);
    float stripe = smoothstep(0.35, 0.65, sin((vWorldPos.x + vWorldPos.y) * 5.0) * 0.5 + 0.5);
    col = mix(col, vec3(0.35, 0.08, 0.12), stripe * 0.35);
    float outline = smoothstep(0.11, 0.02, depthIn);
    col = mix(col, uOutlineColor, outline);
    fragColor = vec4(col, mask);
    return;
  }

  // Springboard Pad (kind == 8)
  if (kind == 8) {
    float r = minHalf * 0.92;
    float d = length(p) - r;
    float aa = max(fwidth(d), 0.02);
    float mask = 1.0 - smoothstep(-aa, aa, d);
    if (mask <= 0.002) discard;
    float depthIn = max(0.0, -d);
    float pulse = 0.5 + 0.5 * sin(uTime * 6.0);
    vec3 padRing = vec3(0.92, 0.72, 0.34);
    vec3 padGlow = mix(vec3(0.14, 0.76, 0.72), vec3(0.55, 0.96, 0.94), pulse);
    vec3 col = mix(padGlow, padRing, smoothstep(r * 0.52, r * 0.68, length(p)));
    float innerRing = smoothstep(0.06, 0.015, abs(length(p) - r * 0.56));
    col = mix(col, uOutlineColor, innerRing * 0.8);
    float outline = smoothstep(0.11, 0.02, depthIn);
    col = mix(col, uOutlineColor, outline);
    fragColor = vec4(col, mask);
    return;
  }

  // Default: 4-Band Concentric Terraced Cliff (kind == 0), Wall (kind == 1), WallLow (kind == 2)
  float cornerR = (kind == 2) ? min(0.28, minHalf * 0.35) : min(0.58, minHalf * 0.48);
  float dBase = sdRoundedBox(p, vHalfSize, cornerR) + inkWobble;
  float aa = max(fwidth(dBase), 0.022);
  float mask = 1.0 - smoothstep(-aa, aa, dBase);
  if (mask <= 0.002) discard;

  float depthIn = max(0.0, -dBase);

  // Elevation skirt & concentric terrace geometry
  float elevNorm = clamp(vElev, 1.0, 4.0);
  float wallSkirt = (kind == 2)
    ? min(0.24, vHalfSize.y * 0.28)
    : min(0.32 + elevNorm * 0.14, vHalfSize.y * 0.62);
  float sideInset = (kind == 2)
    ? min(0.14, minHalf * 0.22)
    : min(0.18 + elevNorm * 0.04, minHalf * 0.32);

  // Top plateau sits slightly UP (+Y) from the base skirt for genuine 3D toy-diorama depth!
  vec2 topCenter = vec2(0.0, wallSkirt * 0.46);
  vec2 topHalf = max(vec2(0.12), vHalfSize - vec2(sideInset, wallSkirt * 0.54));
  float topR = max(0.08, cornerR - sideInset * 0.5);
  float dTop = sdRoundedBox(p - topCenter, topHalf, topR) + inkWobble * 0.85;

  // Vertical gouache rock striations along shaded cliff slope
  float rockStriation = noise2(vec2(vWorldPos.x * 3.4, vWorldPos.y * 1.1));
  float slopeShade = smoothstep(-vHalfSize.y, topCenter.y - topHalf.y, p.y);

  // Band 3 (deep #270804 grounded skirt) -> Band 2 (shaded rock slope)
  vec3 slopeCol = mix(uBand3, uBand2, smoothstep(0.0, 0.42, slopeShade));
  slopeCol *= 0.90 + rockStriation * 0.20;
  // Subtle cliff-face vertical facet shadow
  float facetShadow = smoothstep(0.55, 0.85, rockStriation);
  slopeCol = mix(slopeCol, uBand3, facetShadow * 0.22);

  // Band 1 (warm mid plateau) -> Band 0 (sunlit top rim)
  float topDepth = max(0.0, -dTop);
  // Top-left sunlit highlight across upper rim
  float sunRim = smoothstep(0.36, 0.02, topDepth) * (0.55 + 0.45 * clamp(vLocal.y * 0.6 - vLocal.x * 0.4 + 0.5, 0.0, 1.0));
  vec3 topCol = mix(uBand1, uBand0, sunRim * 0.88);

  // Optional concentric inner terrace ring for taller cliffs (Cliff2..Cliff4)
  if (kind == 0 && elevNorm >= 2.0 && minHalf > 0.85) {
    vec2 innerHalf = max(vec2(0.15), topHalf - vec2(0.34, 0.32));
    float dInner = sdRoundedBox(p - (topCenter + vec2(0.0, 0.1)), innerHalf, max(0.06, topR * 0.7)) + inkWobble * 0.6;
    float innerMask = 1.0 - smoothstep(-aa, aa, dInner);
    float innerLip = smoothstep(0.08, 0.01, abs(dInner));
    vec3 upperStep = mix(uBand0, uBand1, 0.38);
    topCol = mix(topCol, upperStep, innerMask * 0.65);
    topCol = mix(topCol, uOutlineColor, innerLip * 0.48);
  }

  // Slight stone wall contrast tint for WallLow vs Wall
  if (kind == 2) {
    topCol = mix(topCol, uBand0 * 0.92, 0.3);
  }

  // Combine cliff wall and upper plateau cap
  float topMask = 1.0 - smoothstep(-aa, aa, dTop);
  vec3 col = mix(slopeCol, topCol, topMask);

  // Crisp inner ink line delineating plateau rim from rock slope
  float lipLine = smoothstep(0.085, 0.015, abs(dTop));
  col = mix(col, uOutlineColor, lipLine * 0.72);

  // Crisp outer warm espresso-mahogany #270804 ink outline around entire shape
  float outlineWidth = (kind == 2) ? 0.10 : 0.125;
  float outerOutline = smoothstep(outlineWidth, outlineWidth * 0.22, depthIn);
  col = mix(col, uOutlineColor, outerOutline);

  // Painterly gouache surface grain
  col += grain * (1.0 - outerOutline);

  fragColor = vec4(clamp(col, 0.0, 1.0), mask);
}
`;

// ============================================================================
// 5. Pass 3/4/5: Dual-Texture Batched Sprite Shader
// ============================================================================

export const SPRITE_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;
layout(location = 2) in vec4 aColor;
layout(location = 3) in float aFlash;
layout(location = 4) in float aTexSlot;
layout(location = 5) in float aOutline;

uniform mat4 uViewProj;

out vec2 vUv;
out vec4 vColor;
out float vFlash;
out float vTexSlot;
out float vOutline;

void main() {
  vUv = aUv;
  vColor = aColor;
  vFlash = aFlash;
  vTexSlot = aTexSlot;
  vOutline = aOutline;
  gl_Position = uViewProj * vec4(aPos, 0.0, 1.0);
}
`;

export const SPRITE_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
in vec4 vColor;
in float vFlash;
in float vTexSlot;
in float vOutline;

out vec4 fragColor;

uniform sampler2D uTex0; // External Built-in or Custom Pack Atlas (LINEAR_MIPMAP_LINEAR)
uniform sampler2D uTex1; // Internal Procedural FX & Inked Fallback Atlas (LINEAR_MIPMAP_LINEAR)
uniform vec2 uTex0InvSize;
uniform vec3 uOutlineColor;

void main() {
  vec4 tex = (vTexSlot < 0.5) ? texture(uTex0, vUv) : texture(uTex1, vUv);

  // Optional warm #270804 ink rim reinforcement for external pack sprites
  if (vOutline > 0.5 && vTexSlot < 0.5 && tex.a < 0.72) {
    vec2 stepUv = uTex0InvSize * 1.5;
    float nA = max(
      max(texture(uTex0, vUv + vec2(stepUv.x, 0.0)).a, texture(uTex0, vUv - vec2(stepUv.x, 0.0)).a),
      max(texture(uTex0, vUv + vec2(0.0, stepUv.y)).a, texture(uTex0, vUv - vec2(0.0, stepUv.y)).a)
    );
    if (nA > 0.45) {
      float rimAlpha = smoothstep(0.35, 0.75, nA) * vColor.a;
      vec3 rimCol = mix(uOutlineColor, vec3(1.0, 0.98, 0.92), vFlash * 0.7);
      fragColor = vec4(rimCol, rimAlpha);
      return;
    }
  }

  float finalAlpha = tex.a * vColor.a;
  if (finalAlpha <= 0.004) discard;

  vec3 rgb = tex.rgb * vColor.rgb;
  // Crisp sunlit white hit-flash mix
  rgb = mix(rgb, vec3(1.0, 0.985, 0.94), clamp(vFlash, 0.0, 1.0));
  fragColor = vec4(rgb, finalAlpha);
}
`;

// ============================================================================
// 6. Pass 6B: Real-Time 2D Analytical Radial Lighting Shader
// ============================================================================

export const LIGHT_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aLocal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in float aIntensity;
layout(location = 4) in float aFalloff;

uniform mat4 uViewProj;

out vec2 vLocal;
out vec3 vColor;
out float vIntensity;
out float vFalloff;

void main() {
  vLocal = aLocal;
  vColor = aColor;
  vIntensity = aIntensity;
  vFalloff = aFalloff;
  gl_Position = uViewProj * vec4(aPos, 0.0, 1.0);
}
`;

export const LIGHT_FRAG = `#version 300 es
precision highp float;

in vec2 vLocal;
in vec3 vColor;
in float vIntensity;
in float vFalloff;

out vec4 fragColor;

void main() {
  float r = length(vLocal);
  if (r >= 1.0) discard;
  float atten = pow(clamp(1.0 - r, 0.0, 1.0), max(1.1, vFalloff));
  // Smooth warm core lift
  float core = smoothstep(0.45, 0.0, r) * 0.25;
  vec3 light = vColor * (atten + core) * vIntensity;
  fragColor = vec4(light, 1.0);
}
`;

// ============================================================================
// 7. Pass 6A: Bloom Extract + Separable 9-Tap Gaussian Blur
// ============================================================================

export const BLOOM_EXTRACT_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSceneTex;
uniform sampler2D uEmissiveTex;
uniform float uThreshold;

void main() {
  vec3 scene = texture(uSceneTex, vUv).rgb;
  vec3 emissive = texture(uEmissiveTex, vUv).rgb;

  float luma = dot(scene, vec3(0.2126, 0.7152, 0.0722));
  float knee = 0.22;
  float soft = clamp((luma - uThreshold + knee) / (2.0 * knee), 0.0, 1.0);
  soft = soft * soft * knee;
  float contrib = max(luma - uThreshold, soft) / max(luma, 0.0001);
  vec3 brightScene = scene * clamp(contrib, 0.0, 1.0);

  fragColor = vec4(brightScene * 0.75 + emissive * 1.15, 1.0);
}
`;

export const BLUR_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSourceTex;
uniform vec2 uDirection; // (1/w, 0) or (0, 1/h)

void main() {
  // 9-tap separable Gaussian using bilinear hardware linear filtering
  vec3 sum = texture(uSourceTex, vUv).rgb * 0.227027;
  sum += texture(uSourceTex, vUv + uDirection * 1.384615).rgb * 0.316216;
  sum += texture(uSourceTex, vUv - uDirection * 1.384615).rgb * 0.316216;
  sum += texture(uSourceTex, vUv + uDirection * 3.230769).rgb * 0.070270;
  sum += texture(uSourceTex, vUv - uDirection * 3.230769).rgb * 0.070270;
  fragColor = vec4(sum, 1.0);
}
`;

// ============================================================================
// 8. Pass 6C: Final Biome Post-FX + Radial Light + Bloom + Slow-Mo + ColorBlind
// ============================================================================

export const COMPOSITE_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSceneTex;
uniform sampler2D uBloomTex;
uniform sampler2D uLightTex;

uniform vec3 uTint;
uniform float uSaturation;
uniform float uContrast;
uniform float uVignette;
uniform float uFogDensity;
uniform float uBloomIntensity;
uniform float uBloomEnabled;
uniform float uRadialLightingEnabled;
uniform float uLensDistortion;
uniform float uSlowMoFactor;
uniform vec3 uFlashColor;
uniform float uFlashAlpha;
uniform int uColorBlindMode;
uniform vec3 uOutlineColor;

vec3 applyColorBlind(vec3 c, int mode) {
  if (mode == 1) {
    // Protanopia-friendly Daltonization: lift red-green separation into warm gold/blue contrast
    float l = 0.31399 * c.r + 0.63951 * c.g + 0.04650 * c.b;
    float s = 0.01775 * c.r + 0.10944 * c.g + 0.87281 * c.b;
    float redDiff = c.r - c.g;
    vec3 shifted = vec3(
      clamp(l + redDiff * 0.25, 0.0, 1.0),
      clamp(c.g + max(0.0, redDiff) * 0.22, 0.0, 1.0),
      clamp(s + abs(redDiff) * 0.42, 0.0, 1.0)
    );
    return mix(c, shifted, 0.82);
  }
  if (mode == 2) {
    // Deuteranopia-friendly Daltonization
    float redDiff = c.r - c.g;
    vec3 shifted = vec3(
      clamp(c.r + max(0.0, -redDiff) * 0.18, 0.0, 1.0),
      clamp(c.g * 0.85 + c.b * 0.15, 0.0, 1.0),
      clamp(c.b + max(0.0, redDiff) * 0.45, 0.0, 1.0)
    );
    return mix(c, shifted, 0.82);
  }
  if (mode == 3) {
    // Tritanopia-friendly Daltonization: separate blue/yellow via crimson/cyan shift
    float blueDiff = c.b - (c.r + c.g) * 0.5;
    vec3 shifted = vec3(
      clamp(c.r + max(0.0, blueDiff) * 0.35, 0.0, 1.0),
      clamp(c.g + max(0.0, -blueDiff) * 0.25, 0.0, 1.0),
      clamp(c.b * 0.72 + c.r * 0.28, 0.0, 1.0)
    );
    return mix(c, shifted, 0.82);
  }
  if (mode == 4) {
    // High-Contrast accessibility mode: crisp luminance punch & vivid readability
    float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
    vec3 sat = mix(vec3(luma), c, 1.28);
    return clamp((sat - 0.5) * 1.24 + 0.5, 0.0, 1.0);
  }
  return c;
}

void main() {
  vec2 uv = vUv;

  // Optional subtle barrel lens distortion
  if (uLensDistortion > 0.001) {
    vec2 centered = uv * 2.0 - 1.0;
    float r2 = dot(centered, centered);
    centered *= 1.0 + uLensDistortion * r2;
    uv = centered * 0.5 + 0.5;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
      fragColor = vec4(uOutlineColor * 0.4, 1.0);
      return;
    }
  }

  vec3 col = texture(uSceneTex, uv).rgb;

  // Real-time 2D Radial Lighting pass modulation
  if (uRadialLightingEnabled > 0.5) {
    vec3 light = texture(uLightTex, uv).rgb;
    // Soft shoulder so overlapping lights stay lush and warm without clipping harsh whites
    vec3 mappedLight = light / (vec3(1.0) + max(vec3(0.0), light - vec3(0.85)) * 0.55);
    col = col * mappedLight + max(vec3(0.0), light - vec3(1.0)) * 0.14;
  }

  // Additive half-res separable Gaussian bloom
  if (uBloomEnabled > 0.5) {
    vec3 bloom = texture(uBloomTex, uv).rgb;
    col += bloom * uBloomIntensity;
  }

  // Biome color tint
  col *= uTint;

  // Saturation (includes Slow-Mo -15 desaturation shift)
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, max(0.0, uSaturation));

  // Contrast
  col = (col - 0.5) * uContrast + 0.5;

  // Soft edge distance for atmospheric fog & warm storybook vignette
  vec2 vigPos = (vUv - 0.5) * 2.0;
  float edgeR = length(vigPos);

  // Subtle biome fog haze toward periphery
  if (uFogDensity > 0.001) {
    float fog = smoothstep(0.45, 1.45, edgeR) * uFogDensity * 0.65;
    vec3 fogCol = mix(uTint * 0.65, uOutlineColor * 1.4, 0.35);
    col = mix(col, fogCol, clamp(fog, 0.0, 0.5));
  }

  // Slow-Mo cool crystalline rim focus
  if (uSlowMoFactor > 0.001) {
    float slowRim = smoothstep(0.55, 1.38, edgeR) * uSlowMoFactor;
    col = mix(col, vec3(0.32, 0.76, 0.94), slowRim * 0.24);
  }

  // Storybook warm espresso vignette
  float vig = smoothstep(0.58, 1.42, edgeR) * clamp(uVignette + uSlowMoFactor * 0.14, 0.0, 0.85);
  col = mix(col, uOutlineColor * 0.45, vig);

  // Screen impact / level-up / bomb flash
  if (uFlashAlpha > 0.001) {
    col = mix(col, uFlashColor, clamp(uFlashAlpha, 0.0, 0.85));
  }

  // ColorBlind accessibility transform
  col = applyColorBlind(clamp(col, 0.0, 1.0), uColorBlindMode);

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
