import type {
  MapRegionId,
  ModuleId,
  NpcId,
  PowerId,
  SceneId,
  SkillId,
} from '../contracts';

/**
 * Clean Krunked localization strings — zero third-party copyrighted brand strings.
 */
export const GAME_TITLE = 'Krunked Minishoot Adventures' as const;
export const GAME_SUBTITLE = 'Storybook Twin-Stick Bullet-Hell Voyage' as const;

export const UI_STRINGS = {
  titlePlay: 'Launch Adventure',
  titleContinue: 'Continue Voyage',
  titleNewGame: 'New Save Slot',
  titleOptions: 'Settings',
  titleCustomPack: 'Load Custom Pack',
  titleUseBuiltin: 'Use Built-In Art',
  titleUseCustom: 'Use Custom Pack',
  pauseResume: 'Resume Flight',
  pauseOptions: 'Settings',
  pauseTitle: 'Return to Title',
  shopBuy: 'Purchase',
  shopSoldOut: 'Purchased',
  shopInsufficient: 'Not enough currency',
  interactPrompt: 'Interact',
  portalLocked: 'Path sealed — key or skill required',
  checkpointSaved: 'Beacon attuned! Vitality restored.',
  gunUnlocked: 'Awakening Cannon equipped! Blast the crystal barrier ahead.',
  levelUp: 'Level Up! +1 Skill Point earned.',
  bossVictory: 'Guardian defeated! Path unsealed.',
  raceStart: 'Race started! Fly through every glowing ring!',
  raceWin: 'Course cleared in record time!',
  raceLose: 'Time expired! Try again from the starting gate.',
  arenaStageClear: 'Arena stage cleared!',
  arenaStageHitless: 'Hitless Perfection! Both medals awarded!',
  greatTreeAwakened: 'The Great Tree awakens! The Forest canopy sings!',
  turtleAwakened: 'Elder Sea Turtle awakens along the Sunlit Coast!',
  towerFifthFloorFall: 'Skyward Plunge! Dropped from the 5th tier of Starlight Spire!',
  doubleSecretFound: 'Secret behind a secret! Hidden Energy Core discovered!',
} as const;

export const REGION_NAMES: Record<MapRegionId, string> = {
  Green: 'Emerald Meadows',
  Beach: 'Sunlit Coast',
  Abyss: 'Starless Abyss',
  Forest: 'Whispering Grove',
  Desert: 'Amber Dunes',
  Swamp: 'Gloomfen Marsh',
  SunkenCity: 'Sunken Ruins',
  Junkyard: 'Scrapyard Basin',
};

export const SCENE_NAMES: Record<SceneId, string> = {
  '-Main': 'Title Sanctuary',
  '-GlobalObjects': 'Core Registry',
  Overworld: 'Emerald Overworld',
  Cave: 'Awakening Cavern',
  CaveExtra: 'Hidden Grotto',
  CaveArena: 'Cavern Arena',
  Tower: 'Starlight Spire',
  Dungeon1: 'Crystal Keep (Dungeon I)',
  Dungeon2: 'Gale Bastion (Dungeon II)',
  Dungeon3: 'Dune Citadel (Dungeon III)',
  Dungeon4: 'Monument of Silence (Dungeon IV)',
  Dungeon5: 'Abyssal Sanctum (Dungeon V)',
  Temple1: 'Temple of Protection',
  Temple2: 'Temple of Time',
  Temple3: 'Temple of Spirits',
  Snow: 'Frostcrown Summit',
};

export const SKILL_COPY: Record<SkillId, { readonly name: string; readonly description: string }> = {
  Boost: {
    name: 'Afterburner Boost',
    description: 'Hold Boost to surge forward at 18-22 u/s using Energy.',
  },
  Dash: {
    name: 'Barrel-Roll Dash',
    description: 'Tap Dash for an instant zero-energy burst across gaps and hazards.',
  },
  Supershot: {
    name: 'Hyper Supershot',
    description: 'Channel Energy into high-caliber multi-stream barrages (up to 11 streams).',
  },
  Hover: {
    name: 'Hydro Hover',
    description: 'Glide effortlessly across deep waters at 14 u/s without sinking.',
  },
};

export const POWER_COPY: Record<PowerId, { readonly name: string; readonly description: string }> = {
  Bomb: {
    name: 'Power of Protection',
    description: 'Unleashes an expanding crystal shockwave that erases enemy fire and damages foes.',
  },
  Slow: {
    name: 'Power of Time',
    description: 'Bends time around hostile ships and bullets while keeping your starship nimble.',
  },
  Ally: {
    name: 'Power of Spirits',
    description: 'Summons an autonomous wingmate drone that tracks and fires upon nearby threats.',
  },
};

export const MODULE_COPY: Record<ModuleId, { readonly name: string; readonly description: string }> = {
  IdolBomb: {
    name: 'Idol of Protection',
    description: 'Bomb shockwaves stun enemies for 3.0 seconds.',
  },
  IdolSlow: {
    name: 'Idol of Time',
    description: 'Deepens Slow dilation from 50% down to 25% speed.',
  },
  IdolAlly: {
    name: 'Idol of Spirits',
    description: 'Deploys a second Ally drone 0.4s after activating Power of Spirits.',
  },
  BoostCost: {
    name: 'Aether Thruster Coil',
    description: 'Cuts Boost energy drain by 30% (0.80 -> 0.56 per second).',
  },
  XpGain: {
    name: 'Scholar Prism',
    description: 'Reduces XP required per level from 100 to 90.',
  },
  HpDrop: {
    name: 'Crimson Dew Charm',
    description: 'Increases enemy heart crystal drop rate by 50%.',
  },
  PrimordialCrystal: {
    name: 'Primordial Crystal',
    description: 'At full HP, fires a massive 19x-damage non-homing starlight slug.',
  },
  HearthCrystal: {
    name: 'Hearth Crystal',
    description: '15% chance to negate incoming damage completely.',
  },
  SpiritDash: {
    name: 'Spirit Dash',
    description: 'Renders your ship intangible to enemy projectiles while dashing.',
  },
  BlueBullet: {
    name: 'Frostbolt Core',
    description: 'Primary & Supershot hits gain a chance to stun enemies for 1.2 seconds.',
  },
  Overcharge: {
    name: 'Overcharge Capacitor',
    description: 'Accelerates Power recharge rate (0.023 -> 0.030).',
  },
  CollectableScan: {
    name: 'Treasure Scanner',
    description: 'Marks hidden pickups and secrets on your HUD and map.',
  },
  Rage: {
    name: 'Ember Rage',
    description: 'At low HP, grants 1.4x bullet damage and 2.5x critical chance.',
  },
  Retaliation: {
    name: 'Retaliation Nova',
    description: 'Taking non-lethal damage triggers a 14-stream radial blast.',
  },
  FreePower: {
    name: 'Aether Catalyst',
    description: '15% chance for Power activations to cost zero charge.',
  },
  Compass: {
    name: 'Starlight Compass',
    description: 'Guides you toward shrines, bosses, and unrescued allies.',
  },
  Teleport: {
    name: 'Recall Beacon',
    description: 'Hold Teleport in safe areas to warp between discovered beacons.',
  },
};

export const NPC_NAMES: Record<NpcId, string> = {
  Familly1: 'Pip the Villager',
  Familly2: 'Milo the Villager',
  Familly3: 'Nora the Villager',
  Blacksmith: 'Ember Blacksmith',
  Academician: 'Sage Archivist',
  Explorer: 'Compass Scout',
  MercantHub: 'Town Outfitter',
  UnchosenPurple: 'Violet Wanderer',
  UnchosenBlue: 'Cerulean Wanderer',
  UnchosenPurpleSnow: 'Summit Shade',
  MercantFrogger: 'Marsh Peddler',
  _Ermit: 'Grotto Hermit',
  PrimordialScarab: 'Primordial Scarab',
  Tiny: 'Tiny Sprout',
  Healer: 'Bloom Healer',
  MercantBush: 'Briar Peddler',
  MercantJar: 'Pottery Peddler',
  Turtle: 'Elder Sea Turtle',
  ScarabCollector: 'Scarab Curator',
  Bard: 'Meadow Bard',
};

export const LORE_TABLET_ENTRIES: readonly { readonly id: string; readonly title: string; readonly body: string }[] = [
  {
    id: 'LorePickup1',
    title: 'Tablet I — The Slumbering Vessel',
    body: 'Beneath the emerald meadows, a tiny starship waited inside warm stone until the village bell fell silent.',
  },
  {
    id: 'LorePickup2',
    title: 'Tablet II — Three Sacred Temples',
    body: 'Protection, Time, and Spirits: three shrines guard the ancient powers forged to shield the valley.',
  },
  {
    id: 'LorePickup3',
    title: 'Tablet III — The Sunken Spire',
    body: 'When the dark tide surged, the artisans sealed their relics beneath emerald waters and desert dunes.',
  },
  {
    id: 'LorePickup4',
    title: 'Tablet IV — Monument of Silence',
    body: 'In the fourth keep, only a fallen guardian remains — a solemn reminder of what stirs beyond the Abyss.',
  },
  {
    id: 'LorePickup5',
    title: 'Tablet V — Crown Beyond Winter',
    body: 'Above the Starlight Spire and the starless plateau, the Primordial Architect sleeps beneath alpine aurora awaiting dawn.',
  },
] as const;

export function getModuleLabel(id: ModuleId): string {
  return MODULE_COPY[id].name;
}

export function getSkillLabel(id: SkillId): string {
  return SKILL_COPY[id].name;
}

export function getPowerLabel(id: PowerId): string {
  return POWER_COPY[id].name;
}
