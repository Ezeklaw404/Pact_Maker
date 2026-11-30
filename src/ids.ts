import type { Campaign, Player } from './types';
import { uid } from './xp';

type IdMap = Map<string, string>;

function remap<T extends { id: string }>(items: T[], used: Set<string>): IdMap {
  const map: IdMap = new Map();
  for (const item of items) {
    let id = uid();
    while (used.has(id)) id = uid();
    used.add(id);
    map.set(item.id, id);
    item.id = id;
  }
  return map;
}

function rekey(rec: Record<string, number>, map: IdMap) {
  for (const [k, v] of Object.entries({ ...rec })) {
    if (!map.has(k)) continue;
    delete rec[k];
    rec[map.get(k)!] = v;
  }
}

export function opaqueIds(c: Campaign): Campaign {
  if (c.ids === 2) return c;
  const used = new Set<string>();
  const stats = remap(c.stats, used);
  const races = remap(c.races, used);
  const abilities = remap(c.abilities, used);
  for (const s of c.stats) if (s.parentId) s.parentId = stats.get(s.parentId) ?? s.parentId;
  for (const a of c.abilities) {
    a.statId = stats.get(a.statId) ?? a.statId;
    const req: Record<string, number> = {};
    for (const [k, v] of Object.entries(a.requires)) req[stats.get(k) ?? abilities.get(k) ?? k] = v;
    a.requires = req;
  }
  const sheets: Pick<Player, 'raceId' | 'stats' | 'abilities' | 'favoriteStatId'>[] = [
    ...c.players,
    ...(c.templates ?? []).map((t) => t.sheet),
  ];
  for (const p of sheets) {
    if (p.raceId) p.raceId = races.get(p.raceId) ?? p.raceId;
    if (p.favoriteStatId) p.favoriteStatId = stats.get(p.favoriteStatId) ?? p.favoriteStatId;
    rekey(p.stats, stats);
    rekey(p.abilities, abilities);
  }
  c.ids = 2;
  return c;
}
