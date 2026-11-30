import type { Permission, PlayerRequest, ToPlayer } from './protocol';
import type { Action } from './reducer';
import type { Campaign, Player, Target } from './types';
import { viewFor } from './view';
import { canSpendOn, isUnlocked, levelToXp, SPEND_AMOUNT, useBlocker } from './xp';

/** One connected player, as the host sees them. */
export interface Session {
  peerId: string;
  name: string;
  /** Which character they control (null = spectator). */
  playerId: string | null;
  permission: Permission;
}

/** Auto-assigns a character when the joining name matches one (any case). GM-only sheets never match. */
export function newSession(c: Campaign, peerId: string, name: string): Session {
  const wanted = name.trim().toLowerCase();
  const match = c.players.find((p) => !p.gmOnly && p.name.trim().toLowerCase() === wanted);
  return { peerId, name, playerId: match?.id ?? null, permission: 'edit' };
}

function parseTarget(t: any): Target | null {
  if (!t || (t.type !== 'stat' && t.type !== 'ability')) return null;
  if (typeof t.id !== 'string' || t.id.length > 64) return null;
  return { type: t.type, id: t.id }; // rebuilt, so extra fields are dropped
}

const num = (v: unknown, lo: number, hi: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null;

/** Checks the shape of anything a player sends. Returns a clean request or null. */
export function parseRequest(data: unknown): PlayerRequest | null {
  const m = data as { k?: unknown; req?: any } | null;
  if (!m || m.k !== 'req' || !m.req || typeof m.req !== 'object') return null;
  const r = m.req;

  if (r.type === 'award' && Array.isArray(r.targets) && r.targets.length > 0 && r.targets.length <= 20) {
    const targets: Target[] = [];
    for (const t of r.targets) {
      const clean = parseTarget(t);
      if (!clean) return null;
      targets.push(clean);
    }
    return { type: 'award', targets };
  }

  if (r.type === 'pool' && (r.pool === 'hp' || r.pool === 'ap' || r.pool === 'mana' || r.pool === 'stamina')) {
    const out: PlayerRequest = { type: 'pool', pool: r.pool };
    if (r.cur !== undefined) {
      const cur = num(r.cur, -1e6, 1e6);
      if (cur === null) return null;
      out.cur = cur;
    }
    if (r.max !== undefined) {
      const max = num(r.max, 0, 1e6);
      if (max === null) return null;
      out.max = max;
    }
    return out.cur === undefined && out.max === undefined ? null : out;
  }

  if (r.type === 'spend') {
    const target = parseTarget(r.target);
    return target ? { type: 'spend', target } : null;
  }
  if (r.type === 'use' && typeof r.abilityId === 'string' && r.abilityId.length <= 64) {
    const out: PlayerRequest = { type: 'use', abilityId: r.abilityId };
    if (r.targetIds !== undefined) {
      if (!Array.isArray(r.targetIds) || r.targetIds.length > 20) return null;
      if (!r.targetIds.every((id: unknown) => typeof id === 'string' && id.length <= 64)) return null;
      out.targetIds = r.targetIds;
    }
    if (r.damage !== undefined) {
      const damage = num(r.damage, 0, 10000);
      if (damage === null) return null;
      out.damage = damage;
    }
    return out;
  }
  if (r.type === 'boost') {
    if (r.op === 'add' && typeof r.name === 'string' && r.name.trim() && r.name.length <= 40) {
      const mult = num(r.mult, 0.01, 100);
      return mult === null ? null : { type: 'boost', op: 'add', name: r.name.trim(), mult };
    }
    if ((r.op === 'toggle' || r.op === 'remove') && typeof r.boostId === 'string' && r.boostId.length <= 64) {
      return { type: 'boost', op: r.op, boostId: r.boostId };
    }
    return null;
  }
  if (r.type === 'mod') {
    if (r.op === 'add' && typeof r.name === 'string' && r.name.trim() && r.name.length <= 40) {
      const value = num(r.value, -1000, 1000);
      return value === null ? null : { type: 'mod', op: 'add', name: r.name.trim(), value };
    }
    if ((r.op === 'toggle' || r.op === 'remove') && typeof r.modId === 'string' && r.modId.length <= 64) {
      return { type: 'mod', op: r.op, modId: r.modId };
    }
    return null;
  }
  if (r.type === 'setLevel') {
    const target = parseTarget(r.target);
    const level = num(r.level, 0, 200);
    return target && level !== null ? { type: 'setLevel', target, level } : null;
  }
  return null;
}

export type Decision = { ok: true; action: Action } | { ok: false; reason: string };

/** Decides whether this player may do this, and builds the real Action if so. */
export function authorize(c: Campaign, s: Session, req: PlayerRequest): Decision {
  const mine = c.players.find((p) => p.id === s.playerId && !p.gmOnly);
  if (!mine) return { ok: false, reason: 'You are not assigned to a character yet.' };
  return decide(c, mine, s.permission, req);
}

export function gmDecide(c: Campaign, mine: Player, req: PlayerRequest): Decision {
  return decide(c, mine, 'admin', req, true);
}

function decide(c: Campaign, mine: Player, permission: Permission, req: PlayerRequest, gm = false): Decision {
  switch (req.type) {
    case 'award': {
      if (permission !== 'admin')
        return { ok: false, reason: 'The host has not made you an admin, so you cannot add XP.' };
      const valid = req.targets.filter((t) =>
        t.type === 'stat' ? c.stats.some((x) => x.id === t.id) : c.abilities.some((a) => a.id === t.id),
      );
      if (!valid.length) return { ok: false, reason: 'Nothing valid to add XP to.' };
      return { ok: true, action: { type: 'award', playerIds: [mine.id], targets: valid, base: 1 } };
    }

    case 'pool': {
      if (permission === 'view') return { ok: false, reason: 'You have view-only access.' };
      if (req.max !== undefined && permission !== 'admin')
        return { ok: false, reason: 'Only admins can change maximums.' };
      return { ok: true, action: { type: 'setPool', playerId: mine.id, pool: req.pool, cur: req.cur, max: req.max } };
    }

    case 'spend': {
      if (permission === 'view') return { ok: false, reason: 'You have view-only access.' };
      if (!canSpendOn(c, mine, req.target) || mine.spendableXp < SPEND_AMOUNT) {
        return { ok: false, reason: 'You cannot spend points there.' };
      }
      return { ok: true, action: { type: 'spend', playerId: mine.id, target: req.target, amount: SPEND_AMOUNT } };
    }
    case 'use': {
      if (permission === 'view') return { ok: false, reason: 'You have view-only access.' };
      const def = c.abilities.find((a) => a.id === req.abilityId);
      if (!def || def.kind !== 'technique' || !isUnlocked(c, mine, def))
        return { ok: false, reason: 'You cannot use that.' };
      const blocked = useBlocker(c, mine, def);
      if (blocked) return { ok: false, reason: blocked };
      const targetIds = (req.targetIds ?? []).filter((id) => c.players.some((p) => p.id === id && (gm || !p.gmOnly)));
      const damage = targetIds.length ? req.damage : undefined;
      return { ok: true, action: { type: 'use', playerId: mine.id, abilityId: def.id, targetIds, damage } };
    }
    case 'boost': {
      if (!gm) return { ok: false, reason: 'Only the GM can change boosts.' };
      if (req.op === 'add') return { ok: true, action: { type: 'addBoost', playerId: mine.id, name: req.name, mult: req.mult } };
      const type = req.op === 'toggle' ? 'toggleBoost' : 'removeBoost';
      return { ok: true, action: { type, playerId: mine.id, boostId: req.boostId } };
    }
    case 'mod': {
      if (permission === 'view') return { ok: false, reason: 'You have view-only access.' };
      if (req.op === 'add') return { ok: true, action: { type: 'addMod', playerId: mine.id, name: req.name, value: req.value } };
      const type = req.op === 'toggle' ? 'toggleMod' : 'removeMod';
      return { ok: true, action: { type, playerId: mine.id, modId: req.modId } };
    }
    case 'setLevel': {
      if (permission !== 'admin') return { ok: false, reason: 'Only admins can edit XP.' };
      const t = req.target;
      if (t.type === 'stat') {
        if (!c.stats.some((x) => x.id === t.id)) return { ok: false, reason: 'Unknown stat.' };
      } else {
        const def = c.abilities.find((a) => a.id === t.id);
        if (!def || !isUnlocked(c, mine, def)) return { ok: false, reason: 'You do not have that ability.' };
      }
      return { ok: true, action: { type: 'setXp', playerId: mine.id, target: t, xp: levelToXp(req.level, c.rules) } };
    }
  }
}

/** The one message a player gets about the campaign: their filtered view plus their permission. */
export function messageFor(c: Campaign, s: Session): ToPlayer {
  return { k: 'view', view: viewFor(c, s.playerId), permission: s.permission };
}
