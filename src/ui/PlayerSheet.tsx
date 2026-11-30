import { useState, type ReactNode } from 'react';
import { parseDice, rollDice } from '../dice';
import { manaCost } from '../races';
import type { Permission, PlayerRequest } from '../protocol';
import type { AbilityDef, Player, PoolKey, StatDef, Target } from '../types';
import type { PlayerView } from '../view';
import {
  abilityCap,
  canSpendOn,
  formatLevel,
  isMastered,
  isUnlocked,
  multiplier,
  SPEND_AMOUNT,
  spendPreview,
  spendRoom,
  statLevel,
  statXp,
  targetName,
  useBlocker,
} from '../xp';
import { Folders } from './Folders';
import { EffectList } from './EffectList';
import { useStoredSet } from './useStoredSet';
import { Bar } from './parts';
import { Level, SpendSlot, type SpendInfo } from './Spend';
import { Vitals } from './Vitals';

export interface GmTools {
  onLearn: (abilityId: string) => void;
  onForget: (abilityId: string) => void;
}

interface Props {
  view: PlayerView;
  p: Player;
  permission: Permission;
  onRequest: (req: PlayerRequest) => void;
  onToast: (msg: string) => void;
  head?: ReactNode;
  gm?: GmTools;
  targets?: { id: string; name: string }[];
}

interface RowProps {
  name: string;
  xp: number;
  view: PlayerView;
  mult: number;
  indent?: boolean;
  full?: boolean;
  badge?: string;
  sub?: ReactNode;
  cap?: number;
  canAdd: boolean;
  onAdd: () => void;
  onEdit?: () => void;
  spend?: SpendInfo | null;
  onRoll: () => void;
  onUse?: () => void;
  useBlocked?: string | null;
  fold?: { open: boolean; onToggle: () => void };
  extra?: ReactNode;
}

function CostBox({ kind, n }: { kind: 'mana' | 'stamina'; n: number }) {
  return (
    <span className={`pool-bar cost-box ${kind}`} title={`${n} ${kind}`}>
      <span className="pool-fill" style={{ width: '100%' }} />
      <span className="pool-text">{n}</span>
    </span>
  );
}

function ApCost({ n }: { n: number }) {
  return (
    <span className="ap cost-ap" title={`${n} AP`}>
      {n > 4 ? (
        <span className="ap-dot on num">{n}</span>
      ) : (
        Array.from({ length: n }, (_, i) => <span key={i} className="ap-dot on" />)
      )}
    </span>
  );
}

function AbilityInfo({
  a,
  view,
  mana = a.manaCost,
  locked = false,
}: {
  a: AbilityDef;
  view: PlayerView;
  mana?: number;
  locked?: boolean;
}) {
  const name = (id: string) => {
    const st = view.stats.find((x) => x.id === id);
    if (st) return st.kind === 'primary' ? st.name.slice(0, 3) : st.name;
    return view.abilities.find((x) => x.id === id)?.name ?? id;
  };
  const needs = Object.entries(a.requires).sort((x, y) => y[1] - x[1] || name(x[0]).localeCompare(name(y[0])));
  const linked = [...needs.map(([id, n]) => `${name(id)} ${n}`), ...(a.statId in a.requires ? [] : [name(a.statId)])];
  const showCost = !locked && (a.apCost > 0 || mana > 0 || a.staminaCost > 0);
  return (
    <>
      <small className="muted info">{linked.join(' · ') || 'no requirements'}</small>
      {showCost && (
        <small className="muted info cost">
          {a.apCost > 0 && <ApCost n={a.apCost} />}
          {mana > 0 && <CostBox kind="mana" n={mana} />}
          {a.staminaCost > 0 && <CostBox kind="stamina" n={a.staminaCost} />}
        </small>
      )}
    </>
  );
}

function Row(r: RowProps) {
  const preview = r.spend ? spendPreview(r.xp, r.spend.room, r.view.rules, r.mult) : null;
  const suffix = r.cap !== undefined ? `/${r.cap.toFixed(2)}` : '';
  const label = formatLevel(r.xp, r.view.rules) + suffix;
  return (
    <div className={`row${r.indent ? ' indent' : ''}`}>
      {r.spend && <SpendSlot spend={r.spend} />}
      <div className="row-main">
        <div className="row-top">
          <span className="row-name">
            {r.fold && (
              <button className="link fold" onClick={r.fold.onToggle} title="Show or hide secondary stats">
                {r.fold.open ? '▾' : '▸'}
              </button>
            )}
            {r.name}
            {r.badge && <em className="badge">{r.badge}</em>}
            {r.mult !== 1 && <em className="mult">×{r.mult}</em>}
          </span>
          {r.onEdit ? (
            <button className="level" onClick={r.onEdit} title="Click to edit manually">
              <Level now={label} next={preview ? preview.label + suffix : undefined} />
            </button>
          ) : (
            <b className="level-num">
              <Level now={label} next={preview ? preview.label + suffix : undefined} />
            </b>
          )}
        </div>
        <Bar xp={r.xp} rules={r.view.rules} full={r.full} ghost={preview} />
        {r.sub}
      </div>
      <div className="row-btns">
        {r.canAdd && (
          <button onClick={r.onAdd} title="+1 XP with modifiers">
            +1
          </button>
        )}
        {r.onUse && (
          <button
            className="primary"
            onClick={r.onUse}
            disabled={!!r.useBlocked}
            title={r.useBlocked ?? 'Use: spends the cost and gives XP'}
          >
            Use
          </button>
        )}
        <button onClick={r.onRoll} title="Roll">
          🎲
        </button>
        {r.extra}
      </div>
    </div>
  );
}

export function PlayerSheet({ view, p, permission, onRequest, onToast, head, gm, targets = [] }: Props) {
  const [aiming, setAiming] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [expanded, toggleExpanded] = useStoredSet(`pm:stats:${view.campaignName}`);
  const [hidden, toggleHidden] = useStoredSet('pm:hide');
  const canAdd = permission === 'admin';
  const canEdit = permission !== 'view';
  const spendSlot = canEdit && p.spendableXp >= SPEND_AMOUNT;

  const award = (targets: Target[]) => onRequest({ type: 'award', targets });
  const pool = (k: PoolKey, cur?: number, max?: number) => onRequest({ type: 'pool', pool: k, cur, max });
  const edit = (t: Target, xp: number) => {
    const def = t.type === 'ability' ? view.abilities.find((a) => a.id === t.id) : undefined;
    const cap = def ? abilityCap(def, view.rules) : undefined;
    const v = window.prompt(
      `Set ${targetName(view, t)} level (${cap !== undefined ? `0 to ${cap}, ` : ''}example: 4.05)`,
      formatLevel(xp, view.rules),
    );
    const n = v === null ? NaN : parseFloat(v);
    if (Number.isFinite(n) && n >= 0)
      onRequest({ type: 'setLevel', target: t, level: cap === undefined ? n : Math.min(n, cap) });
  };
  const spendFor = (t: Target, xp: number): SpendInfo | null =>
    spendSlot && canSpendOn(view, p, t)
      ? { onSpend: () => onRequest({ type: 'spend', target: t }), room: spendRoom(view, t, xp) }
      : null;

  const modSum = p.mods.reduce((n, m) => (m.on ? n + m.value : n), 0);
  const modText = modSum ? ` (modifiers ${modSum > 0 ? '+' : ''}${modSum})` : '';

  const roll = (t: Target) => {
    const statId = t.type === 'stat' ? t.id : view.abilities.find((a) => a.id === t.id)?.statId;
    const bonus = statId ? statLevel(p, statId, view.rules) : 0;
    const r = rollDice(view.rules.dice, bonus + modSum);
    onToast(
      r
        ? `${targetName(view, t)}: ${view.rules.dice} [${r.rolls.join(', ')}] + ${r.mod} = ${r.total}${modText}`
        : 'The dice setting is not valid.',
    );
  };

  const startUse = (a: AbilityDef) => {
    if (a.damage && parseDice(a.damage) && targets.length) {
      setPicked(new Set());
      setAiming(aiming === a.id ? null : a.id);
    } else onRequest({ type: 'use', abilityId: a.id });
  };

  const confirmUse = (a: AbilityDef) => {
    const ids = [...picked];
    const r = ids.length && a.damage ? rollDice(a.damage, modSum) : null;
    onRequest({ type: 'use', abilityId: a.id, targetIds: ids, damage: r ? Math.max(0, r.total) : undefined });
    if (r) {
      const names = targets.filter((x) => picked.has(x.id)).map((x) => x.name);
      onToast(
        `${a.name}: ${a.damage} [${r.rolls.join(', ')}] ${r.mod >= 0 ? '+' : '-'} ${Math.abs(r.mod)} = ${Math.max(0, r.total)} damage to ${names.join(', ')}`,
      );
    }
    setAiming(null);
  };

  const statRow = (s: StatDef, indent = false, fold?: RowProps['fold']) => {
    const t: Target = { type: 'stat', id: s.id };
    const xp = statXp(p, s.id);
    return (
      <Row
        key={s.id}
        name={s.name}
        xp={xp}
        view={view}
        mult={multiplier(view, p, t)}
        indent={indent}
        fold={fold}
        canAdd={canAdd}
        onAdd={() => award([t])}
        onEdit={canAdd ? () => edit(t, xp) : undefined}
        spend={spendFor(t, xp)}
        onRoll={() => roll(t)}
      />
    );
  };

  const abilityRow = (a: AbilityDef) => {
    const t: Target = { type: 'ability', id: a.id };
    const xp = p.abilities[a.id] ?? 0;
    const mastered = isMastered(a, xp, view.rules);
    const cap = abilityCap(a, view.rules);
    const row = (
      <Row
        key={a.id}
        name={a.name}
        xp={xp}
        view={view}
        full={mastered}
        badge={mastered ? 'Mastered' : undefined}
        cap={cap}
        sub={<AbilityInfo a={a} view={view} mana={manaCost(view, p, a)} />}
        mult={multiplier(view, p, t)}
        canAdd={canAdd}
        onAdd={() => award([t])}
        onEdit={canAdd ? () => edit(t, xp) : undefined}
        onUse={a.kind === 'technique' && canEdit ? () => startUse(a) : undefined}
        useBlocked={useBlocker(view, p, a)}
        spend={spendFor(t, xp)}
        onRoll={() => roll(t)}
        extra={
          gm && a.unlock === 'dm' ? (
            <button className="danger" title="Remove from player" onClick={() => gm.onForget(a.id)}>
              ✕
            </button>
          ) : undefined
        }
      />
    );
    if (aiming !== a.id) return row;
    return (
      <div key={a.id}>
        {row}
        <div className="aim">
          <small className="muted">
            {a.name}: {a.damage} damage to
          </small>
          <div className="chips wrap">
            {targets.map((x) => (
              <button
                key={x.id}
                className={`chip btn${picked.has(x.id) ? ' on' : ''}`}
                onClick={() => {
                  const next = new Set(picked);
                  if (!next.delete(x.id)) next.add(x.id);
                  setPicked(next);
                }}
              >
                {x.name}
              </button>
            ))}
          </div>
          <div className="form-row">
            <button className="primary" onClick={() => confirmUse(a)}>
              {picked.size ? `Use on ${picked.size}` : 'Use without target'}
            </button>
            <button onClick={() => setAiming(null)}>Cancel</button>
          </div>
        </div>
      </div>
    );
  };

  const primary = view.stats.filter((s) => s.kind === 'primary');
  const loose = view.stats.filter((s) => s.kind === 'secondary' && !view.stats.some((x) => x.id === s.parentId));
  const grantable = (a: AbilityDef) => !!gm && a.unlock === 'dm' && !(a.id in p.abilities);
  const showLocked = canAdd && !hidden.has('locked');
  const listFor = (kind: AbilityDef['kind']) => {
    const mine = view.abilities.filter((a) => a.kind === kind);
    const open = mine.filter((a) => isUnlocked(view, p, a));
    const shut = showLocked ? mine.filter((a) => !isUnlocked(view, p, a) && (a.unlock === 'auto' || grantable(a))) : [];
    return [...open, ...shut];
  };
  const skills = listFor('skill');
  const techniques = listFor('technique');

  const abilityItem = (a: AbilityDef) =>
    isUnlocked(view, p, a) ? (
      abilityRow(a)
    ) : (
      <div className="locked" key={a.id}>
        <span>
          <span>
            🔒 <b>{a.name}</b>
          </span>
          <AbilityInfo a={a} view={view} locked />
        </span>
        {a.unlock === 'dm' && <button onClick={() => gm?.onLearn(a.id)}>Grant</button>}
      </div>
    );

  return (
    <>
      <div className="panel">
        {head}
        <Vitals p={p} canMax={canAdd} onPool={canEdit ? pool : undefined} />
        <div className="pool xp-row">
          <span>Spendable XP</span>
          <b className="gold">{p.spendableXp}</b>
        </div>
      </div>

      <div className="pair">
        <EffectList
          title="Modifiers"
          empty="Active Modifiers add to every roll."
          items={p.mods.map((m) => ({ id: m.id, name: m.name, value: m.value, on: m.on }))}
          canEdit={canEdit}
          fmt={(n) => (n > 0 ? `+${n}` : `${n}`)}
          valueHint="±"
          valid={() => true}
          onAdd={(name, value) => onRequest({ type: 'mod', op: 'add', name, value })}
          onToggle={(modId) => onRequest({ type: 'mod', op: 'toggle', modId })}
          onRemove={(modId) => onRequest({ type: 'mod', op: 'remove', modId })}
        />
        <EffectList
          title="XP boosts"
          empty="Misc xp boosts."
          items={p.boosts.map((b) => ({ id: b.id, name: b.name, value: b.mult, on: b.on }))}
          canEdit={permission === 'admin'}
          fmt={(n) => `×${n}`}
          valueHint="×"
          step="0.1"
          valid={(n) => n > 0}
          onAdd={(name, mult) => onRequest({ type: 'boost', op: 'add', name, mult })}
          onToggle={(boostId) => onRequest({ type: 'boost', op: 'toggle', boostId })}
          onRemove={(boostId) => onRequest({ type: 'boost', op: 'remove', boostId })}
        />
      </div>

      <div className="panel">
        <h4>Stats</h4>
        {primary.map((s) => {
          const kids = view.stats.filter((x) => x.parentId === s.id);
          const isOpen = expanded.has(s.id);
          return (
            <div key={s.id}>
              {statRow(s, false, kids.length ? { open: isOpen, onToggle: () => toggleExpanded(s.id) } : undefined)}
              {isOpen && kids.map((x) => statRow(x, true))}
            </div>
          );
        })}
        {loose.length > 0 && <h5>Secondary stats</h5>}
        {loose.map((s) => statRow(s))}
      </div>

      <div className="panel">
        {canAdd && (
          <label className="inline">
            <input type="checkbox" checked={showLocked} onChange={() => toggleHidden('locked')} />
            Show locked
          </label>
        )}
        <h4>Skills</h4>
        <Folders items={skills} scope={`${view.campaignName}:skill`} render={abilityItem} />
        {!skills.length && <p className="muted">No skills yet.</p>}
        <h4>Techniques</h4>
        <Folders items={techniques} scope={`${view.campaignName}:technique`} render={abilityItem} />
        {!techniques.length && <p className="muted">No techniques yet.</p>}
      </div>
    </>
  );
}
