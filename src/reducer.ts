import { sectionOrder, UNGROUPED } from './groups';
import type { AbilityDef, Campaign, PartyView, Player, PoolKey, StatKind, Target, Template } from './types';
import { newPlayer } from './defaults';
import { damageTaken, manaCost } from './races';
import {
  canSpendOn,
  clampAbilityXp,
  formatLevel,
  isUnlocked,
  multiplier,
  round4,
  spendRoom,
  targetName,
  uid,
  useBlocker,
} from './xp';
export type Action =
  | { type: 'award'; playerIds: string[]; targets: Target[]; base: number }
  | { type: 'setXp'; playerId: string; target: Target; xp: number }
  | { type: 'grantSpendable'; playerIds: string[]; amount: number }
  | { type: 'rest'; playerIds: string[]; hpPct: number; manaPct: number; staminaPct: number; ap: number }
  | { type: 'spend'; playerId: string; target: Target; amount: number }
  | { type: 'toggleCombat' }
  | { type: 'setFavorite'; playerId: string; statId: string | null }
  | { type: 'addBoost'; playerId: string; name: string; mult: number }
  | { type: 'toggleBoost'; playerId: string; boostId: string }
  | { type: 'removeBoost'; playerId: string; boostId: string }
  | { type: 'setPool'; playerId: string; pool: PoolKey; cur?: number; max?: number }
  | { type: 'addPlayer'; name: string; gmOnly?: boolean }
  | { type: 'removePlayer'; playerId: string }
  | { type: 'renamePlayer'; playerId: string; name: string }
  | { type: 'setRace'; playerId: string; raceId: string | null }
  | { type: 'use'; playerId: string; abilityId: string; targetIds?: string[]; damage?: number }
  | { type: 'upkeep'; playerIds: string[] }
  | { type: 'addMod'; playerId: string; name: string; value: number }
  | { type: 'toggleMod'; playerId: string; modId: string }
  | { type: 'removeMod'; playerId: string; modId: string }
  | { type: 'setParty'; party: Partial<Pick<PartyView, 'show'>> & { bars?: Partial<PartyView['bars']> } }
  | { type: 'learn'; playerId: string; abilityId: string }
  | { type: 'forget'; playerId: string; abilityId: string }
  | { type: 'addStat'; name: string; kind: StatKind; parentId?: string }
  | { type: 'addRace'; name: string }
  | { type: 'addAbility'; def: Omit<AbilityDef, 'id'> }
  | { type: 'setRulesText'; text: string }
  | { type: 'setDice'; dice: string }
  | { type: 'editStat'; id: string; name?: string; parentId?: string | null }
  | { type: 'editRace'; id: string; name?: string; notes?: string }
  | { type: 'editAbility'; id: string; patch: Partial<Omit<AbilityDef, 'id'>> }
  | { type: 'deleteStat'; id: string }
  | { type: 'deleteRace'; id: string }
  | { type: 'deleteAbility'; id: string }
  | { type: 'duplicate'; playerIds: string[]; count: number }
  | { type: 'addGroup'; name: string }
  | { type: 'renameGroup'; groupId: string; name: string }
  | { type: 'removeGroup'; groupId: string }
  | { type: 'placeCards'; playerIds: string[]; groupId: string | null; beforeId?: string | null }
  | { type: 'newGroup'; playerIds: string[]; name?: string; after?: string }
  | { type: 'moveSection'; id: string; beforeId: string | null }
  | { type: 'saveTemplate'; playerIds: string[] }
  | { type: 'spawnTemplate'; templateId: string; count: number; groupId?: string | null }
  | { type: 'removeTemplate'; templateId: string }
  | { type: 'renameCampaign'; name: string };

const MAX_LOG = 500;

function log(c: Campaign, text: string) {
  c.log.push({ id: uid(), ts: Date.now(), text });
  if (c.log.length > MAX_LOG) c.log.splice(0, c.log.length - MAX_LOG);
}

function findPlayer(c: Campaign, id: string): Player | undefined {
  return c.players.find((p) => p.id === id);
}

function addToTarget(c: Campaign, p: Player, t: Target, gain: number) {
  if (t.type === 'stat') {
    p.stats[t.id] = round4((p.stats[t.id] ?? 0) + gain);
  } else {
    const def = c.abilities.find((a) => a.id === t.id);
    if (!def) return;
    p.abilities[t.id] = clampAbilityXp(def, round4((p.abilities[t.id] ?? 0) + gain), c.rules);
  }
}

function currentXp(p: Player, t: Target): number {
  return t.type === 'stat' ? (p.stats[t.id] ?? 0) : (p.abilities[t.id] ?? 0);
}

function applyAward(c: Campaign, p: Player, targets: Target[], base: number): string[] {
  const parts: string[] = [];
  for (const t of targets) {
    if (t.type === 'ability') {
      const def = c.abilities.find((a) => a.id === t.id);
      if (!def || !isUnlocked(c, p, def)) continue;
    }
    const gain = round4(base * multiplier(c, p, t));
    if (gain === 0) continue;
    addToTarget(c, p, t, gain);
    parts.push(`${targetName(c, t)} +${gain}`);
    if (t.type === 'ability') {
      const def = c.abilities.find((a) => a.id === t.id);
      const linked = new Set([...(def ? [def.statId] : []), ...Object.keys(def?.requires ?? {})]);
      for (const id of linked) {
        const isStat = c.stats.some((x) => x.id === id);
        const other = isStat ? null : c.abilities.find((a) => a.id === id);
        if (!isStat && (!other || !isUnlocked(c, p, other))) continue;
        const lt: Target = { type: isStat ? 'stat' : 'ability', id };
        const g = round4(base * multiplier(c, p, lt));
        if (g === 0) continue;
        addToTarget(c, p, lt, g);
        parts.push(`${targetName(c, lt)} +${g}`);
      }
    }
  }
  return parts;
}

const POOL_LABEL: Record<PoolKey, string> = { hp: 'HP', ap: 'AP', mana: 'Mana', stamina: 'Stamina' };

const baseName = (name: string) => name.replace(/\s+\d+$/, '');
const clampCount = (n: number) => Math.max(1, Math.min(50, Math.floor(n) || 1));

function nextNames(c: Campaign, base: string, count: number): string[] {
  const re = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: (\\d+))?$`);
  const nums = c.players.flatMap((p) => {
    const m = p.name.match(re);
    return m ? [m[1] ? Number(m[1]) : 1] : [];
  });
  if (!nums.length && count === 1) return [base];
  const start = Math.max(0, ...nums) + 1;
  return Array.from({ length: count }, (_, i) => `${base} ${start + i}`);
}

const copyBase = (p: Player) => (p.gmOnly ? baseName(p.name) : `${p.name} (copy)`);

function insertSection(c: Campaign, id: string, after?: string) {
  const order = sectionOrder(c).filter((x) => x !== id);
  const i = after ? order.indexOf(after) : -1;
  if (i >= 0) order.splice(i + 1, 0, id);
  else if (order[order.length - 1] === UNGROUPED) order.splice(order.length - 1, 0, id);
  else order.push(id);
  c.groupOrder = order;
}

function sheetOf(p: Player): Template['sheet'] {
  const { id, name, gmOnly, groupId, ...sheet } = structuredClone(p);
  return sheet;
}

function spawn(c: Campaign, sheet: Template['sheet'], base: string, count: number, groupId?: string | null): string[] {
  const names = nextNames(c, base, count);
  for (const name of names) {
    const p: Player = { ...structuredClone(sheet), id: uid(), name, gmOnly: true };
    p.hp.cur = p.hp.max;
    p.ap.cur = p.ap.max;
    p.mana.cur = p.mana.max;
    if (groupId && c.groups.some((g) => g.id === groupId)) p.groupId = groupId;
    c.players.push(p);
  }
  return names;
}

export function reduce(prev: Campaign, action: Action): Campaign {
  const c = structuredClone(prev);
  c.updatedAt = Date.now();

  switch (action.type) {
    case 'award': {
      let changed = false;
      for (const pid of action.playerIds) {
        const p = findPlayer(c, pid);
        if (!p) continue;
        const parts = applyAward(c, p, action.targets, action.base);
        if (parts.length) {
          log(c, `${p.name}: ${parts.join(', ')}`);
          changed = true;
        }
      }
      return changed ? c : prev;
    }

    case 'setXp': {
      const p = findPlayer(c, action.playerId);
      if (!p) return prev;
      const xp = Math.max(0, round4(action.xp));
      if (action.target.type === 'stat') p.stats[action.target.id] = xp;
      else {
        const def = c.abilities.find((a) => a.id === action.target.id);
        if (!def) return prev;
        p.abilities[def.id] = clampAbilityXp(def, xp, c.rules);
      }
      log(
        c,
        `${p.name}: ${targetName(c, action.target)} set to ${formatLevel(currentXp(p, action.target), c.rules)} (manual edit)`,
      );
      return c;
    }

    case 'grantSpendable': {
      const names: string[] = [];
      for (const pid of action.playerIds) {
        const p = findPlayer(c, pid);
        if (!p) continue;
        p.spendableXp = Math.max(0, round4(p.spendableXp + action.amount));
        names.push(p.name);
      }
      if (!names.length) return prev;
      log(c, `Spendable XP ${action.amount >= 0 ? '+' : ''}${action.amount}: ${names.join(', ')}`);
      return c;
    }

    case 'spend': {
      const p = findPlayer(c, action.playerId);
      if (!p || action.amount <= 0 || action.amount > p.spendableXp || !canSpendOn(c, p, action.target)) return prev;
      const mult = multiplier(c, p, action.target);
      const gain = Math.min(round4(action.amount * mult), spendRoom(c, action.target, currentXp(p, action.target)));
      if (gain <= 0) return prev;
      const used = round4(gain / mult);
      p.spendableXp = round4(p.spendableXp - used);
      addToTarget(c, p, action.target, gain);
      log(c, `${p.name} spent ${used} XP on ${targetName(c, action.target)} (+${gain})`);
      return c;
    }
    case 'duplicate': {
      const count = clampCount(action.count);
      const names: string[] = [];
      for (const pid of action.playerIds) {
        const p = findPlayer(c, pid);
        if (p) names.push(...spawn(c, sheetOf(p), copyBase(p), count, p.groupId));
      }
      if (!names.length) return prev;
      log(c, `Copied: ${names.join(', ')}`);
      return c;
    }

    case 'addGroup': {
      const name = action.name.trim();
      if (!name) return prev;
      const id = uid();
      c.groups.push({ id, name });
      insertSection(c, id);
      return c;
    }

    case 'renameGroup': {
      const g = c.groups.find((x) => x.id === action.groupId);
      const name = action.name.trim();
      if (!g || !name || name === g.name) return prev;
      g.name = name;
      return c;
    }

    case 'removeGroup': {
      if (!c.groups.some((g) => g.id === action.groupId)) return prev;
      c.groups = c.groups.filter((g) => g.id !== action.groupId);
      c.groupOrder = sectionOrder(c);
      for (const p of c.players) if (p.groupId === action.groupId) delete p.groupId;
      return c;
    }

    case 'placeCards': {
      if (action.groupId && !c.groups.some((g) => g.id === action.groupId)) return prev;
      const moved = c.players.filter((p) => action.playerIds.includes(p.id));
      if (!moved.length) return prev;
      const before = c.players.map((p) => `${p.id}:${p.groupId ?? ''}`).join();
      const rest = c.players.filter((p) => !action.playerIds.includes(p.id));
      for (const p of moved) {
        if (action.groupId) p.groupId = action.groupId;
        else delete p.groupId;
      }
      const at = action.beforeId ? rest.findIndex((p) => p.id === action.beforeId) : -1;
      rest.splice(at < 0 ? rest.length : at, 0, ...moved);
      c.players = rest;
      return c.players.map((p) => `${p.id}:${p.groupId ?? ''}`).join() === before ? prev : c;
    }

    case 'newGroup': {
      const members = action.playerIds.map((id) => findPlayer(c, id)).filter((p): p is Player => !!p);
      const name = action.name?.trim() || `Group ${c.groups.length + 1}`;
      const group = { id: uid(), name };
      c.groups.push(group);
      insertSection(c, group.id, action.after);
      for (const p of members) p.groupId = group.id;
      return c;
    }

    case 'moveSection': {
      const order = sectionOrder(c);
      if (!order.includes(action.id) || action.id === action.beforeId) return prev;
      const rest = order.filter((x) => x !== action.id);
      const at = action.beforeId ? rest.indexOf(action.beforeId) : -1;
      rest.splice(at < 0 ? rest.length : at, 0, action.id);
      if (rest.join() === order.join()) return prev;
      c.groupOrder = rest;
      return c;
    }

    case 'saveTemplate': {
      const saved: string[] = [];
      for (const pid of action.playerIds) {
        const p = findPlayer(c, pid);
        if (!p) continue;
        const name = p.gmOnly ? baseName(p.name) : p.name;
        const t: Template = { id: uid(), name, sheet: sheetOf(p) };
        const i = c.templates.findIndex((x) => x.name === name);
        if (i >= 0) c.templates[i] = { ...t, id: c.templates[i].id };
        else c.templates.push(t);
        saved.push(name);
      }
      if (!saved.length) return prev;
      log(c, `Template saved: ${saved.join(', ')}`);
      return c;
    }

    case 'spawnTemplate': {
      const t = c.templates.find((x) => x.id === action.templateId);
      if (!t) return prev;
      const names = spawn(c, t.sheet, t.name, clampCount(action.count), action.groupId);
      log(c, `Spawned ${names.join(', ')}`);
      return c;
    }

    case 'removeTemplate': {
      if (!c.templates.some((t) => t.id === action.templateId)) return prev;
      c.templates = c.templates.filter((t) => t.id !== action.templateId);
      return c;
    }

    case 'toggleCombat': {
      c.combat = !c.combat;
      log(c, c.combat ? 'Combat started (3x XP for everyone)' : 'Combat ended');
      return c;
    }

    case 'setFavorite': {
      const p = findPlayer(c, action.playerId);
      if (!p) return prev;
      if (action.statId !== null && c.stats.find((s) => s.id === action.statId)?.kind !== 'primary') return prev;
      p.favoriteStatId = action.statId;
      log(
        c,
        `${p.name}: favorite stat ${action.statId ? targetName(c, { type: 'stat', id: action.statId }) : 'cleared'}`,
      );
      return c;
    }

    case 'addBoost': {
      const p = findPlayer(c, action.playerId);
      const name = action.name.trim();
      if (!p || !name || !(action.mult > 0)) return prev;
      p.boosts.push({ id: uid(), name, mult: action.mult, on: true });
      log(c, `${p.name}: boost ${name} (${action.mult}x)`);
      return c;
    }

    case 'toggleBoost': {
      const b = findPlayer(c, action.playerId)?.boosts.find((x) => x.id === action.boostId);
      if (!b) return prev;
      b.on = !b.on;
      return c;
    }

    case 'removeBoost': {
      const p = findPlayer(c, action.playerId);
      if (!p) return prev;
      p.boosts = p.boosts.filter((x) => x.id !== action.boostId);
      return c;
    }

    case 'setPool': {
      const p = findPlayer(c, action.playerId);
      if (!p) return prev;
      const pool = p[action.pool];
      if (action.max !== undefined) pool.max = Math.max(0, Math.round(action.max));
      if (action.cur !== undefined) pool.cur = Math.round(action.cur);
      pool.cur = Math.max(0, Math.min(pool.cur, pool.max));
      log(c, `${p.name}: ${POOL_LABEL[action.pool]} ${pool.cur}/${pool.max}`);
      return c;
    }

    case 'rest': {
      const names: string[] = [];
      for (const pid of action.playerIds) {
        const p = findPlayer(c, pid);
        if (!p) continue;
        const gain = (pool: { cur: number; max: number }, pct: number) =>
          (pool.cur = Math.min(pool.max, pool.cur + Math.ceil((pool.max * Math.max(0, pct)) / 100)));
        gain(p.hp, action.hpPct);
        gain(p.mana, action.manaPct);
        gain(p.stamina, action.staminaPct);
        p.ap.cur = Math.min(p.ap.max, p.ap.cur + Math.max(0, Math.round(action.ap)));
        names.push(p.name);
      }
      if (!names.length) return prev;
      log(
        c,
        `Rest (${action.hpPct}% HP, ${action.manaPct}% mana, ${action.staminaPct}% stamina, +${action.ap} AP): ${names.join(', ')}`,
      );
      return c;
    }

    case 'addPlayer': {
      const name = action.name.trim() || (action.gmOnly ? 'Monster' : `Player ${c.players.length + 1}`);
      const p = newPlayer(name);
      if (action.gmOnly) p.gmOnly = true;
      c.players.push(p);
      log(c, action.gmOnly ? `${name} added (GM only)` : `${name} joined the party`);
      return c;
    }

    case 'removePlayer': {
      const p = findPlayer(c, action.playerId);
      if (!p) return prev;
      c.players = c.players.filter((x) => x.id !== p.id);
      log(c, `${p.name} removed`);
      return c;
    }

    case 'renamePlayer': {
      const p = findPlayer(c, action.playerId);
      const name = action.name.trim();
      if (!p || !name || name === p.name) return prev;
      log(c, `${p.name} renamed to ${name}`);
      p.name = name;
      return c;
    }

    case 'setRace': {
      const p = findPlayer(c, action.playerId);
      if (!p) return prev;
      p.raceId = action.raceId;
      const race = c.races.find((r) => r.id === action.raceId);
      log(c, `${p.name}: race ${race ? race.name : 'cleared'}`);
      return c;
    }

    case 'use': {
      const p = findPlayer(c, action.playerId);
      const def = c.abilities.find((a) => a.id === action.abilityId);
      if (!p || !def || def.kind !== 'technique' || !isUnlocked(c, p, def) || useBlocker(c, p, def)) return prev;
      p.ap.cur -= def.apCost;
      const mana = manaCost(c, p, def);
      p.mana.cur -= mana;
      p.stamina.cur -= def.staminaCost;
      const cost = [
        def.apCost ? `${def.apCost} AP` : '',
        mana ? `${mana} mana` : '',
        def.staminaCost ? `${def.staminaCost} stamina` : '',
      ]
        .filter(Boolean)
        .join(', ');
      const parts = applyAward(c, p, [{ type: 'ability', id: def.id }], Math.max(1, def.apCost));
      const dmg = Math.max(0, Math.round(action.damage ?? 0));
      const hit: string[] = [];
      for (const tid of action.targetIds ?? []) {
        const t = findPlayer(c, tid);
        if (!t || !dmg) continue;
        const taken = damageTaken(c, t, dmg);
        t.hp.cur = Math.max(0, t.hp.cur - taken);
        hit.push(`${t.name} -${taken} HP`);
      }
      log(
        c,
        `${p.name} used ${def.name}${cost ? ` (-${cost})` : ''}${parts.length ? `: ${parts.join(', ')}` : ''}${hit.length ? ` | ${hit.join(', ')}` : ''}`,
      );
      return c;
    }

    case 'upkeep': {
      const names: string[] = [];
      for (const pid of action.playerIds) {
        const p = findPlayer(c, pid);
        if (!p) continue;
        p.ap.cur = Math.min(p.ap.max, p.ap.cur + Math.max(0, p.upkeepAp));
        names.push(p.name);
      }
      if (!names.length) return prev;
      log(c, `Upkeep (AP restored): ${names.join(', ')}`);
      return c;
    }

    case 'addMod': {
      const p = findPlayer(c, action.playerId);
      const name = action.name.trim();
      if (!p || !name || !Number.isFinite(action.value)) return prev;
      p.mods.push({ id: uid(), name, value: action.value, on: true });
      return c;
    }

    case 'toggleMod': {
      const m = findPlayer(c, action.playerId)?.mods.find((x) => x.id === action.modId);
      if (!m) return prev;
      m.on = !m.on;
      return c;
    }

    case 'removeMod': {
      const p = findPlayer(c, action.playerId);
      if (!p) return prev;
      p.mods = p.mods.filter((x) => x.id !== action.modId);
      return c;
    }

    case 'setParty': {
      const { bars, ...rest } = action.party;
      Object.assign(c.party, rest);
      if (bars) Object.assign(c.party.bars, bars);
      return c;
    }

    case 'learn': {
      const p = findPlayer(c, action.playerId);
      const def = c.abilities.find((a) => a.id === action.abilityId);
      if (!p || !def || def.id in p.abilities) return prev;
      p.abilities[def.id] = 0;
      log(c, `${p.name} learned ${def.name}`);
      return c;
    }

    case 'forget': {
      const p = findPlayer(c, action.playerId);
      const def = c.abilities.find((a) => a.id === action.abilityId);
      if (!p || !def || !(def.id in p.abilities)) return prev;
      delete p.abilities[def.id];
      log(c, `${p.name} forgot ${def.name}`);
      return c;
    }

    case 'addStat': {
      const name = action.name.trim();
      if (!name) return prev;
      const id = uid();
      const parentId =
        action.kind === 'secondary' && c.stats.some((s) => s.id === action.parentId && s.kind === 'primary')
          ? action.parentId
          : undefined;
      c.stats.push({ id, name, kind: action.kind, ...(parentId ? { parentId } : {}) });
      log(c, `New ${action.kind} stat: ${name}`);
      return c;
    }

    case 'addRace': {
      const name = action.name.trim();
      if (!name) return prev;
      c.races.push({
        id: uid(),
        name,
        notes: '',
        effects: [],
      });
      log(c, `New race: ${name}`);
      return c;
    }

    case 'addAbility': {
      const name = action.def.name.trim();
      if (!name) return prev;
      c.abilities.push({
        ...action.def,
        name,
        id: uid(),
      });
      log(c, `New ${action.def.kind}: ${name}`);
      return c;
    }

    case 'setRulesText':
      c.rulesText = action.text;
      return c;

    case 'setDice':
      c.rules.dice = action.dice;
      return c;

    case 'renameCampaign': {
      const name = action.name.trim();
      if (!name || name === c.name) return prev;
      c.name = name;
      return c;
    }

    case 'editStat': {
      const s = c.stats.find((x) => x.id === action.id);
      if (!s) return prev;
      if (action.name?.trim()) s.name = action.name.trim();
      if (action.parentId !== undefined && s.kind === 'secondary') {
        if (action.parentId === null) delete s.parentId;
        else if (c.stats.some((x) => x.id === action.parentId && x.kind === 'primary')) s.parentId = action.parentId;
      }
      log(c, `Edited stat: ${s.name}`);
      return c;
    }

    case 'editRace': {
      const r = c.races.find((x) => x.id === action.id);
      if (!r) return prev;
      if (action.name?.trim()) r.name = action.name.trim();
      if (action.notes !== undefined) r.notes = action.notes;
      log(c, `Edited race: ${r.name}`);
      return c;
    }

    case 'editAbility': {
      const a = c.abilities.find((x) => x.id === action.id);
      if (!a) return prev;
      const { name, ...rest } = action.patch;
      Object.assign(a, rest);
      if (name?.trim()) a.name = name.trim();
      // keep players inside the (possibly new) cap
      for (const p of c.players) {
        if (a.id in p.abilities) p.abilities[a.id] = clampAbilityXp(a, p.abilities[a.id], c.rules);
      }
      log(c, `Edited ${a.kind}: ${a.name}`);
      return c;
    }

    case 'deleteStat': {
      const s = c.stats.find((x) => x.id === action.id);
      // refuse while a skill/technique is linked to it
      if (!s || c.abilities.some((a) => a.statId === s.id)) return prev;
      c.stats = c.stats.filter((x) => x.id !== s.id);
      for (const x of c.stats) if (x.parentId === s.id) delete x.parentId;
      for (const a of c.abilities) delete a.requires[s.id];
      for (const p of c.players) {
        delete p.stats[s.id];
        if (p.favoriteStatId === s.id) p.favoriteStatId = null;
      }
      log(c, `Deleted stat: ${s.name}`);
      return c;
    }

    case 'deleteRace': {
      const r = c.races.find((x) => x.id === action.id);
      if (!r) return prev;
      c.races = c.races.filter((x) => x.id !== r.id);
      for (const p of c.players) if (p.raceId === r.id) p.raceId = null;
      log(c, `Deleted race: ${r.name}`);
      return c;
    }

    case 'deleteAbility': {
      const a = c.abilities.find((x) => x.id === action.id);
      if (!a) return prev;
      c.abilities = c.abilities.filter((x) => x.id !== a.id);
      for (const p of c.players) delete p.abilities[a.id];
      for (const x of c.abilities) delete x.requires[a.id];
      log(c, `Deleted ${a.kind}: ${a.name}`);
      return c;
    }
  }
}
