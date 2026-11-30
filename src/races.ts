import type { AbilityDef, Campaign, Player, RaceDef, RaceEffect } from './types';
import { uid } from './xp';

interface Preset {
  name: string;
  aliases?: string[];
  notes: string;
  effects: (stat: (name: string) => string | undefined) => RaceEffect[];
}

/** Core races. To add one, add an entry here; effects are applied wherever XP, damage or mana costs are worked out. */
const PRESETS: Preset[] = [
  {
    name: 'Human',
    notes: 'Gains 25% more XP.',
    effects: () => [{ type: 'xp', mult: 1.25 }],
  },
  {
    name: 'Dwarf',
    notes: 'Takes 50% less damage.',
    effects: () => [{ type: 'damageTaken', mult: 0.5 }],
  },
  {
    name: 'Half-elf',
    aliases: ['Elf'],
    notes: 'Mana costs are reduced by 50%.',
    effects: () => [{ type: 'manaCost', mult: 0.5 }],
  },
  {
    name: 'Half-Orc',
    notes: 'Doubles the bonuses from Strength.',
    effects: () => [],
  },
  {
    name: 'Deep one',
    notes: 'Gains 26% more XP. Can breathe underwater, but looks like a freak. Warlock affinity.',
    effects: () => [{ type: 'xp', mult: 1.26 }],
  },
  {
    name: 'Lizard',
    notes: 'Nimble: movement is boosted by 50%. Gains 75% of normal Strength XP and 125% of normal Dexterity XP.',
    effects: (stat) => [
      ...(stat('Strength') ? [{ type: 'xp' as const, mult: 0.75, statId: stat('Strength') }] : []),
      ...(stat('Dexterity') ? [{ type: 'xp' as const, mult: 1.25, statId: stat('Dexterity') }] : []),
    ],
  },
];

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Sets the core races once per campaign: existing ones are updated in place, missing ones are added. */
export function applyRacePresets(c: Campaign): Campaign {
  if (c.racePreset === 1) return c;
  const stat = (name: string) => c.stats.find((s) => same(s.name, name))?.id;
  for (const pr of PRESETS) {
    const names = [pr.name, ...(pr.aliases ?? [])];
    const found = c.races.find((r) => names.some((n) => same(r.name, n)));
    const next = { name: pr.name, notes: pr.notes, effects: pr.effects(stat) };
    if (found) Object.assign(found, next);
    else c.races.push({ id: uid(), ...next });
  }
  c.racePreset = 1;
  return c;
}

const effectsOf = (c: Pick<Campaign, 'races'>, p: Player): RaceEffect[] =>
  c.races.find((r) => r.id === p.raceId)?.effects ?? [];

/** XP multiplier from race for a stat (and the secondary stats under it). statId is the target's stat. */
export function raceXpMult(
  c: Pick<Campaign, 'races' | 'stats'>,
  p: Player,
  statId: string | undefined,
): number {
  const parent = c.stats.find((s) => s.id === statId)?.parentId;
  return effectsOf(c, p).reduce(
    (m, e) => (e.type === 'xp' && (!e.statId || e.statId === statId || e.statId === parent) ? m * e.mult : m),
    1,
  );
}

export function damageTaken(c: Pick<Campaign, 'races'>, p: Player, amount: number): number {
  const m = effectsOf(c, p).reduce((n, e) => (e.type === 'damageTaken' ? n * e.mult : n), 1);
  return Math.floor(amount * m);
}

export function manaCost(c: Pick<Campaign, 'races'>, p: Player, def: AbilityDef): number {
  const m = effectsOf(c, p).reduce((n, e) => (e.type === 'manaCost' ? n * e.mult : n), 1);
  return Math.floor(def.manaCost * m);
}

export type { RaceDef };
