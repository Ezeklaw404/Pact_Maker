import { useState } from 'react';
import type { Action } from '../../reducer';
import type { Campaign } from '../../types';

interface Props {
  c: Campaign;
  selected: string[];
  dispatch: (a: Action) => void;
  onDone: () => void;
}

export function TemplatesPanel({ c, selected, dispatch, onDone }: Props) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [groupId, setGroupId] = useState('');
  const [who, setWho] = useState(selected[0] ?? '');
  const [copies, setCopies] = useState(1);

  return (
    <>
      <h4>Spawn enemies</h4>
      {c.templates.length === 0 && <p className="muted">No templates yet. Save one below.</p>}
      {c.templates.length > 0 && (
        <label className="inline">
          Add to group
          <select value={groupId} onChange={(e) => setGroupId(e.target.value)}>
            <option value="">None</option>
            {c.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {c.templates.map((t) => (
        <div className="list-row" key={t.id}>
          <b>{t.name}</b>
          <span>
            <input
              type="number"
              min={1}
              max={50}
              value={counts[t.id] ?? 1}
              onChange={(e) => setCounts({ ...counts, [t.id]: Number(e.target.value) || 1 })}
            />
            <button
              className="primary"
              onClick={() => {
                dispatch({
                  type: 'spawnTemplate',
                  templateId: t.id,
                  count: counts[t.id] ?? 1,
                  groupId: groupId || null,
                });
                onDone();
              }}
            >
              Spawn
            </button>
            <button
              className="danger"
              title="Delete template"
              onClick={() =>
                window.confirm(`Delete template ${t.name}?`) && dispatch({ type: 'removeTemplate', templateId: t.id })
              }
            >
              ✕
            </button>
          </span>
        </div>
      ))}

      <h4>Copy or save a character</h4>
      <p className="hint">Works on one character at a time, monster or player.</p>
      <div className="form-row wrap">
        <select value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="">Choose a character…</option>
          {c.players.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <input type="number" min={1} max={50} value={copies} onChange={(e) => setCopies(Number(e.target.value) || 1)} />
        <button
          disabled={!who}
          onClick={() => {
            dispatch({ type: 'duplicate', playerIds: [who], count: copies });
            onDone();
          }}
        >
          Copy x{copies}
        </button>
        <button disabled={!who} onClick={() => dispatch({ type: 'saveTemplate', playerIds: [who] })}>
          Save as template
        </button>
      </div>
    </>
  );
}
