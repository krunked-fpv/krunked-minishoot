import { describe, expect, it } from 'vitest';
import {
  BULLET_RADII,
  BURST_EMITTER_CONFIG,
  COMBAT_CONSTANTS,
  DIFFICULTY_MODIFIERS,
  ENERGY_CONSTANTS,
  FIRE_RANGE_BY_LEVEL,
  FIXED_DT,
  MAIN_GUN_EMITTERS,
  MODULE_IDS,
  MOVEMENT_CONSTANTS,
  MOVEMENT_PROFILES,
  PLAYER_COLLIDERS,
  POWER_CONSTANTS,
  POWER_IDS,
  SIM_HZ,
  SPENDABLE_STAT_IDS,
  SPENDABLE_STAT_SPECS,
  SR_LAYERS,
  SUPERSHOT_EXTRA_EMITTERS,
  TOTAL_SPENDABLE_SP,
  canProcCritOrBlueBullet,
  computeAllyAmmo,
  computeBombRadius,
  computeBurstDamage,
  computeEnemyRuntimeHp,
  computeHomingAlpha50Hz,
  computeSlowDuration,
  createDefaultGameOptions,
  createEmptySaveSlot,
  createNeutralInputFrame,
  getStatValueAtLevel,
  isLowHpForRage,
  type BulletEntity,
  type EnemyEntity,
  type SceneObstacleDef,
  type SimEvent,
  type SimState,
  type WorldSceneDef,
} from '../src/contracts';
import {
  activatePower,
  computeAllyStats,
  computeBlueBulletProcProbability,
  computeBlueBulletSmoothChance,
  computeBombDamage,
  computeCompassTargets,
  computeDashRollFrame,
  computeEffectiveStats,
  computeEnemyBulletDamageQuarters,
  computeShipLeanFrame,
  createInitialSimState,
  damagePlayer,
  downgradeStat,
  findNearbyCollectibles,
  getBoostEnergyCostPerSec,
  getHpDropChanceMultiplier,
  getPowerReloadBaseRate,
  getSlowFirerateMod,
  getSlowPhysicMod,
  getStatDowngradeRefund,
  getTotalSpentSp,
  getXpPerLevel,
  grantModule,
  grantXp,
  hashSimState,
  isBlockedByEnemyShield,
  isObstacleSolidForBullet,
  isObstacleSolidForPlayer,
  isPrimordialCrystalActive,
  isRageActive,
  isSpiritDashInvulnerable,
  moveAndCollidePlayer,
  playerHitboxIntersectsCircle,
  rechargePowersOnHit,
  rollPlayerBulletHitMods,
  selectMovementProfile,
  setModuleEquipped,
  stepPlayerPhysics,
  stepPlayerWeapons,
  stepPowers,
  stepSim,
  sweepBulletVsObstacles,
  unlockPower,
  upgradeStat,
  useBurst,
} from '../src/sim';

function makeOpenScene(obstacles: SceneObstacleDef[] = []): WorldSceneDef {
  return {
    id: 'Overworld',
    buildIndex: 2,
    displayName: 'Test Arena',
    playable: true,
    defaultBiome: 'Overworld',
    defaultRegion: 'Green',
    cellSize: 2.0,
    bounds: { x: -40, y: -40, w: 80, h: 80 },
    defaultSpawn: { x: 0, y: 0 },
    biomeZones: [{ id: 'z0', biome: 'Overworld', regionId: 'Green', bounds: { x: -40, y: -40, w: 80, h: 80 } }],
    obstacles,
    springboards: [],
    portals: [],
    checkpoints: [
      {
        id: 'cp_overworld_town',
        sceneId: 'Overworld',
        regionId: 'Green',
        pos: { x: 0, y: 0 },
        isTeleportBeacon: true,
        displayName: 'Town Beacon',
      },
    ],
    pickups: [
      { id: 'test_hidden_pk', sceneId: 'Overworld', pos: { x: 4, y: 0 }, kind: 'Module', itemId: 'Rage', hidden: true },
    ],
    enemies: [],
    bossIds: [],
    npcs: [],
  };
}

function makeFreshState(scene?: WorldSceneDef, seed = 0x1337beef): SimState {
  const slot = createEmptySaveSlot(0, 'Original');
  const state = createInitialSimState(slot, scene ?? makeOpenScene(), seed);
  state.player.bulletNumberLevel = 1;
  return state;
}

function makeDummyEnemy(overrides: Partial<EnemyEntity> = {}): EnemyEntity {
  return {
    id: 'enemy_test_1',
    family: 'Shooter',
    tier: 1,
    size: 'Small',
    level: 1,
    pos: { x: 4, y: 0 },
    prevPos: { x: 4, y: 0 },
    vel: { x: 0, y: 0 },
    angle: Math.PI,
    radius: 0.6,
    hp: 100,
    maxHp: 100,
    stunTimer: 0,
    hitFlashTimer: 0,
    fireCooldown: 1,
    aiTimer: 0,
    aiPhase: 0,
    hidden: false,
    invincibleBlocker: false,
    spawnPos: { x: 4, y: 0 },
    ...overrides,
  };
}

describe('SimCore — 50 Hz Physics, Dual Colliders, Combat, Stats, Powers & All 17 Modules', () => {
  it('enforces exact 50 Hz clock and 3 Movement Profiles with Box2D linear drag', () => {
    expect(SIM_HZ).toBe(50);
    expect(FIXED_DT).toBe(0.02);

    expect(MOVEMENT_PROFILES.baseMove).toMatchObject({
      speedMin: 8.0,
      speedMax: 10.0,
      accel: 9.0,
      dashForce: 30.0,
      drag: 1.0,
    });
    expect(MOVEMENT_PROFILES.boostMove).toMatchObject({
      speedMin: 18.0,
      speedMax: 22.0,
      accel: 2.2,
      dashForce: 28.0,
      drag: 0.8,
    });
    expect(MOVEMENT_PROFILES.waterMove).toMatchObject({
      speedMin: 14.0,
      speedMax: 14.0,
      accel: 1.5,
      dashForce: 7.0,
      drag: 0.0,
    });

    expect(selectMovementProfile(false, false).id).toBe('baseMove');
    expect(selectMovementProfile(true, false).id).toBe('boostMove');
    expect(selectMovementProfile(false, true).id).toBe('waterMove');
    expect(selectMovementProfile(true, true).id).toBe('boostMove');

    // Verify exact baseMove single-tick lerp + Box2D drag:
    // targetVx = 8.0, lerpAlpha = 9.0 * 0.02 = 0.18, dragFactor = 1 - 1.0 * 0.02 = 0.98
    const scene = makeOpenScene();
    const state = makeFreshState(scene);
    const options = createDefaultGameOptions();
    const inp = createNeutralInputFrame();
    inp.moveX = 1;
    stepPlayerPhysics(state, inp, options, FIXED_DT, scene, () => {});
    const expectedBaseVx = 8.0 * (9.0 * FIXED_DT) * (1 - 1.0 * FIXED_DT);
    expect(state.player.vel.x).toBeCloseTo(expectedBaseVx, 6);

    // Verify waterMove zero-drag acceleration (drag = 0.0)
    const waterScene = makeOpenScene([
      { id: 'pond', bounds: { x: -10, y: -10, w: 20, h: 20 }, layer: SR_LAYERS.Water, tileKind: 'Water' },
    ]);
    const wState = makeFreshState(waterScene);
    wState.player.skills.Hover = true;
    stepPlayerPhysics(wState, inp, options, FIXED_DT, waterScene, () => {});
    const expectedWaterVx = 14.0 * (1.5 * FIXED_DT) * (1 - 0.0 * FIXED_DT);
    expect(wState.player.activeProfile).toBe('waterMove');
    expect(wState.player.vel.x).toBeCloseTo(expectedWaterVx, 6);

    // Verify boostMove activation after boostHoldTime (0.05s pre-Dash, 0.10s with Dash)
    const bState = makeFreshState(scene);
    bState.player.skills.Boost = true;
    bState.player.skills.Dash = true;
    bState.player.energy = 10;
    bState.player.energyMax = 10;
    const boostInp = createNeutralInputFrame();
    boostInp.moveX = 1;
    boostInp.boostHeld = true;
    // After 4 ticks (0.08s < 0.10s), still baseMove
    for (let i = 0; i < 4; i++) {
      stepPlayerPhysics(bState, boostInp, options, FIXED_DT, scene, () => {});
    }
    expect(bState.player.isBoosting).toBe(false);
    // Tick 5 (0.10s >= boostHoldTime) enters boostMove
    stepPlayerPhysics(bState, boostInp, options, FIXED_DT, scene, () => {});
    expect(bState.player.isBoosting).toBe(true);
    expect(bState.player.activeProfile).toBe('boostMove');

    // Verify Dash (0.35s duration, 0.45s cooldown, 0 energy cost, 5 barrel-roll frames)
    const dState = makeFreshState(scene);
    dState.player.skills.Dash = true;
    const energyBefore = dState.player.energy;
    const dashInp = createNeutralInputFrame();
    dashInp.moveX = 1;
    dashInp.dashPressed = true;
    stepPlayerPhysics(dState, dashInp, options, FIXED_DT, scene, () => {});
    expect(dState.player.dashTimer).toBeCloseTo(MOVEMENT_CONSTANTS.dashDuration, 6);
    expect(dState.player.dashCooldownTimer).toBeCloseTo(MOVEMENT_CONSTANTS.dashCooldown, 6);
    expect(dState.player.energy).toBe(energyBefore);
    expect(dState.player.vel.x).toBeCloseTo(30.0 * (1 - 1.0 * FIXED_DT), 5);
    expect(computeDashRollFrame(MOVEMENT_CONSTANTS.dashDuration)).toBe(0);
    expect(computeDashRollFrame(0.01)).toBe(4);

    // Verify 7-frame ship lean (-3..+3) in both angular and strafe modes
    expect(computeShipLeanFrame(0.12, 0, 0, 0, false)).toBe(3); // > 5 deg
    expect(computeShipLeanFrame(-0.12, 0, 0, 0, false)).toBe(-3);
    expect(computeShipLeanFrame(0, 0, 0, -10, true)).toBe(3); // strafe right >= 9 u/s
    expect(computeShipLeanFrame(0, 0, 0, 10, true)).toBe(-3); // strafe left >= 9 u/s
  });

  it('separates PlayerHitbox (0.35x0.20) vs PlayerPhysic (0.92x0.80) and allows bullets over BlockNotBullet', () => {
    expect(PLAYER_COLLIDERS.hitbox).toMatchObject({
      shape: 'capsule',
      width: 0.35,
      height: 0.2,
      layer: SR_LAYERS.PlayerHitbox,
    });
    expect(PLAYER_COLLIDERS.physic).toMatchObject({
      shape: 'capsule',
      width: 0.92,
      height: 0.8,
      layer: SR_LAYERS.PlayerPhysic,
    });

    // A tiny bullet at y = 0.30 is INSIDE PlayerPhysic (half-height 0.40) but OUTSIDE PlayerHitbox (half-height 0.10)
    expect(playerHitboxIntersectsCircle({ x: 0, y: 0 }, 0, { x: 0, y: 0.3 }, 0.1)).toBe(false);
    expect(playerHitboxIntersectsCircle({ x: 0, y: 0 }, 0, { x: 0, y: 0.15 }, 0.1)).toBe(true);

    const lowFence: SceneObstacleDef = {
      id: 'low_fence',
      bounds: { x: 2, y: -5, w: 1, h: 10 },
      layer: SR_LAYERS.BlockNotBullet,
      tileKind: 'WallLow',
    };
    const solidWall: SceneObstacleDef = {
      id: 'solid_wall',
      bounds: { x: 2, y: -5, w: 1, h: 10 },
      layer: SR_LAYERS.Block,
      tileKind: 'Wall',
    };

    // BlockNotBullet blocks grounded ships, lets airborne ships & bullets pass!
    expect(isObstacleSolidForPlayer(lowFence, false)).toBe(true);
    expect(isObstacleSolidForPlayer(lowFence, true)).toBe(false);
    expect(isObstacleSolidForBullet(lowFence)).toBe(false);

    // Block blocks both ships and bullets
    expect(isObstacleSolidForPlayer(solidWall, false)).toBe(true);
    expect(isObstacleSolidForBullet(solidWall)).toBe(true);

    // Swept bullet flies cleanly over BlockNotBullet, stopped by Block
    expect(sweepBulletVsObstacles({ x: 0, y: 0 }, { x: 5, y: 0 }, 0.13, [lowFence])).toBeNull();
    expect(sweepBulletVsObstacles({ x: 0, y: 0 }, { x: 5, y: 0 }, 0.13, [solidWall])?.id).toBe('solid_wall');

    // Zero wall-tunneling at dashForce=30.0 against razor-thin 0.2u wall
    const thinWall: SceneObstacleDef = {
      id: 'thin',
      bounds: { x: 0.6, y: -5, w: 0.2, h: 10 },
      layer: SR_LAYERS.BlockAlways,
      tileKind: 'Wall',
    };
    const res = moveAndCollidePlayer(
      { x: 0, y: 0 },
      { x: 30.0, y: 0 },
      0,
      FIXED_DT,
      [thinWall],
      { isDashing: true, isAirborne: false },
    );
    expect(res.hitWall).toBe(true);
    expect(res.pos.x).toBeLessThan(thinWall.bounds.x);

    // EnemyShield (Layer 26) blocks front-arc non-piercing bullets, allows rear hits & piercing bullets
    const shieldedEnemy = makeDummyEnemy({ pos: { x: 5, y: 0 }, shieldAngle: Math.PI });
    const frontBullet: BulletEntity = {
      id: 1,
      kind: 'player_normal',
      fromPlayer: true,
      pos: { x: 4.5, y: 0 },
      prevPos: { x: 3.5, y: 0 },
      vel: { x: 16, y: 0 },
      angle: 0,
      radius: 0.13,
      damage: 1,
      age: 0,
      maxAge: 2,
      maxRange: 10,
      distanceTraveled: 0,
      homingPower: 0,
      bombImmune: false,
      piercing: false,
      color: '#fff',
    };
    expect(isBlockedByEnemyShield(shieldedEnemy, frontBullet)).toBe(true);
    expect(isBlockedByEnemyShield(shieldedEnemy, { ...frontBullet, piercing: true })).toBe(false);
    expect(isBlockedByEnemyShield(shieldedEnemy, { ...frontBullet, prevPos: { x: 6.5, y: 0 } })).toBe(false);
  });

  it('computes exact 50 Hz homing alpha 1 - (1 - power)^1.2', () => {
    const checkAlpha = (p: number) => {
      expect(computeHomingAlpha50Hz(p)).toBeCloseTo(1 - Math.pow(1 - p, 1.2), 10);
    };
    checkAlpha(COMBAT_CONSTANTS.homingPowerNormal); // 0.10
    checkAlpha(COMBAT_CONSTANTS.homingPowerRage); // 0.07
    checkAlpha(COMBAT_CONSTANTS.homingPowerSupershot); // 0.09
    checkAlpha(COMBAT_CONSTANTS.homingPowerPrimordial); // 0.08
    expect(computeHomingAlpha50Hz(0)).toBe(0);
    expect(computeHomingAlpha50Hz(1)).toBe(1);
  });

  it('enforces all 11 spendable stats, exact 136 SP total, FireRange table, and downgrade floors (0 vs 1)', () => {
    expect(SPENDABLE_STAT_IDS.length).toBe(11);
    expect(TOTAL_SPENDABLE_SP).toBe(136);
    expect(Array.from(FIRE_RANGE_BY_LEVEL)).toEqual([6, 7, 8, 10, 11, 12]);
    for (let lv = 0; lv < FIRE_RANGE_BY_LEVEL.length; lv++) {
      expect(getStatValueAtLevel('FireRange', lv)).toBe(FIRE_RANGE_BY_LEVEL[lv]);
    }

    const state = makeFreshState();
    // Power stats cannot be upgraded before unlocking via Temple
    state.player.statsPoints = 136;
    expect(upgradeStat(state, 'PowerBombLevel')).toBe(false);
    expect(downgradeStat(state, 'PowerBombLevel')).toBe(false);

    // Unlock all 3 powers -> sets floor to 1
    for (const pw of POWER_IDS) unlockPower(state, pw);
    expect(state.player.statsLevels.PowerBombLevel).toBe(1);
    expect(downgradeStat(state, 'PowerBombLevel')).toBe(false); // floor is 1!

    // Spend exact 136 SP maxing all 11 stats
    for (const id of SPENDABLE_STAT_IDS) {
      const spec = SPENDABLE_STAT_SPECS[id];
      while (state.player.statsLevels[id] < spec.maxLevel) {
        expect(upgradeStat(state, id)).toBe(true);
      }
      // Cannot upgrade past max
      expect(upgradeStat(state, id)).toBe(false);
    }
    expect(getTotalSpentSp(state.player)).toBe(136);
    expect(state.player.statsPoints).toBe(0);

    // Downgrade every stat back to floor -> exact 100% refund = 136 SP!
    for (const id of SPENDABLE_STAT_IDS) {
      const spec = SPENDABLE_STAT_SPECS[id];
      while (state.player.statsLevels[id] > spec.floorLevel) {
        const expectedRefund = getStatDowngradeRefund(state.player, id);
        const beforeSp = state.player.statsPoints;
        expect(downgradeStat(state, id)).toBe(true);
        expect(state.player.statsPoints - beforeSp).toBe(expectedRefund);
      }
      expect(downgradeStat(state, id)).toBe(false);
    }
    expect(state.player.statsPoints).toBe(136);
    expect(getTotalSpentSp(state.player)).toBe(0);
    expect(state.achievements.DowngradeOnce).toBe(true);
  });

  it('enforces firing precedence: Supershot > Primordial > Rage > Standard & Crit/BlueBullet gating', () => {
    const options = createDefaultGameOptions();
    const state = makeFreshState();
    state.player.bulletNumberLevel = 5;
    state.player.skills.Supershot = true;
    state.player.statsLevels.Supershot = 3; // +6 extra streams -> 5 + 6 = 11 streams!
    state.player.energyMax = 10;
    state.player.energy = 10;
    state.player.hpMaxQuarters = 12;
    state.player.hpQuarters = 12; // Full HP -> Primordial active!
    grantModule(state, 'PrimordialCrystal', true);
    grantModule(state, 'Rage', true);

    expect(MAIN_GUN_EMITTERS[4].length + SUPERSHOT_EXTRA_EMITTERS[2].length).toBe(11);

    // 1. Supershot overrides Primordial even at full HP!
    const events1: SimEvent[] = [];
    const superInp = createNeutralInputFrame();
    superInp.fireHeld = true;
    superInp.supershotHeld = true;
    const res1 = stepPlayerWeapons(state, superInp, options, FIXED_DT, (e) => events1.push(e));
    expect(res1.emission).toBe('PlayerEmissionSuper');
    expect(state.bullets.length).toBe(11);
    expect(state.bullets.every((b) => b.radius === BULLET_RADII.playerSupershot)).toBe(true);

    // 2. Normal fire at full HP with PrimordialCrystal -> 1 central slug, 19x dmg, 1.8x delay, 0 homing!
    state.bullets = [];
    state.player.fireCooldown = 0;
    const normInp = createNeutralInputFrame();
    normInp.fireHeld = true;
    const res2 = stepPlayerWeapons(state, normInp, options, FIXED_DT, () => {});
    expect(res2.emission).toBe('PlayerPrimordial');
    expect(state.bullets.length).toBe(1);
    expect(state.bullets[0].kind).toBe('player_primordial');
    expect(state.bullets[0].damage).toBeCloseTo(19, 6);
    expect(state.bullets[0].homingPower).toBe(0);
    expect(state.player.fireCooldown).toBeCloseTo((1 / 5.0) * 1.8, 6);

    // 3. Low HP -> Primordial inactive, Rage active (1.4x dmg, 0.07 homing)
    state.bullets = [];
    state.player.fireCooldown = 0;
    state.player.hpQuarters = 4; // 1 heart of 3 -> low HP!
    expect(isLowHpForRage(4, 12)).toBe(true);
    expect(isLowHpForRage(8, 24)).toBe(true); // > 5 max hearts => threshold is 2 hearts (8 quarters)!
    expect(isLowHpForRage(8, 20)).toBe(false); // == 5 max hearts => threshold is 1 heart!
    const res3 = stepPlayerWeapons(state, normInp, options, FIXED_DT, () => {});
    expect(res3.emission).toBe('PlayerEmission');
    expect(state.bullets.length).toBe(5);
    expect(state.bullets[0].kind).toBe('player_rage');
    expect(state.bullets[0].damage).toBeCloseTo(1.4, 6);
    expect(state.bullets[0].homingPower).toBe(COMBAT_CONSTANTS.homingPowerRage);

    // 4. Crit & BlueBullet strictly gated to PlayerEmission & PlayerEmissionSuper ONLY
    expect(canProcCritOrBlueBullet('PlayerEmission')).toBe(true);
    expect(canProcCritOrBlueBullet('PlayerEmissionSuper')).toBe(true);
    expect(canProcCritOrBlueBullet('PlayerPrimordial')).toBe(false);
    expect(canProcCritOrBlueBullet('PlayerBurst')).toBe(false);
    expect(canProcCritOrBlueBullet('PlayerAlly')).toBe(false);
    expect(canProcCritOrBlueBullet('PlayerBomb')).toBe(false);

    grantModule(state, 'BlueBullet', true);
    state.player.statsLevels.CriticChance = 3;
    const burstBullet: BulletEntity = {
      id: 99,
      kind: 'player_burst',
      emission: 'PlayerBurst',
      fromPlayer: true,
      pos: { x: 0, y: 0 },
      prevPos: { x: 0, y: 0 },
      vel: { x: 7, y: 0 },
      angle: 0,
      radius: 0.6,
      damage: 10,
      age: 0,
      maxAge: 2,
      maxRange: 12,
      distanceTraveled: 0,
      homingPower: 0,
      bombImmune: false,
      piercing: false,
      color: '#fff',
    };
    for (let i = 0; i < 40; i++) {
      const roll = rollPlayerBulletHitMods(state, burstBullet);
      expect(roll.crit).toBe(false);
      expect(roll.stunned).toBe(false);
    }
  });

  it('enforces Destroyable::GetDamaged order: SpiritDash, HearthCrystal 15% suppressing Retaliation, and BulletDeath Bomb-immunity', () => {
    const options = createDefaultGameOptions();

    // 1. SpiritDash blocks damage while dashing
    const sDash = makeFreshState();
    grantModule(sDash, 'SpiritDash', true);
    sDash.player.dashTimer = 0.2;
    expect(isSpiritDashInvulnerable(sDash.player)).toBe(true);
    const rDash = damagePlayer(sDash, 4, options, () => {});
    expect(rDash.applied).toBe(false);
    expect(rDash.reason).toBe('spirit_dash');

    // 2. HearthCrystal 15% proc returns early and EXPLICITLY suppresses Retaliation!
    let hearthProcSeen = false;
    let retaliationSeen = false;
    for (let seed = 1; seed <= 80 && (!hearthProcSeen || !retaliationSeen); seed++) {
      const s = makeFreshState(undefined, seed * 9973);
      s.player.hpMaxQuarters = 20;
      s.player.hpQuarters = 20;
      grantModule(s, 'HearthCrystal', true);
      grantModule(s, 'Retaliation', true);
      const res = damagePlayer(s, 4, options, () => {});
      if (res.reason === 'hearth_crystal') {
        hearthProcSeen = true;
        expect(res.applied).toBe(false);
        expect(res.triggeredRetaliation).toBe(false);
        expect(s.bullets.length).toBe(0); // Retaliation burst MUST NOT fire!
        expect(s.player.invulnTimer).toBe(COMBAT_CONSTANTS.playerInvulnDuration);
      } else if (res.reason === 'applied') {
        retaliationSeen = true;
        expect(res.triggeredRetaliation).toBe(true);
        expect(s.bullets.length).toBe(BURST_EMITTER_CONFIG.streamCount); // 14-stream burst!
        expect(s.bullets[0].damage).toBeCloseTo(computeBurstDamage(1, 1, 5), 6);
        expect(s.bullets[0].radius).toBe(BURST_EMITTER_CONFIG.radius);
      }
    }
    expect(hearthProcSeen).toBe(true);
    expect(retaliationSeen).toBe(true);

    // 3. BulletDeath damage is 999 regardless of difficulty & strictly Bomb-immune!
    expect(computeEnemyBulletDamageQuarters({ kind: 'enemy_death', damage: 999 }, 'Explorer')).toBe(999);
    expect(computeEnemyBulletDamageQuarters({ kind: 'enemy_dark', damage: 8 }, 'Explorer')).toBe(4);
    expect(computeEnemyBulletDamageQuarters({ kind: 'enemy_dark', damage: 8 }, 'Original')).toBe(8);
    expect(computeEnemyBulletDamageQuarters({ kind: 'enemy_small', damage: 4 }, 'Explorer')).toBe(2);

    const bState = makeFreshState();
    unlockPower(bState, 'Bomb');
    bState.bullets.push(
      {
        id: 1,
        kind: 'enemy_small',
        fromPlayer: false,
        pos: { x: 2, y: 0 },
        prevPos: { x: 2, y: 0 },
        vel: { x: 0, y: 0 },
        angle: 0,
        radius: 0.155,
        damage: 4,
        age: 0,
        maxAge: 10,
        maxRange: 20,
        distanceTraveled: 0,
        homingPower: 0,
        bombImmune: false,
        piercing: false,
        color: '#f00',
      },
      {
        id: 2,
        kind: 'enemy_death',
        fromPlayer: false,
        pos: { x: 2, y: 0 },
        prevPos: { x: 2, y: 0 },
        vel: { x: 0, y: 0 },
        angle: 0,
        radius: 0.9,
        damage: 999,
        age: 0,
        maxAge: 10,
        maxRange: 20,
        distanceTraveled: 0,
        homingPower: 0,
        bombImmune: true,
        piercing: false,
        color: '#300',
      },
    );
    expect(activatePower(bState, 'Bomb')).toBe(true);
    // Standard enemy bullet erased, BulletDeath survives!
    expect(bState.bullets.length).toBe(1);
    expect(bState.bullets[0].kind).toBe('enemy_death');
    expect(bState.bullets[0].bombImmune).toBe(true);
  });

  it('matches EnemyData::GetHp curve across levels, sizes & difficulties', () => {
    // Formula: round((baseHp * 1.4 + baseHp * (level - 1) * 1.5 * level^(level * 0.145)) * sizeFactor * diff)
    expect(computeEnemyRuntimeHp(10, 1, 'Small', 1.0)).toBe(14);
    expect(computeEnemyRuntimeHp(10, 1, 'Medium', 1.0)).toBe(21);
    expect(computeEnemyRuntimeHp(10, 1, 'Big', 1.0)).toBe(28);
    expect(computeEnemyRuntimeHp(60, 3, 'Big', 1.0)).toBe(749); // Dungeon1 Boss1 exact retail runtimeHp
    expect(computeEnemyRuntimeHp(40, 9, 'Big', 1.0)).toBe(16999); // Dungeon5 Boss4 exact retail runtimeHp
    expect(computeEnemyRuntimeHp(32, 9, 'Big', 1.0)).toBe(13599); // Snow BossTrueLast exact retail runtimeHp
    expect(
      computeEnemyRuntimeHp(10, 3, 'Medium', DIFFICULTY_MODIFIERS.Explorer.enemyHpMultiplier),
    ).toBeLessThan(computeEnemyRuntimeHp(10, 3, 'Medium', DIFFICULTY_MODIFIERS.Original.enemyHpMultiplier));
    expect(
      computeEnemyRuntimeHp(10, 3, 'Medium', DIFFICULTY_MODIFIERS.Advanced.enemyHpMultiplier),
    ).toBeGreaterThan(computeEnemyRuntimeHp(10, 3, 'Medium', DIFFICULTY_MODIFIERS.Original.enemyHpMultiplier));
  });

  it('verifies all 3 Powers, all 3 Idols, all 17 Modules, and XP 100/90 curve', () => {
    // Bomb radii [7, 9, 11, 13] & tick-1 damage formula
    expect([0, 1, 2, 3].map(computeBombRadius)).toEqual([7, 9, 11, 13]);
    expect(computeBombDamage(5, 3, 13)).toBe(10 + Math.floor(5 * 3 * 13 * 0.5));

    // Slow duration 2.25 + 2*Lv -> [4.25, 6.25, 8.25] for Lv 1..3
    expect([1, 2, 3].map(computeSlowDuration)).toEqual([4.25, 6.25, 8.25]);

    // Ally ammo 20 + 18*Lv -> [38, 56, 74] for Lv 1..3
    expect([1, 2, 3].map(computeAllyAmmo)).toEqual([38, 56, 74]);

    const scene = makeOpenScene();
    const state = makeFreshState(scene);
    for (const pw of POWER_IDS) unlockPower(state, pw);
    state.player.statsLevels.PowerBombLevel = 2;
    state.player.statsLevels.PowerSlowLevel = 2;
    state.player.statsLevels.PowerAllyLevel = 2;

    // Without Idols: Bomb stun = 0, Slow = 0.5, Ally spawns 1 drone
    const enemy = makeDummyEnemy({ pos: { x: 3, y: 0 }, hp: 500, maxHp: 500 });
    state.enemies.push(enemy);
    activatePower(state, 'Bomb');
    expect(enemy.stunTimer).toBe(0);
    activatePower(state, 'Slow');
    expect(getSlowFirerateMod(state)).toBe(0.5);
    expect(getSlowPhysicMod(state)).toBe(0.5);
    activatePower(state, 'Ally');
    expect(state.allies.length).toBe(1);

    // With Idols: IdolBomb stuns 3.0s, IdolSlow -> 0.25x, IdolAlly spawns 2nd drone after 0.4s
    state.allies = [];
    state.player.powerCharge = { Bomb: 1, Slow: 1, Ally: 1 };
    grantModule(state, 'IdolBomb', true);
    grantModule(state, 'IdolSlow', true);
    grantModule(state, 'IdolAlly', true);
    activatePower(state, 'Bomb');
    expect(enemy.stunTimer).toBe(POWER_CONSTANTS.idolBombStunDuration);
    activatePower(state, 'Slow');
    expect(getSlowFirerateMod(state)).toBe(0.25);
    expect(getSlowPhysicMod(state)).toBe(0.25);
    const allyStats = computeAllyStats(state, 2);
    expect(allyStats.bulletNumber).toBe(3); // Lv + 1
    expect(allyStats.ammo).toBe(56);
    activatePower(state, 'Ally');
    expect(state.allies.length).toBe(1);
    for (let i = 0; i < 21; i++) {
      stepPowers(state, createNeutralInputFrame(), FIXED_DT, () => {});
    }
    expect(state.allies.length).toBe(2);

    // Verify remaining modules individually
    expect(MODULE_IDS.length).toBe(17);

    // BoostCost: 0.80 -> 0.56 / s
    expect(getBoostEnergyCostPerSec(state.player)).toBeCloseTo(ENERGY_CONSTANTS.boostCostPerSec, 6);
    grantModule(state, 'BoostCost', true);
    expect(getBoostEnergyCostPerSec(state.player)).toBeCloseTo(0.56, 6);

    // HpDrop: 1.0x -> 1.5x
    expect(getHpDropChanceMultiplier(state.player)).toBe(1.0);
    grantModule(state, 'HpDrop', true);
    expect(getHpDropChanceMultiplier(state.player)).toBe(1.5);

    // Overcharge: 0.023 -> 0.030 + powerReloadIntervalMin = 0.35s
    expect(getPowerReloadBaseRate(state.player)).toBe(0.023);
    grantModule(state, 'Overcharge', true);
    expect(getPowerReloadBaseRate(state.player)).toBe(0.03);
    state.player.powerCharge.Bomb = 0;
    state.player.powerReloadCooldown = 0;
    expect(rechargePowersOnHit(state)).toBe(true);
    expect(state.player.powerReloadCooldown).toBe(POWER_CONSTANTS.powerReloadIntervalMin);
    expect(rechargePowersOnHit(state)).toBe(false); // rate-limited!

    // BlueBullet SmoothChance formula
    grantModule(state, 'BlueBullet', true);
    expect(computeBlueBulletSmoothChance(state.player, false)).toBeCloseTo(1 / 1.5, 6);
    expect(computeBlueBulletProcProbability(state.player, false)).toBeCloseTo((4.3 / 1.5) / 100, 6);

    // CollectableScan & Compass
    grantModule(state, 'CollectableScan', true);
    grantModule(state, 'Compass', true);
    expect(findNearbyCollectibles(state, scene, 10).length).toBe(1);
    expect(computeCompassTargets(state, scene).length).toBe(1);

    // PrimordialCrystal & Rage helpers
    grantModule(state, 'PrimordialCrystal', true);
    grantModule(state, 'Rage', true);
    state.player.hpQuarters = state.player.hpMaxQuarters;
    expect(isPrimordialCrystalActive(state.player)).toBe(true);
    expect(isRageActive(state.player)).toBe(false);
    state.player.hpQuarters = 4;
    expect(isPrimordialCrystalActive(state.player)).toBe(false);
    expect(isRageActive(state.player)).toBe(true);

    // FreePower + Retaliation + HearthCrystal + SpiritDash + Teleport ownership -> FindAllModules
    grantModule(state, 'FreePower', true);
    grantModule(state, 'Retaliation', true);
    grantModule(state, 'HearthCrystal', true);
    grantModule(state, 'SpiritDash', true);
    grantModule(state, 'Teleport', true);
    grantModule(state, 'XpGain', false); // owned, not equipped yet
    expect(state.achievements.FindAllModules).toBe(true);
    expect(state.achievements.FindModuleRage).toBe(true);

    // XP curve: 100 XP/level without XpGain, 90 XP/level with XpGain
    const xpStateA = makeFreshState();
    expect(getXpPerLevel(xpStateA.player)).toBe(100);
    expect(grantXp(xpStateA, 90)).toBe(0);
    expect(grantXp(xpStateA, 10)).toBe(1);
    expect(xpStateA.player.level).toBe(2);
    expect(xpStateA.player.statsPoints).toBe(1);

    const xpStateB = makeFreshState();
    grantModule(xpStateB, 'XpGain', true);
    expect(getXpPerLevel(xpStateB.player)).toBe(90);
    expect(grantXp(xpStateB, 90)).toBe(1);
    expect(xpStateB.player.level).toBe(2);
    expect(xpStateB.player.statsPoints).toBe(1);

    // setModuleEquipped refuses unowned modules
    const unownedState = makeFreshState();
    expect(setModuleEquipped(unownedState, 'Rage', true)).toBe(false);

    // useBurst fires exact 14 radial streams
    const burstState = makeFreshState();
    const eff = computeEffectiveStats(burstState.player);
    expect(useBurst(burstState)).toBe(14);
    expect(burstState.bullets[0].damage).toBeCloseTo(
      computeBurstDamage(eff.bulletNumber, eff.bulletDamage, eff.fireRate),
      6,
    );
  });

  it('guarantees bit-for-bit deterministic replay with hashSimState', () => {
    const scene = makeOpenScene();
    const options = createDefaultGameOptions();
    const a = makeFreshState(scene, 0x1337beef);
    const b = makeFreshState(scene, 0x1337beef);
    const c = makeFreshState(scene, 0xdeadbeef);
    for (const s of [a, b, c]) {
      s.player.skills.Dash = true;
      s.player.skills.Boost = true;
      s.player.skills.Supershot = true;
      s.enemies.push(makeDummyEnemy({ pos: { x: 6, y: 0 }, hp: 200, maxHp: 200 }));
    }

    for (let t = 0; t < 150; t++) {
      const inp = createNeutralInputFrame();
      inp.moveX = Math.cos(t * 0.1);
      inp.moveY = Math.sin(t * 0.1);
      inp.aimX = 1;
      inp.aimY = 0;
      inp.fireHeld = t % 2 === 0;
      inp.dashPressed = t === 40 || t === 100;
      inp.boostHeld = t >= 60 && t < 90;

      stepSim(a, inp, options, { getScene: () => scene });
      stepSim(b, inp, options, { getScene: () => scene });
      stepSim(c, inp, options, { getScene: () => scene });

      if (t % 30 === 29) {
        expect(hashSimState(a)).toBe(hashSimState(b));
      }
    }

    expect(hashSimState(a)).toBe(hashSimState(b));
    expect(hashSimState(a)).not.toBe(hashSimState(c));
  });
});
