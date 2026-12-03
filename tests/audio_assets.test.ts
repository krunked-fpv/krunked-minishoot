import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ACTIVE_ENEMY_FAMILY_IDS,
  NPC_IDS,
  POSTFX_BIOME_IDS,
  RACE_MUSIC_LOOP_SECONDS,
  createEmptyRecord,
  type AssetManifest,
} from '../src/contracts';
import {
  AudioEngine,
  computeRaceProgressRatio,
  computeTownLayersFromFreedNpcs,
  resolveBossMusicClip,
  resolveMusicClipFromState,
} from '../src/audio/AudioEngine';
import {
  PROCEDURAL_MUSIC_TRACKS,
  computeRaceTierFromProgress,
  computeTownStemStates,
  countActiveTownStems,
} from '../src/audio/ProceduralMusic';
import {
  ALL_MUSIC_CLIP_IDS,
  ALL_SFX_IDS,
  BIOME_MUSIC_CLIP_MAP,
  MUSIC_MANIFEST,
  SFX_MANIFEST,
  TOWN_LOOP_SECONDS,
  createManifestAudioResolver,
} from '../src/audio/soundManifest';
import {
  ATLAS_PACK_PADDING,
  BUILTIN_SPRITE_KEYS,
  BUILTIN_SPRITE_SPECS,
  HERO_DASH_FRAME_DIMENSIONS,
  MAX_WEBGL2_SAFE_ATLAS_HEIGHT,
  computeBuiltinAtlasLayout,
} from '../src/assets/ProceduralGouacheAtlas';
import {
  mapManifestToSpriteBindings,
  normalizeRawManifest,
  resolveLogicalSpriteKey,
} from '../src/assets/CustomPackLoader';

function walkTsFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkTsFiles(full));
    else if (entry.name.endsWith('.ts')) out.push(full);
  }
  return out;
}

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

describe('Audio & Assets — 62 SFX, 35 MusicClips, Town 6-Layer, Race 5-Tier, 167 Atlas Packing & Zero ffmpeg', () => {
  it('registers all 62 SfxId and all 35 MusicClipId in manifest & procedural sequencer', () => {
    expect(ALL_SFX_IDS.length).toBe(62);
    expect(ALL_MUSIC_CLIP_IDS.length).toBe(35);

    for (const sfxId of ALL_SFX_IDS) {
      const entry = SFX_MANIFEST[sfxId];
      expect(entry.id).toBe(sfxId);
      expect(entry.volume).toBeGreaterThan(0);
      expect(entry.maxPolyphony).toBeGreaterThanOrEqual(1);
    }

    for (const clipId of ALL_MUSIC_CLIP_IDS) {
      const manifestEntry = MUSIC_MANIFEST[clipId];
      const trackDef = PROCEDURAL_MUSIC_TRACKS[clipId];
      expect(manifestEntry.id).toBe(clipId);
      expect(trackDef.id).toBe(clipId);
      expect(trackDef.bpm).toBeGreaterThan(0);
      expect(trackDef.loopSteps).toBeGreaterThan(0);
      expect(trackDef.chords.length).toBeGreaterThan(0);
      expect(trackDef.layers.length).toBeGreaterThan(0);
    }

    for (const biome of POSTFX_BIOME_IDS) {
      expect(MUSIC_MANIFEST[BIOME_MUSIC_CLIP_MAP[biome]]).toBeDefined();
    }
  });

  it('implements exact 36.09s 6-layer Town progression (TownA..TownE + TownSing for Bard)', () => {
    expect(TOWN_LOOP_SECONDS).toBe(36.09);
    expect(MUSIC_MANIFEST.Town.loopDurationSeconds).toBe(36.09);
    expect(MUSIC_MANIFEST.Town.maxLayers).toBe(6);
    expect(PROCEDURAL_MUSIC_TRACKS.Town.exactLoopSeconds).toBe(36.09);

    expect(computeTownStemStates(0, false)).toEqual({
      TownA: true,
      TownB: false,
      TownC: false,
      TownD: false,
      TownE: false,
      TownSing: false,
    });
    expect(countActiveTownStems(computeTownStemStates(0, false))).toBe(1);
    expect(computeTownLayersFromFreedNpcs(2, false)).toBe(2);
    expect(computeTownLayersFromFreedNpcs(5, false)).toBe(3);
    expect(computeTownLayersFromFreedNpcs(9, false)).toBe(4);
    expect(computeTownLayersFromFreedNpcs(14, false)).toBe(5);
    expect(computeTownLayersFromFreedNpcs(14, true)).toBe(6);
    expect(computeTownStemStates(1, true).TownSing).toBe(true);

    // AudioEngine headless syncMusicFromState updates Town progression cleanly
    const engine = new AudioEngine({ autoBindUnlockListeners: false });
    const freedNpcs = createEmptyRecord(NPC_IDS, false);
    for (const id of NPC_IDS.slice(0, 14)) freedNpcs[id] = true;
    freedNpcs.Bard = true;

    const clip = engine.syncMusicFromState({
      mode: 'Playing',
      biome: 'Town',
      activeBoss: null,
      race: {
        active: false,
        raceId: null,
        timeRemaining: 0,
        durationSeconds: 0,
        nextCheckpointIndex: 0,
        totalCheckpoints: 0,
        completedRaces: {},
      },
      arena: {
        active: false,
        stageIndex: 0,
        waveIndex: 0,
        tookDamageThisStage: false,
        stageCleared: [],
        stageHitless: [],
      },
      freedNpcs,
    });
    expect(clip).toBe('Town');
    expect(engine.getTownLayerCount()).toBe(6);
    expect(engine.getTownStemStates().TownSing).toBe(true);
    engine.dispose();
  });

  it('implements exact 2.7247s 5-tier Race escalation (0.2 / 0.4 / 0.6 / 0.8) & BossFinalA -> BossFinalB switch', () => {
    expect(RACE_MUSIC_LOOP_SECONDS).toBe(2.7247);
    expect(MUSIC_MANIFEST.Race.loopDurationSeconds).toBe(2.7247);
    expect(MUSIC_MANIFEST.Race.maxLayers).toBe(5);
    expect(PROCEDURAL_MUSIC_TRACKS.Race.exactLoopSeconds).toBe(2.7247);

    expect(computeRaceTierFromProgress(0.0)).toBe(1);
    expect(computeRaceTierFromProgress(0.19)).toBe(1);
    expect(computeRaceTierFromProgress(0.2)).toBe(2);
    expect(computeRaceTierFromProgress(0.4)).toBe(3);
    expect(computeRaceTierFromProgress(0.6)).toBe(4);
    expect(computeRaceTierFromProgress(0.8)).toBe(5);
    expect(computeRaceTierFromProgress(1.0)).toBe(5);

    expect(
      computeRaceProgressRatio({
        active: true,
        timeRemaining: 5,
        durationSeconds: 10,
        nextCheckpointIndex: 3,
        totalCheckpoints: 10,
      }),
    ).toBeCloseTo(0.5, 6);

    const engine = new AudioEngine({ autoBindUnlockListeners: false });
    engine.setRaceProgress(0.82);
    expect(engine.getRaceIntensity()).toBe(5);
    engine.setRaceProgress(0.25);
    expect(engine.getRaceIntensity()).toBe(2);

    // BossFinalA -> BossFinalB Form 2 switch + all boss clip mappings
    expect(
      resolveBossMusicClip({ bossId: 'Dungeon5_Boss4', form: 1, fakeDeathTriggered: false }),
    ).toBe('BossFinalA');
    expect(
      resolveBossMusicClip({ bossId: 'Dungeon5_Boss4', form: 2, fakeDeathTriggered: true }),
    ).toBe('BossFinalB');
    expect(
      resolveBossMusicClip({ bossId: 'Snow_BossTrueLast', form: 1, fakeDeathTriggered: false }),
    ).toBe('BossTrueLast');
    expect(
      resolveBossMusicClip({ bossId: 'Dungeon5_Miniboss_DarkerA', form: 1, fakeDeathTriggered: false }),
    ).toBe('BossDarker');
    expect(
      resolveBossMusicClip({ bossId: 'Temple1_Miniboss_ScarabA', form: 1, fakeDeathTriggered: false }),
    ).toBe('BossTemple');
    expect(
      resolveBossMusicClip({ bossId: 'Overworld_Miniboss_Snaker', form: 1, fakeDeathTriggered: false }),
    ).toBe('BossMini');
    expect(
      resolveBossMusicClip({ bossId: 'Dungeon1_Boss1', form: 1, fakeDeathTriggered: false }),
    ).toBe('Boss');

    // Endings & custom FSB5 procedural audio resolver fallback
    const emptyFreed = createEmptyRecord(NPC_IDS, false);
    const baseSync = {
      biome: 'Snow' as const,
      activeBoss: null,
      race: {
        active: false,
        raceId: null,
        timeRemaining: 0,
        durationSeconds: 0,
        nextCheckpointIndex: 0,
        totalCheckpoints: 0,
        completedRaces: {},
      },
      arena: {
        active: false,
        stageIndex: 0,
        waveIndex: 0,
        tookDamageThisStage: false,
        stageCleared: [],
        stageHitless: [],
      },
      freedNpcs: emptyFreed,
    };
    expect(resolveMusicClipFromState({ ...baseSync, mode: 'Victory', defeatedBosses: {} })).toBe('Ending');
    expect(
      resolveMusicClipFromState({
        ...baseSync,
        mode: 'Victory',
        defeatedBosses: { Snow_BossTrueLast: true },
      }),
    ).toBe('EndingTrue');

    const mockManifest: Pick<AssetManifest, 'audio'> = {
      audio: [
        {
          name: 'Overworld',
          pathId: 1,
          sourceFile: 'sharedassets1.assets',
          channels: 2,
          frequency: 44100,
          duration: 60,
          audioFallback: 'procedural',
        },
        {
          name: 'BossFinalB',
          pathId: 2,
          sourceFile: 'sharedassets1.assets',
          channels: 2,
          frequency: 44100,
          duration: 60,
          audioFallback: 'decoded',
          decodedPath: 'audio/BossFinalB.ogg',
        },
      ],
    };
    const resolver = createManifestAudioResolver(mockManifest);
    expect(resolver('Overworld', 'music', ['Overworld'])).toBeNull(); // procedural fallback!
    expect(resolver('BossFinalB', 'music', ['BossFinalB'])).toBe(
      '/__minishoot_pack__/audio/BossFinalB.ogg',
    );
    engine.dispose();
  });

  it('packs all 167 Built-In Gouache atlas keys with 0 overlaps and validates CustomPackLoader mapping', () => {
    expect(BUILTIN_SPRITE_KEYS.length).toBe(167);
    expect(new Set(BUILTIN_SPRITE_KEYS).size).toBe(167);
    expect(BUILTIN_SPRITE_SPECS.length).toBe(167);

    // Exact 5-frame dash barrel-roll squash dimensions
    expect(HERO_DASH_FRAME_DIMENSIONS.map((d) => [d.width, d.height])).toEqual([
      [91, 87],
      [55, 89],
      [38, 89],
      [35, 89],
      [55, 89],
    ]);

    // All 20 enemy families x 3 tiers + Dungeon5BulletBlocker present
    const keySet = new Set(BUILTIN_SPRITE_KEYS);
    for (const fam of ACTIVE_ENEMY_FAMILY_IDS) {
      expect(keySet.has(`enemy_${fam}_t1`)).toBe(true);
      expect(keySet.has(`enemy_${fam}_t2`)).toBe(true);
      expect(keySet.has(`enemy_${fam}_t3`)).toBe(true);
    }
    expect(keySet.has('enemy_Dungeon5BulletBlocker')).toBe(true);
    expect(keySet.has('boss_Boss4_form2')).toBe(true);
    expect(keySet.has('boss_BossTrueLast')).toBe(true);
    expect(keySet.has('boss_dead_shrine')).toBe(true);

    // Verify deterministic shelf-packing has ZERO overlaps & respects 4px gutter bleed
    const layout = computeBuiltinAtlasLayout();
    expect(layout.placements.length).toBe(167);
    expect(layout.padding).toBe(ATLAS_PACK_PADDING);
    expect(layout.height).toBeLessThanOrEqual(MAX_WEBGL2_SAFE_ATLAS_HEIGHT);

    for (let i = 0; i < layout.placements.length; i++) {
      const a = layout.placements[i];
      expect(a.x).toBeGreaterThanOrEqual(layout.padding);
      expect(a.y).toBeGreaterThanOrEqual(layout.padding);
      expect(a.x + a.spec.width + layout.padding).toBeLessThanOrEqual(layout.width);
      expect(a.y + a.spec.height + layout.padding).toBeLessThanOrEqual(layout.height);

      for (let j = i + 1; j < layout.placements.length; j++) {
        const b = layout.placements[j];
        const overlaps =
          a.x < b.x + b.spec.width + layout.padding &&
          a.x + a.spec.width + layout.padding > b.x &&
          a.y < b.y + b.spec.height + layout.padding &&
          a.y + a.spec.height + layout.padding > b.y;
        expect(overlaps).toBe(false);
      }
    }

    // CustomPackLoader alias hygiene & Unity bottom-up Y-flip math
    expect(resolveLogicalSpriteKey('Player')).toBe('ship_lean_0');
    expect(resolveLogicalSpriteKey('PlayerLeanLeft3')).toBe('ship_lean_-3');
    expect(resolveLogicalSpriteKey('PlayerDash3')).toBe('ship_dash_2');
    expect(resolveLogicalSpriteKey('BossTrueLastBlue')).toBe('boss_BossTrueLast');
    expect(resolveLogicalSpriteKey('CheckpointIcon2')).toBeNull(); // UI icon rejected!
    expect(resolveLogicalSpriteKey('IconFamilly')).toBeNull(); // UI icon rejected!
    expect(resolveLogicalSpriteKey('PlayerShadow')).toBeNull(); // Shadow rejected!

    const syntheticManifest = normalizeRawManifest({
      provenance: 'extracted',
      gameVersion: '2021.3.14f1',
      textures: [
        {
          name: 'HeroSheet',
          pathId: '100',
          sourceFile: 'sharedassets2.assets',
          width: 256,
          height: 256,
          format: 4,
          formatName: 'RGBA32',
          decoded: true,
          file: 'textures/HeroSheet_100.png',
        },
      ],
      sprites: [
        {
          name: 'Player',
          pathId: '200',
          sourceFile: 'sharedassets2.assets',
          rect: { x: 10, y: 20, width: 100, height: 100 },
          pivot: { x: 0.5, y: 0.5 },
          pixelsToUnits: 100,
          texturePathId: '100',
        },
      ],
      audio: [
        {
          name: 'Overworld',
          pathId: '300',
          sourceFile: 'sharedassets1.assets',
          channels: 2,
          frequency: 44100,
          duration: 42,
          audioFallback: 'procedural',
        },
      ],
    });
    expect(syntheticManifest).not.toBeNull();
    const bindings = mapManifestToSpriteBindings(syntheticManifest!);
    expect(bindings.ship_lean_0).toBeDefined();
    // Unity bottom-up y=20, h=100 in 256px texture -> top-down canvasY = 256 - (20 + 100) = 136
    expect(bindings.ship_lean_0.cropRect).toEqual({ x: 10, y: 136, w: 100, h: 100 });
  });

  it('contains zero ffmpeg calls anywhere in src/ or tools/', () => {
    const files = [
      ...walkTsFiles(path.resolve(process.cwd(), 'src')),
      ...walkTsFiles(path.resolve(process.cwd(), 'tools')),
    ];
    expect(files.length).toBeGreaterThan(20);
    for (const file of files) {
      const code = stripComments(fs.readFileSync(file, 'utf8'));
      expect(/\bffmpeg\b/i.test(code)).toBe(false);
    }
  });
});
