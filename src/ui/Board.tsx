import { useState, type DragEvent } from 'react';
import { sectionOrder, UNGROUPED } from '../groups';
import type { Action } from '../reducer';
import type { Campaign, Player } from '../types';
import { PlayerCard } from './PlayerCard';
import { useStoredSet } from './useStoredSet';

interface Props {
  c: Campaign;
  dispatch: (a: Action) => void;
  selected: Set<string>;
  onSelectMany: (ids: string[], on: boolean) => void;
  onClear: () => void;
  onOpen: (id: string) => void;
}

type Side = 'before' | 'after' | 'in';
interface Over {
  key: string;
  side: Side;
}

const SECTION = 'application/x-pm-section';

const parseIds = (e: DragEvent): string[] => {
  try {
    const ids = JSON.parse(e.dataTransfer.getData('text/plain'));
    return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

const isSection = (e: DragEvent) => e.dataTransfer.types.includes(SECTION);

function half(e: DragEvent, axis: 'x' | 'y'): 'before' | 'after' {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  const before = axis === 'x' ? e.clientX < r.left + r.width / 2 : e.clientY < r.top + r.height / 2;
  return before ? 'before' : 'after';
}

export function Board({ c, dispatch, selected, onSelectMany, onClear, onOpen }: Props) {
  const [closed, toggle] = useStoredSet(`pm:collapsed:${c.id}`);
  const [over, setOver] = useState<Over | null>(null);

  const order = sectionOrder(c);
  const ungrouped = c.players.filter((p) => !c.groups.some((g) => g.id === p.groupId));
  const pickedIds = c.players.filter((p) => selected.has(p.id)).map((p) => p.id);
  const hasGroups = c.groups.length > 0;
  const cls = (key: string, base: string) => `${base}${over?.key === key ? ` drop-${over.side}` : ''}`;

  const membersOf = (id: string) => (id === UNGROUPED ? ungrouped : c.players.filter((p) => p.groupId === id));

  const dropOnCard = (target: Player, side: 'before' | 'after', ids: string[]) => {
    const others = ids.filter((id) => id !== target.id);
    if (!others.length) return;
    const group = c.groups.find((g) => g.id === target.groupId);
    if (!group) {
      dispatch({ type: 'newGroup', playerIds: [target.id, ...others], after: UNGROUPED });
      return;
    }
    const members = c.players.filter((p) => p.groupId === group.id);
    const from = members.findIndex((p) => p.id === target.id) + (side === 'after' ? 1 : 0);
    const ref = members.slice(from).find((p) => !ids.includes(p.id));
    dispatch({ type: 'placeCards', playerIds: ids, groupId: group.id, beforeId: ref?.id ?? null });
  };

  const dropOnSection = (id: string, side: 'before' | 'after', e: DragEvent) => {
    if (isSection(e)) {
      const dragged = e.dataTransfer.getData(SECTION);
      if (!dragged || dragged === id) return;
      const rest = order.filter((x) => x !== dragged);
      const beforeId = side === 'before' ? id : (rest[rest.indexOf(id) + 1] ?? null);
      dispatch({ type: 'moveSection', id: dragged, beforeId });
      return;
    }
    const ids = parseIds(e);
    if (ids.length) dispatch({ type: 'placeCards', playerIds: ids, groupId: id === UNGROUPED ? null : id });
  };

  const grid = (list: Player[]) => (
    <div className="grid">
      {list.map((p) => (
        <div
          key={p.id}
          className={cls(`card:${p.id}`, 'card-slot')}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData('text/plain', JSON.stringify(selected.has(p.id) ? pickedIds : [p.id]));
            e.dataTransfer.effectAllowed = 'move';
          }}
          onDragEnd={() => setOver(null)}
          onDragOver={(e) => {
            if (isSection(e)) return;
            e.preventDefault();
            e.stopPropagation();
            const inGroup = c.groups.some((g) => g.id === p.groupId);
            const side = inGroup ? half(e, 'x') : 'in';
            if (over?.key !== `card:${p.id}` || over.side !== side) setOver({ key: `card:${p.id}`, side });
          }}
          onDrop={(e) => {
            if (isSection(e)) return;
            e.preventDefault();
            e.stopPropagation();
            setOver(null);
            const ids = parseIds(e);
            if (ids.length) dropOnCard(p, half(e, 'x'), ids);
          }}
        >
          <PlayerCard
            c={c}
            p={p}
            selected={selected.has(p.id)}
            onSelect={() => onSelectMany([p.id], !selected.has(p.id))}
            onOpen={() => onOpen(p.id)}
          />
        </div>
      ))}
    </div>
  );

  const section = (id: string) => {
    const isNone = id === UNGROUPED;
    const group = c.groups.find((g) => g.id === id);
    if (!isNone && !group) return null;
    const members = membersOf(id);
    const ids = members.map((p) => p.id);
    const count = ids.filter((x) => selected.has(x)).length;
    const key = `sec:${id}`;
    const showHead = !isNone || hasGroups;

    return (
      <section
        key={id}
        className={cls(key, 'group')}
        onDragLeave={() => setOver(null)}
        onDragOver={(e) => {
          e.preventDefault();
          const side = isSection(e) ? half(e, 'y') : 'in';
          if (over?.key !== key || over.side !== side) setOver({ key, side });
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOver(null);
          dropOnSection(id, half(e, 'y'), e);
        }}
      >
        {showHead && (
          <div
            className="group-head"
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(SECTION, id);
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragEnd={() => setOver(null)}
          >
            <input
              type="checkbox"
              title="Select the whole group"
              disabled={!ids.length}
              checked={!!ids.length && count === ids.length}
              ref={(el) => {
                if (el) el.indeterminate = count > 0 && count < ids.length;
              }}
              onChange={() => onSelectMany(ids, count < ids.length)}
            />
            <button className="link" onClick={() => toggle(id)}>
              {closed.has(id) ? '▸' : '▾'} {group ? group.name : 'Ungrouped'}
            </button>
            <span className="muted">{ids.length}</span>
            {group && (
              <>
                <button
                  className="link secondary"
                  onClick={() => {
                    const name = window.prompt('Rename group', group.name);
                    if (name) dispatch({ type: 'renameGroup', groupId: group.id, name });
                  }}
                >
                  rename
                </button>
                <button className="link secondary" onClick={() => dispatch({ type: 'removeGroup', groupId: group.id })}>
                  delete group
                </button>
              </>
            )}
          </div>
        )}
        {!closed.has(id) || !showHead
          ? members.length
            ? grid(members)
            : !isNone && <p className="muted">Drag cards here.</p>
          : null}
      </section>
    );
  };

  return (
    <div className="board">
      {c.players.length > 0 && (
        <div className="board-bar">
          <span className="muted">{pickedIds.length} selected</span>
          <button
            onClick={() =>
              onSelectMany(
                c.players.map((p) => p.id),
                true,
              )
            }
          >
            Select all
          </button>
          <button onClick={onClear} disabled={!pickedIds.length}>
            Clear
          </button>
        </div>
      )}
      {order.map(section)}
    </div>
  );
}
