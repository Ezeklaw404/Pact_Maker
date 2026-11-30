import { useState } from 'react';

export interface EffectItem {
  id: string;
  name: string;
  value: number;
  on: boolean;
}

interface Props {
  title: string;
  empty: string;
  items: EffectItem[];
  canEdit: boolean;
  fmt: (n: number) => string;
  valueHint: string;
  step?: string;
  valid: (n: number) => boolean;
  onAdd: (name: string, value: number) => void;
  onToggle: (id: string) => void;
  onRemove: (id: string) => void;
}

export function EffectList(p: Props) {
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const n = Number(value);
  const ok = name.trim() !== '' && value.trim() !== '' && Number.isFinite(n) && p.valid(n);
  const add = () => {
    if (!ok) return;
    p.onAdd(name.trim(), n);
    setName('');
    setValue('');
  };

  return (
    <div className="panel">
      <h4>{p.title}</h4>
      {!p.items.length && <p className="muted">{p.empty}</p>}
      {p.items.map((m) => (
        <div className="list-row" key={m.id}>
          <label className="inline">
            <input type="checkbox" checked={m.on} disabled={!p.canEdit} onChange={() => p.onToggle(m.id)} />
            {m.name}
          </label>
          <span>
            <b className={m.on ? '' : 'muted'}>{p.fmt(m.value)}</b>
            {p.canEdit && (
              <button className="danger" title="Remove" onClick={() => p.onRemove(m.id)}>
                ✕
              </button>
            )}
          </span>
        </div>
      ))}
      {p.canEdit && (
        <div className="form-row effect-add">
          <input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <input
            type="number"
            step={p.step}
            placeholder={p.valueHint}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && add()}
          />
          <button disabled={!ok} onClick={add}>
            Add
          </button>
        </div>
      )}
    </div>
  );
}
