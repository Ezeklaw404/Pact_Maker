import type { ReactNode } from 'react';
import type { AbilityDef } from '../types';
import { useStoredSet } from './useStoredSet';

interface Props {
  items: AbilityDef[];
  scope: string;
  render: (a: AbilityDef) => ReactNode;
}

export function Folders({ items, scope, render }: Props) {
  const [closed, toggle] = useStoredSet(`pm:folders:${scope}`);
  const names = [...new Set(items.map((a) => a.folder?.trim()).filter((f): f is string => !!f))].sort();

  return (
    <>
      {items.filter((a) => !a.folder?.trim()).map(render)}
      {names.map((name) => {
        const list = items.filter((a) => a.folder?.trim() === name);
        return (
          <div className="folder" key={name}>
            <button className="link folder-head" onClick={() => toggle(name)}>
              {closed.has(name) ? '▸' : '▾'} {name} <span className="muted">{list.length}</span>
            </button>
            {!closed.has(name) && <div className="folder-body">{list.map(render)}</div>}
          </div>
        );
      })}
    </>
  );
}
