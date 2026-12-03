/**
 * Fixed-Capacity Pooled Particles, Ground Decals, Water Wakes & Floating Texts
 * ZERO per-frame allocations: all pools are pre-allocated once at construction.
 */

import {
  type PickupKind,
  type PlayerEmissionKind,
  type SimEvent,
} from '../contracts';

export const MAX_PARTICLES = 1024 as const;
export const MAX_DECALS = 256 as const;
export const MAX_FLOATING_TEXTS = 64 as const;

export type ParticleShapeKind =
  | 'soft'
  | 'puff'
  | 'spark'
  | 'ring'
  | 'shard'
  | 'wake'
  | 'star'
  | 'trail';

export type DecalKind = 'scorch' | 'crater' | 'crystal_dust' | 'dash_ring' | 'ink_splat';

export interface ParticleSlot {
  active: boolean;
  kind: ParticleShapeKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  drag: number;
  size: number;
  endSize: number;
  rotation: number;
  vRot: number;
  age: number;
  maxAge: number;
  r: number;
  g: number;
  b: number;
  a: number;
  additive: boolean;
  emissive: boolean;
}

export interface DecalSlot {
  active: boolean;
  kind: DecalKind;
  x: number;
  y: number;
  size: number;
  rotation: number;
  age: number;
  maxAge: number;
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface FloatingTextSlot {
  active: boolean;
  text: string;
  x: number;
  y: number;
  vy: number;
  age: number;
  maxAge: number;
  scale: number;
  r: number;
  g: number;
  b: number;
  crit: boolean;
}

export class ParticlesAndDecals {
  public readonly particles: ParticleSlot[];
  public readonly decals: DecalSlot[];
  public readonly floatingTexts: FloatingTextSlot[];

  public activeParticleCount = 0;
  public activeDecalCount = 0;
  public activeTextCount = 0;

  // Screen flash state (consumed by post-FX pass when settings.screenFlash === true)
  public flashR = 1;
  public flashG = 0.96;
  public flashB = 0.88;
  public flashAlpha = 0;
  private flashDecay = 4.0;

  private particleCursor = 0;
  private decalCursor = 0;
  private textCursor = 0;
  private rng = 0x9e3779b9;

  constructor() {
    this.particles = new Array<ParticleSlot>(MAX_PARTICLES);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i] = {
        active: false,
        kind: 'soft',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        drag: 3.0,
        size: 0.3,
        endSize: 0.05,
        rotation: 0,
        vRot: 0,
        age: 0,
        maxAge: 0.5,
        r: 1,
        g: 1,
        b: 1,
        a: 1,
        additive: false,
        emissive: false,
      };
    }

    this.decals = new Array<DecalSlot>(MAX_DECALS);
    for (let i = 0; i < MAX_DECALS; i++) {
      this.decals[i] = {
        active: false,
        kind: 'scorch',
        x: 0,
        y: 0,
        size: 1.0,
        rotation: 0,
        age: 0,
        maxAge: 10.0,
        r: 0.16,
        g: 0.05,
        b: 0.03,
        a: 0.35,
      };
    }

    this.floatingTexts = new Array<FloatingTextSlot>(MAX_FLOATING_TEXTS);
    for (let i = 0; i < MAX_FLOATING_TEXTS; i++) {
      this.floatingTexts[i] = {
        active: false,
        text: '',
        x: 0,
        y: 0,
        vy: 1.5,
        age: 0,
        maxAge: 0.75,
        scale: 1,
        r: 1,
        g: 1,
        b: 1,
        crit: false,
      };
    }
  }

  private rand(): number {
    // Fast xorshift32 visual-only PRNG
    let x = this.rng | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rng = x;
    return ((x >>> 0) & 0x7fffffff) / 0x80000000;
  }

  private randRange(min: number, max: number): number {
    return min + (max - min) * this.rand();
  }

  public clearAll(): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i].active = false;
    }
    for (let i = 0; i < MAX_DECALS; i++) {
      this.decals[i].active = false;
    }
    for (let i = 0; i < MAX_FLOATING_TEXTS; i++) {
      this.floatingTexts[i].active = false;
    }
    this.activeParticleCount = 0;
    this.activeDecalCount = 0;
    this.activeTextCount = 0;
    this.flashAlpha = 0;
  }

  public triggerFlash(r: number, g: number, b: number, alpha: number, decay = 4.2): void {
    if (alpha >= this.flashAlpha * 0.8) {
      this.flashR = r;
      this.flashG = g;
      this.flashB = b;
      this.flashAlpha = Math.min(0.85, alpha);
      this.flashDecay = decay;
    }
  }

  public spawnParticle(
    kind: ParticleShapeKind,
    x: number,
    y: number,
    vx: number,
    vy: number,
    drag: number,
    size: number,
    endSize: number,
    maxAge: number,
    r: number,
    g: number,
    b: number,
    a: number,
    additive: boolean,
    emissive: boolean,
    rotation = 0,
    vRot = 0,
  ): void {
    // Prefer an inactive slot near cursor; overwrite oldest if saturated
    let idx = this.particleCursor;
    for (let probe = 0; probe < 12; probe++) {
      const candidate = (this.particleCursor + probe) % MAX_PARTICLES;
      if (!this.particles[candidate].active) {
        idx = candidate;
        break;
      }
    }
    this.particleCursor = (idx + 1) % MAX_PARTICLES;

    const p = this.particles[idx];
    p.active = true;
    p.kind = kind;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.drag = drag;
    p.size = size;
    p.endSize = endSize;
    p.rotation = rotation;
    p.vRot = vRot;
    p.age = 0;
    p.maxAge = maxAge > 0.01 ? maxAge : 0.01;
    p.r = r;
    p.g = g;
    p.b = b;
    p.a = a;
    p.additive = additive;
    p.emissive = emissive;
  }

  public spawnDecal(
    kind: DecalKind,
    x: number,
    y: number,
    size: number,
    maxAge: number,
    r: number,
    g: number,
    b: number,
    a: number,
    rotation = 0,
  ): void {
    const idx = this.decalCursor;
    this.decalCursor = (idx + 1) % MAX_DECALS;
    const d = this.decals[idx];
    d.active = true;
    d.kind = kind;
    d.x = x;
    d.y = y;
    d.size = size;
    d.rotation = rotation;
    d.age = 0;
    d.maxAge = maxAge > 0.1 ? maxAge : 0.1;
    d.r = r;
    d.g = g;
    d.b = b;
    d.a = a;
  }

  public spawnFloatingText(
    text: string,
    x: number,
    y: number,
    r: number,
    g: number,
    b: number,
    scale = 1.0,
    crit = false,
    maxAge = 0.78,
  ): void {
    const idx = this.textCursor;
    this.textCursor = (idx + 1) % MAX_FLOATING_TEXTS;
    const t = this.floatingTexts[idx];
    t.active = true;
    t.text = text;
    t.x = x;
    t.y = y;
    t.vy = crit ? 2.4 : 1.55;
    t.age = 0;
    t.maxAge = maxAge;
    t.scale = scale;
    t.r = r;
    t.g = g;
    t.b = b;
    t.crit = crit;
  }

  public update(dt: number): void {
    const clampedDt = dt > 0.05 ? 0.05 : dt > 0 ? dt : 0;
    if (clampedDt <= 0) return;

    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - this.flashDecay * clampedDt);
    }

    let pCount = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.age += clampedDt;
      if (p.age >= p.maxAge) {
        p.active = false;
        continue;
      }
      const damp = Math.max(0, 1 - p.drag * clampedDt);
      p.vx *= damp;
      p.vy *= damp;
      p.x += p.vx * clampedDt;
      p.y += p.vy * clampedDt;
      p.rotation += p.vRot * clampedDt;
      pCount++;
    }
    this.activeParticleCount = pCount;

    let dCount = 0;
    for (let i = 0; i < MAX_DECALS; i++) {
      const d = this.decals[i];
      if (!d.active) continue;
      d.age += clampedDt;
      if (d.age >= d.maxAge) {
        d.active = false;
        continue;
      }
      dCount++;
    }
    this.activeDecalCount = dCount;

    let tCount = 0;
    for (let i = 0; i < MAX_FLOATING_TEXTS; i++) {
      const t = this.floatingTexts[i];
      if (!t.active) continue;
      t.age += clampedDt;
      if (t.age >= t.maxAge) {
        t.active = false;
        continue;
      }
      t.y += t.vy * clampedDt;
      t.vy *= Math.max(0, 1 - 2.6 * clampedDt);
      tCount++;
    }
    this.activeTextCount = tCount;
  }

  // ============================================================================
  // Continuous Ambient & Ship Emitters
  // ============================================================================

  public emitThruster(x: number, y: number, angle: number, boosting: boolean): void {
    const backX = -Math.cos(angle);
    const backY = -Math.sin(angle);
    const speed = boosting ? this.randRange(4.0, 6.8) : this.randRange(1.8, 3.2);
    const spread = this.randRange(-0.28, 0.28);
    const ca = Math.cos(spread);
    const sa = Math.sin(spread);
    const vx = (backX * ca - backY * sa) * speed;
    const vy = (backX * sa + backY * ca) * speed;

    if (boosting) {
      this.spawnParticle(
        'soft',
        x + this.randRange(-0.06, 0.06),
        y + this.randRange(-0.06, 0.06),
        vx,
        vy,
        4.5,
        0.44,
        0.04,
        0.24,
        0.38,
        0.92,
        1.0,
        0.85,
        true,
        true,
        angle,
        0,
      );
      this.spawnParticle(
        'puff',
        x,
        y,
        vx * 0.55,
        vy * 0.55,
        3.2,
        0.34,
        0.62,
        0.32,
        0.98,
        0.86,
        0.64,
        0.38,
        false,
        false,
        this.randRange(0, 6.28),
        this.randRange(-2, 2),
      );
    } else {
      this.spawnParticle(
        'soft',
        x + this.randRange(-0.04, 0.04),
        y + this.randRange(-0.04, 0.04),
        vx,
        vy,
        5.0,
        0.28,
        0.04,
        0.18,
        1.0,
        0.72,
        0.28,
        0.75,
        true,
        true,
        angle,
        0,
      );
    }
  }

  public emitSpiritTrail(x: number, y: number, angle: number): void {
    // SpiritDash canonical #5cd8f1 cyan luminous trail
    this.spawnParticle(
      'trail',
      x,
      y,
      this.randRange(-0.5, 0.5),
      this.randRange(-0.5, 0.5),
      3.0,
      1.05,
      0.35,
      0.28,
      0.361,
      0.847,
      0.945,
      0.78,
      true,
      true,
      angle,
      0,
    );
    this.spawnParticle(
      'spark',
      x + this.randRange(-0.22, 0.22),
      y + this.randRange(-0.22, 0.22),
      this.randRange(-1.8, 1.8),
      this.randRange(-1.8, 1.8),
      4.5,
      0.24,
      0.03,
      0.34,
      0.72,
      0.97,
      1.0,
      0.9,
      true,
      true,
      this.randRange(0, 6.28),
      4.0,
    );
  }

  public emitWaterWake(x: number, y: number, foamR: number, foamG: number, foamB: number): void {
    this.spawnParticle(
      'wake',
      x,
      y,
      this.randRange(-0.25, 0.25),
      this.randRange(-0.25, 0.25),
      1.4,
      0.45,
      1.65,
      0.62,
      foamR,
      foamG,
      foamB,
      0.64,
      false,
      false,
      this.randRange(0, 6.28),
      0.4,
    );
  }

  public emitAmbientMote(
    camX: number,
    camY: number,
    halfW: number,
    halfH: number,
    r: number,
    g: number,
    b: number,
    emissive: boolean,
  ): void {
    const x = camX + this.randRange(-halfW * 1.05, halfW * 1.05);
    const y = camY + this.randRange(-halfH * 1.05, halfH * 1.05);
    this.spawnParticle(
      'soft',
      x,
      y,
      this.randRange(-0.45, 0.45),
      this.randRange(0.25, 0.75),
      0.3,
      this.randRange(0.14, 0.26),
      0.04,
      this.randRange(2.4, 4.2),
      r,
      g,
      b,
      0.45,
      emissive,
      emissive,
      0,
      0,
    );
  }

  // ============================================================================
  // SimEvent Reaction Dispatcher
  // ============================================================================

  public consumeEvents(events: readonly SimEvent[], playerPos?: { x: number; y: number }): void {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      switch (ev.type) {
        case 'player_fired':
          this.onPlayerFired(ev.emission, ev.pos.x, ev.pos.y, ev.angle);
          break;
        case 'player_dashed':
          this.onPlayerDashed(ev.pos.x, ev.pos.y, ev.spiritDash);
          break;
        case 'player_damaged':
          if (playerPos) {
            this.onPlayerDamaged(playerPos.x, playerPos.y, ev.lethal);
          } else {
            this.triggerFlash(0.95, 0.22, 0.16, ev.lethal ? 0.65 : 0.4, 4.0);
          }
          break;
        case 'enemy_hit':
          this.onEnemyHit(ev.pos.x, ev.pos.y, ev.damage, ev.crit, ev.stunned);
          break;
        case 'enemy_killed':
          this.onEnemyKilled(ev.pos.x, ev.pos.y, ev.size);
          break;
        case 'boss_started':
          this.triggerFlash(1.0, 0.85, 0.55, 0.28, 2.5);
          break;
        case 'boss_phase_changed':
          if (playerPos) {
            this.onBossPhaseChanged(playerPos.x, playerPos.y, !!ev.fakeDeath);
          } else {
            this.triggerFlash(1.0, 0.72, 0.32, ev.fakeDeath ? 0.62 : 0.38, 2.6);
          }
          break;
        case 'boss_defeated':
          this.onBossDefeated(ev.pos.x, ev.pos.y);
          break;
        case 'pickup_collected':
          this.onPickupCollected(ev.kind, ev.pos.x, ev.pos.y, ev.amount);
          break;
        case 'level_up':
          if (playerPos) {
            this.onLevelUp(playerPos.x, playerPos.y, ev.newLevel);
          } else {
            this.triggerFlash(1.0, 0.92, 0.52, 0.32, 2.8);
          }
          break;
        case 'module_proc':
          this.onModuleProc(ev.module, ev.pos.x, ev.pos.y);
          break;
        case 'npc_freed':
          this.onNpcFreed(ev.pos.x, ev.pos.y);
          break;
        case 'race_checkpoint':
        case 'race_finished':
        case 'arena_stage_cleared':
          if (playerPos) {
            this.emitCelebrationRing(playerPos.x, playerPos.y, 0.35, 0.95, 0.82);
          }
          break;
        case 'scene_transition':
          this.clearAll();
          break;
        default:
          break;
      }
    }
  }

  private onPlayerFired(emission: PlayerEmissionKind, x: number, y: number, angle: number): void {
    const fx = Math.cos(angle);
    const fy = Math.sin(angle);
    const mx = x + fx * 0.42;
    const my = y + fy * 0.42;

    if (emission === 'PlayerPrimordial') {
      this.spawnParticle('ring', mx, my, 0, 0, 2.0, 0.35, 1.55, 0.24, 1.0, 0.88, 0.42, 0.9, true, true);
      for (let i = 0; i < 6; i++) {
        const a = angle + this.randRange(-0.55, 0.55);
        const spd = this.randRange(2.5, 6.0);
        this.spawnParticle('spark', mx, my, Math.cos(a) * spd, Math.sin(a) * spd, 4.5, 0.32, 0.04, 0.26, 1.0, 0.92, 0.52, 0.95, true, true, a);
      }
      return;
    }

    if (emission === 'PlayerEmissionSuper') {
      this.spawnParticle('soft', mx, my, fx * 1.2, fy * 1.2, 5.0, 0.52, 0.08, 0.14, 0.42, 0.94, 1.0, 0.88, true, true);
      for (let i = 0; i < 3; i++) {
        const a = angle + this.randRange(-0.45, 0.45);
        const spd = this.randRange(2.2, 4.8);
        this.spawnParticle('spark', mx, my, Math.cos(a) * spd, Math.sin(a) * spd, 5.0, 0.2, 0.03, 0.18, 0.65, 0.98, 1.0, 0.9, true, true, a);
      }
      return;
    }

    if (emission === 'PlayerBurst') {
      this.spawnParticle('ring', x, y, 0, 0, 1.5, 0.4, 2.8, 0.34, 1.0, 0.72, 0.26, 0.92, true, true);
      return;
    }

    // Standard primary / rage muzzle spark
    this.spawnParticle('soft', mx, my, fx * 1.1, fy * 1.1, 6.0, 0.34, 0.05, 0.1, 1.0, 0.93, 0.62, 0.85, true, true);
  }

  private onPlayerDashed(x: number, y: number, spiritDash: boolean): void {
    const r = spiritDash ? 0.361 : 0.96;
    const g = spiritDash ? 0.847 : 0.88;
    const b = spiritDash ? 0.945 : 0.68;

    this.spawnParticle('ring', x, y, 0, 0, 1.5, 0.32, 1.65, 0.28, r, g, b, 0.88, true, true);
    this.spawnDecal('dash_ring', x, y, 1.05, 3.2, r * 0.6, g * 0.6, b * 0.6, 0.28, this.randRange(0, 6.28));

    const count = spiritDash ? 10 : 6;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + this.randRange(-0.2, 0.2);
      const spd = this.randRange(1.8, 4.2);
      this.spawnParticle(
        spiritDash ? 'spark' : 'puff',
        x,
        y,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        4.2,
        spiritDash ? 0.26 : 0.38,
        0.05,
        0.34,
        r,
        g,
        b,
        0.8,
        spiritDash,
        spiritDash,
        a,
        this.randRange(-3, 3),
      );
    }
  }

  private onPlayerDamaged(x: number, y: number, lethal: boolean): void {
    this.triggerFlash(0.95, 0.2, 0.16, lethal ? 0.7 : 0.42, 3.8);
    this.spawnParticle('ring', x, y, 0, 0, 1.2, 0.4, lethal ? 3.8 : 2.3, 0.36, 1.0, 0.34, 0.24, 0.95, true, true);
    this.spawnDecal('scorch', x, y, lethal ? 1.8 : 1.1, 8.0, 0.16, 0.04, 0.03, 0.35, this.randRange(0, 6.28));

    const count = lethal ? 28 : 14;
    for (let i = 0; i < count; i++) {
      const a = this.randRange(0, Math.PI * 2);
      const spd = this.randRange(2.5, lethal ? 9.0 : 6.2);
      this.spawnParticle(
        i % 3 === 0 ? 'shard' : 'spark',
        x,
        y,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        3.5,
        this.randRange(0.24, 0.44),
        0.04,
        this.randRange(0.32, 0.58),
        1.0,
        i % 2 === 0 ? 0.38 : 0.82,
        0.22,
        0.95,
        true,
        true,
        a,
        this.randRange(-6, 6),
      );
    }
  }

  private onEnemyHit(x: number, y: number, damage: number, crit: boolean, stunned: boolean): void {
    const count = crit ? 10 : 5;
    for (let i = 0; i < count; i++) {
      const a = this.randRange(0, Math.PI * 2);
      const spd = this.randRange(2.0, crit ? 7.2 : 4.5);
      this.spawnParticle(
        'spark',
        x,
        y,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        5.0,
        crit ? 0.3 : 0.2,
        0.03,
        crit ? 0.32 : 0.2,
        crit ? 1.0 : 1.0,
        crit ? 0.9 : 0.84,
        crit ? 0.28 : 0.56,
        0.95,
        true,
        true,
        a,
        0,
      );
    }

    if (crit) {
      this.spawnParticle('ring', x, y, 0, 0, 2.0, 0.25, 1.35, 0.24, 1.0, 0.88, 0.26, 0.95, true, true);
      this.spawnFloatingText(`${Math.max(1, Math.round(damage))}!`, x, y + 0.45, 1.0, 0.92, 0.26, 1.35, true, 0.85);
    } else if (damage >= 1) {
      this.spawnFloatingText(`${Math.max(1, Math.round(damage))}`, x + this.randRange(-0.2, 0.2), y + 0.35, 1.0, 0.97, 0.9, 0.92, false, 0.58);
    }

    if (stunned) {
      this.spawnParticle('ring', x, y, 0, 0, 1.8, 0.3, 1.45, 0.3, 0.36, 0.86, 1.0, 0.9, true, true);
      this.spawnFloatingText('STUN', x, y + 0.72, 0.42, 0.92, 1.0, 1.05, false, 0.72);
    }
  }

  private onEnemyKilled(x: number, y: number, size: 'Small' | 'Medium' | 'Big'): void {
    const scale = size === 'Big' ? 1.65 : size === 'Medium' ? 1.25 : 0.95;

    // Warm gouache ink scorch decal on terrain
    this.spawnDecal('scorch', x, y, 1.15 * scale, 12.0, 0.16, 0.05, 0.03, 0.36, this.randRange(0, 6.28));

    // Luminous expanding blast ring
    this.spawnParticle('ring', x, y, 0, 0, 1.5, 0.35 * scale, 2.2 * scale, 0.32, 1.0, 0.86, 0.48, 0.95, true, true);

    // Warm sunlit smoke puffs
    const puffs = size === 'Big' ? 10 : 6;
    for (let i = 0; i < puffs; i++) {
      const a = (i / puffs) * Math.PI * 2 + this.randRange(-0.3, 0.3);
      const spd = this.randRange(1.0, 3.6) * scale;
      this.spawnParticle(
        'puff',
        x + this.randRange(-0.15, 0.15),
        y + this.randRange(-0.15, 0.15),
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        3.4,
        0.55 * scale,
        0.15 * scale,
        this.randRange(0.38, 0.62),
        0.96,
        0.74,
        0.46,
        0.78,
        false,
        false,
        this.randRange(0, 6.28),
        this.randRange(-3, 3),
      );
    }

    // Crisp espresso & glowing debris shards
    const sparks = size === 'Big' ? 18 : 10;
    for (let i = 0; i < sparks; i++) {
      const a = this.randRange(0, Math.PI * 2);
      const spd = this.randRange(2.8, 7.6) * scale;
      const isInkShard = i % 3 === 0;
      this.spawnParticle(
        isInkShard ? 'shard' : 'spark',
        x,
        y,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        3.8,
        this.randRange(0.22, 0.38) * scale,
        0.04,
        this.randRange(0.3, 0.56),
        isInkShard ? 0.24 : 1.0,
        isInkShard ? 0.08 : this.randRange(0.45, 0.88),
        isInkShard ? 0.06 : 0.24,
        0.95,
        !isInkShard,
        !isInkShard,
        a,
        this.randRange(-8, 8),
      );
    }
  }

  private onBossPhaseChanged(x: number, y: number, fakeDeath: boolean): void {
    this.triggerFlash(fakeDeath ? 0.85 : 1.0, fakeDeath ? 0.32 : 0.84, fakeDeath ? 0.96 : 0.42, fakeDeath ? 0.58 : 0.36, 2.8);
    this.spawnParticle('ring', x, y, 0, 0, 1.0, 0.8, 6.2, 0.55, 1.0, fakeDeath ? 0.42 : 0.82, fakeDeath ? 0.95 : 0.35, 0.95, true, true);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const spd = this.randRange(4.0, 8.8);
      this.spawnParticle('star', x, y, Math.cos(a) * spd, Math.sin(a) * spd, 2.5, 0.42, 0.06, 0.65, 1.0, 0.85, 0.45, 0.95, true, true, a, 5.0);
    }
  }

  private onBossDefeated(x: number, y: number): void {
    this.triggerFlash(1.0, 0.95, 0.78, 0.72, 1.8);
    this.spawnDecal('crater', x, y, 3.4, 25.0, 0.15, 0.04, 0.03, 0.48, this.randRange(0, 6.28));
    this.spawnParticle('ring', x, y, 0, 0, 0.8, 0.8, 9.5, 0.75, 1.0, 0.92, 0.55, 0.98, true, true);
    this.spawnParticle('ring', x, y, 0, 0, 0.9, 0.4, 6.5, 0.52, 0.42, 0.96, 1.0, 0.9, true, true);
    this.spawnFloatingText('DEFEATED!', x, y + 1.2, 1.0, 0.92, 0.4, 1.6, true, 1.4);

    for (let i = 0; i < 48; i++) {
      const a = this.randRange(0, Math.PI * 2);
      const spd = this.randRange(2.5, 11.5);
      const gold = i % 2 === 0;
      this.spawnParticle(
        i % 3 === 0 ? 'star' : i % 3 === 1 ? 'puff' : 'shard',
        x + this.randRange(-0.6, 0.6),
        y + this.randRange(-0.6, 0.6),
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        2.4,
        this.randRange(0.35, 0.75),
        0.06,
        this.randRange(0.55, 1.15),
        gold ? 1.0 : 0.98,
        gold ? 0.86 : 0.45,
        gold ? 0.34 : 0.25,
        0.95,
        i % 3 !== 1,
        i % 3 !== 1,
        a,
        this.randRange(-7, 7),
      );
    }
  }

  private onPickupCollected(kind: PickupKind, x: number, y: number, amount: number): void {
    let r = 0.4;
    let g = 0.95;
    let b = 0.82;
    let major = false;

    if (kind === 'HpShard' || kind === 'HpDrop') {
      r = 1.0; g = 0.34; b = 0.45;
      major = kind === 'HpShard';
    } else if (kind === 'EnergyCore' || kind === 'EnergyDrop') {
      r = 0.36; g = 0.88; b = 1.0;
      major = kind === 'EnergyCore';
    } else if (kind === 'SuperCrystal' || kind === 'Scarab') {
      r = 1.0; g = 0.82; b = 0.26;
      major = kind === 'Scarab';
    } else if (kind === 'Skill' || kind === 'Power' || kind === 'Module' || kind === 'BulletNumber') {
      r = 1.0; g = 0.92; b = 0.48;
      major = true;
    }

    const count = major ? 16 : 7;
    this.spawnParticle('ring', x, y, 0, 0, 2.0, 0.22, major ? 2.4 : 1.15, major ? 0.42 : 0.24, r, g, b, 0.9, true, true);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + this.randRange(-0.2, 0.2);
      const spd = this.randRange(1.6, major ? 5.6 : 3.4);
      this.spawnParticle('star', x, y, Math.cos(a) * spd, Math.sin(a) * spd, 3.6, major ? 0.3 : 0.2, 0.03, major ? 0.52 : 0.32, r, g, b, 0.95, true, true, a, 4.0);
    }

    if (major) {
      this.triggerFlash(r, g, b, 0.26, 3.0);
      this.spawnFloatingText(kind === 'BulletNumber' ? 'GUN UP!' : kind.toUpperCase(), x, y + 0.6, r, g, b, 1.25, true, 1.0);
    } else if (amount > 0 && (kind === 'SuperCrystal' || kind === 'XpCrystal')) {
      this.spawnFloatingText(`+${amount}`, x, y + 0.35, r, g, b, 0.86, false, 0.55);
    }
  }

  private onLevelUp(x: number, y: number, newLevel: number): void {
    this.triggerFlash(1.0, 0.92, 0.52, 0.34, 2.6);
    this.spawnParticle('ring', x, y, 0, 0, 1.0, 0.5, 4.2, 0.6, 1.0, 0.92, 0.38, 0.95, true, true);
    this.spawnFloatingText(`LVL ${newLevel}!`, x, y + 0.9, 1.0, 0.94, 0.42, 1.45, true, 1.2);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const spd = this.randRange(2.4, 6.2);
      this.spawnParticle('star', x, y, Math.cos(a) * spd, Math.sin(a) * spd + 1.2, 2.6, 0.34, 0.05, 0.72, 1.0, 0.92, 0.44, 0.95, true, true, a, 5.0);
    }
  }

  private onModuleProc(moduleId: string, x: number, y: number): void {
    const isHearth = moduleId === 'HearthCrystal';
    const isBlue = moduleId === 'BlueBullet' || moduleId === 'SpiritDash';
    const r = isHearth ? 1.0 : isBlue ? 0.36 : 1.0;
    const g = isHearth ? 0.48 : isBlue ? 0.86 : 0.8;
    const b = isHearth ? 0.66 : isBlue ? 1.0 : 0.28;
    this.spawnParticle('ring', x, y, 0, 0, 1.8, 0.35, 2.1, 0.34, r, g, b, 0.92, true, true);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      this.spawnParticle('star', x, y, Math.cos(a) * 3.8, Math.sin(a) * 3.8, 3.8, 0.26, 0.04, 0.38, r, g, b, 0.95, true, true, a, 4.0);
    }
  }

  private onNpcFreed(x: number, y: number): void {
    this.triggerFlash(0.75, 0.96, 1.0, 0.32, 2.8);
    this.spawnDecal('crystal_dust', x, y, 1.7, 15.0, 0.45, 0.92, 1.0, 0.4, this.randRange(0, 6.28));
    this.spawnParticle('ring', x, y, 0, 0, 1.2, 0.4, 3.2, 0.5, 0.52, 0.96, 1.0, 0.95, true, true);
    this.spawnFloatingText('FREED!', x, y + 0.85, 0.62, 0.98, 1.0, 1.35, true, 1.1);
    for (let i = 0; i < 20; i++) {
      const a = this.randRange(0, Math.PI * 2);
      const spd = this.randRange(2.2, 6.8);
      this.spawnParticle('shard', x, y, Math.cos(a) * spd, Math.sin(a) * spd, 3.0, 0.3, 0.05, 0.62, 0.55, 0.96, 1.0, 0.95, true, true, a, this.randRange(-7, 7));
    }
  }

  private emitCelebrationRing(x: number, y: number, r: number, g: number, b: number): void {
    this.spawnParticle('ring', x, y, 0, 0, 1.2, 0.4, 3.0, 0.45, r, g, b, 0.92, true, true);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      this.spawnParticle('star', x, y, Math.cos(a) * 4.5, Math.sin(a) * 4.5, 3.0, 0.28, 0.04, 0.5, r, g, b, 0.95, true, true, a, 4.0);
    }
  }
}
