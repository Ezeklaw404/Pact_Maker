import { sectionOrder } from './groups';
import { opaqueIds } from './ids';
import { applyRacePresets } from './races';
import type { Campaign, Player } from './types';
import { uid } from './xp';

/** Fills in fields that older saved campaigns don't have yet. */
export function migrate(c: Campaign): Campaign {
  opaqueIds(c);
  for (const r of c.races) r.effects ??= [];
  applyRacePresets(c);
  c.groups ??= [];
  c.groupOrder = sectionOrder(c);
  c.templates ??= [];
  c.party ??= { show: true, bars: { hp: true, mana: true, stamina: true, ap: true } };
  for (const a of c.abilities) a.staminaCost ??= 0;

  for (const t of c.templates) {
    t.sheet.stamina ??= { cur: 10, max: 10 };
    t.sheet.upkeepAp ??= 3;
    t.sheet.mods ??= [];
    upgradeBoosts(t.sheet);
  }
  for (const p of c.players) {
    p.stamina ??= { cur: 10, max: 10 };
    p.upkeepAp ??= 3;
    p.mods ??= [];
    upgradeBoosts(p);
    p.hp ??= { cur: 10, max: 10 };
    p.mana ??= { cur: 10, max: 10 };
    p.ap ??= { cur: 6, max: 6 };
    if (p.ap.max === 0) p.ap = { cur: 6, max: 6 };
  }
  return c;
}

function upgradeBoosts(p: Pick<Player, 'boosts'>) {
  const old = (p as unknown as { misc?: { on: boolean; mult: number } }).misc;
  p.boosts ??= old && (old.on || old.mult !== 1.5) ? [{ id: uid(), name: 'Misc boost', mult: old.mult, on: old.on }] : [];
  delete (p as unknown as { misc?: unknown }).misc;
}
