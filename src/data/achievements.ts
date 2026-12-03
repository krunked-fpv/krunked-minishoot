import {
  ACHIEVEMENT_IDS,
  type AchievementDef,
  type AchievementId,
} from '../contracts';

/**
 * All 34 canonical achievements matching ACHIEVEMENT_IDS 1:1.
 */
export const ACHIEVEMENTS: Record<AchievementId, AchievementDef> = {
  BeatBoss1: {
    id: 'BeatBoss1',
    title: 'Crystal Shatterer',
    description: 'Defeat the Crystalline Warden in Dungeon 1.',
  },
  BeatBoss2: {
    id: 'BeatBoss2',
    title: 'Wing Clipper',
    description: 'Defeat the Twin-Wing Sentinel in Dungeon 2.',
  },
  BeatBoss3: {
    id: 'BeatBoss3',
    title: 'Dune Breaker',
    description: 'Defeat the Dune Dreadnought in Dungeon 3.',
  },
  BeatBossBeach: {
    id: 'BeatBossBeach',
    title: 'Shell Cracker',
    description: 'Defeat the Tide Sheller along the sunlit shore.',
  },
  BeatBossFinal: {
    id: 'BeatBossFinal',
    title: 'Sovereign Toppled',
    description: 'Defeat the Abyssal Sovereign inside Dungeon 5.',
  },
  BeatBossSnaker: {
    id: 'BeatBossSnaker',
    title: 'Serpent Tamer',
    description: 'Defeat the Meadow Snaker in the Overworld.',
  },
  BeatBossTrueLast: {
    id: 'BeatBossTrueLast',
    title: 'Dawn Beyond Snow',
    description: 'Cleanse the Primordial Architect atop the Snow peak.',
    hidden: true,
  },
  CompleteGameEasy: {
    id: 'CompleteGameEasy',
    title: 'Voyager’s Triumph',
    description: 'Complete the adventure on Explorer difficulty or higher.',
  },
  CompleteGameNormal: {
    id: 'CompleteGameNormal',
    title: 'Ace Pilot',
    description: 'Complete the adventure on Original difficulty or higher.',
  },
  CompleteGameHard: {
    id: 'CompleteGameHard',
    title: 'Bullet-Hell Legend',
    description: 'Complete the adventure on Advanced difficulty.',
  },
  CompleteArena: {
    id: 'CompleteArena',
    title: 'Arena Champion',
    description: 'Clear all 10 stages of the Cavern Arena.',
  },
  DestroyBigEnemies: {
    id: 'DestroyBigEnemies',
    title: 'Giant Slayer',
    description: 'Defeat 25 Size-3 heavyweight adversaries.',
  },
  DestroyCoconuts: {
    id: 'DestroyCoconuts',
    title: 'Shoreline Harvest',
    description: 'Blast 20 coconuts scattered across the coastal groves.',
  },
  DestroyHouseJars: {
    id: 'DestroyHouseJars',
    title: 'Pottery Menace',
    description: 'Smash 6 decorative jars inside Town cottages and cavern shops.',
  },
  DowngradeOnce: {
    id: 'DowngradeOnce',
    title: 'Fresh Configuration',
    description: 'Refund a Skill Point using free stat respec.',
  },
  FallInWater: {
    id: 'FallInWater',
    title: 'Cold Splash',
    description: 'Plunge into deep water before mastering Hover.',
  },
  FallFrom5thFloor: {
    id: 'FallFrom5thFloor',
    title: 'Skyward Plunge',
    description: 'Drop from the fifth tier of the Spire Tower.',
    hidden: true,
  },
  Find3Scarab: {
    id: 'Find3Scarab',
    title: 'Gilded Trio',
    description: 'Catch 3 elusive golden Scarabs.',
  },
  FreeAllNpc: {
    id: 'FreeAllNpc',
    title: 'Village Reborn',
    description: 'Rescue every crystallized friend across the realm.',
  },
  FindAllScarabs: {
    id: 'FindAllScarabs',
    title: 'Master Collector',
    description: 'Catch all 18 golden Scarabs.',
  },
  FindAllModules: {
    id: 'FindAllModules',
    title: 'Full Loadout',
    description: 'Acquire all 17 ship Modules.',
  },
  FindModuleRage: {
    id: 'FindModuleRage',
    title: 'Ember Heart',
    description: 'Discover the hidden Rage module.',
    hidden: true,
  },
  FindEnergyMaxInDoubleSecret: {
    id: 'FindEnergyMaxInDoubleSecret',
    title: 'Secret Behind a Secret',
    description: 'Uncover the hidden Energy Core inside a double-secret chamber.',
    hidden: true,
  },
  ListenBard: {
    id: 'ListenBard',
    title: 'Storybook Serenade',
    description: 'Pause in Town to enjoy the Bard’s full melody.',
  },
  MeetPrimordialScarab: {
    id: 'MeetPrimordialScarab',
    title: 'Ancient Encounter',
    description: 'Meet the Primordial Scarab in its hidden sanctum.',
    hidden: true,
  },
  ReadAllLore: {
    id: 'ReadAllLore',
    title: 'Archivist of Light',
    description: 'Discover and decipher all 5 ancient Lore Tablets.',
  },
  ReuniteFamilly: {
    id: 'ReuniteFamilly',
    title: 'Homecoming',
    description: 'Reunite all three members of the village family in Town.',
  },
  UseGun: {
    id: 'UseGun',
    title: 'First Spark',
    description: 'Claim the Awakening Cannon in the Cave and fire your first shot.',
  },
  WakeUpTree: {
    id: 'WakeUpTree',
    title: 'Whispering Canopy',
    description: 'Awaken the slumbering Great Tree in the Forest.',
  },
  WakeUpTurtle: {
    id: 'WakeUpTurtle',
    title: 'Ancient Mariner',
    description: 'Awaken the Giant Turtle resting in the bay.',
  },
  WinRace: {
    id: 'WinRace',
    title: 'Jetstream',
    description: 'Finish any checkpoint race before the music loop expires.',
  },
  WinAllRaces: {
    id: 'WinAllRaces',
    title: 'Grand Prix Ace',
    description: 'Win all 5 checkpoint races across the world.',
  },
  TheEnd: {
    id: 'TheEnd',
    title: 'Starlight Restored',
    description: 'Reach the ending and watch the credits roll.',
  },
  AllArenaMedals: {
    id: 'AllArenaMedals',
    title: 'Untouchable Virtuoso',
    description: 'Earn all 20 medals (Standard + Hitless) across all 10 Arena stages.',
  },
} as const;

export const ACHIEVEMENT_DEFS: Record<AchievementId, AchievementDef> = ACHIEVEMENTS;

export const ALL_ACHIEVEMENT_LIST: readonly AchievementDef[] = ACHIEVEMENT_IDS.map(
  (id) => ACHIEVEMENTS[id],
);

export function getAchievementDef(id: AchievementId): AchievementDef {
  return ACHIEVEMENTS[id];
}
