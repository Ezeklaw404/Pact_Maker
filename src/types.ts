export type StatKind = 'primary' | 'secondary';

export interface StatDef {
  id: string;
  name: string;
  kind: StatKind;
  /** Secondary stats can hang off one primary stat (one primary -> many secondary). */
  parentId?: string;
}

export type RaceEffect =
  | { type: 'xp'; mult: number; statId?: string }
  | { type: 'damageTaken'; mult: number }
  | { type: 'manaCost'; mult: number };

export interface RaceDef {
  id: string;
  name: string;
  notes: string;
  effects: RaceEffect[];
}

/** A skill (grows forever) or technique (grows until mastered). */
export interface AbilityDef {
  id: string;
  name: string;
  kind: 'skill' | 'technique';
  /** Main stat this ability is tied to. */
  statId: string;
  /** Minimum whole stat levels, e.g. { force: 4, area: 2, fire: 1 }. */
  requires: Record<string, number>;
  /** 'auto' unlocks when requirements are met; 'dm' must be granted by the DM. */
  unlock: 'auto' | 'dm';
  apCost: number;
  manaCost: number;
  staminaCost: number;
  /** Optional damage dice rolled when used on other characters, e.g. "2d6+2". */
  damage?: string;
  /** Folder name used to group abilities in lists. */
  folder?: string;
  /** Max level. Techniques default to rules.techniqueCap, skills have no cap. */
  cap?: number;
  notes: string;
}

export interface Target {
  type: 'stat' | 'ability';
  id: string;
}

export interface Pool {
  cur: number;
  max: number;
}

export type PoolKey = 'hp' | 'ap' | 'mana' | 'stamina';

export interface Player {
  id: string;
  name: string;
  raceId: string | null;
  /** statId -> total xp */
  stats: Record<string, number>;
  /** learned abilityId -> total xp */
  abilities: Record<string, number>;
  favoriteStatId: string | null;
  boosts: Boost[];
  hp: Pool;
  ap: Pool;
  mana: Pool;
  stamina: Pool;
  spendableXp: number;
  upkeepAp: number;
  mods: Modifier[];
  gmOnly?: boolean;
  groupId?: string;
}
export interface Modifier {
  id: string;
  name: string;
  value: number;
  on: boolean;
}

export interface Boost {
  id: string;
  name: string;
  mult: number;
  on: boolean;
}

export interface PartyView {
  show: boolean;
  bars: Record<PoolKey, boolean>;
}

export interface Group {
  id: string;
  name: string;
}

export interface Template {
  id: string;
  name: string;
  sheet: Omit<Player, 'id' | 'name' | 'gmOnly' | 'groupId'>;
}

export interface Rules {
  /** XP needed for level 0 -> 1. */
  baseXp: number;
  /** Each next level costs this many times more. */
  growth: number;
  techniqueCap: number;
  /** Standard roll, e.g. "3d6". */
  dice: string;
}

export interface LogEntry {
  id: string;
  ts: number;
  text: string;
}

export interface Campaign {
  id: string;
  name: string;
  rules: Rules;
  combat: boolean;
  stats: StatDef[];
  races: RaceDef[];
  abilities: AbilityDef[];
  players: Player[];
  groups: Group[];
  groupOrder: string[];
  templates: Template[];
  party: PartyView;
  log: LogEntry[];
  rulesText: string;
  createdAt: number;
  updatedAt: number;
  ids?: 2;
  racePreset?: 1;
}
