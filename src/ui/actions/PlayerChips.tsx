import type { Campaign } from '../../types';

interface Props {
  c: Campaign;
  value: Set<string>;
  onChange: (next: Set<string>) => void;
  allIds?: string[];
}

export function PlayerChips({ c, value, onChange, allIds }: Props) {
  const flip = (id: string) => {
    const next = new Set(value);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
  };
  return (
    <div className="chips wrap">
      {c.players.map((p) => (
        <button key={p.id} className={`chip btn${value.has(p.id) ? ' on' : ''}`} onClick={() => flip(p.id)}>
          {p.name}
        </button>
      ))}
      <button className="chip btn" onClick={() => onChange(new Set(allIds ?? c.players.map((p) => p.id)))}>
        All
      </button>
      <button className="chip btn" onClick={() => onChange(new Set())}>
        None
      </button>
    </div>
  );
}
