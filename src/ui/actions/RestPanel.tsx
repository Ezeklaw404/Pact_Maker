import { useState } from 'react';
import type { Action } from '../../reducer';
import type { Campaign } from '../../types';
import { PlayerChips } from './PlayerChips';

interface Props {
  c: Campaign;
  initialPlayers: string[];
  dispatch: (a: Action) => void;
  onDone: () => void;
}

/** Restore some HP, mana, stamina and AP for chosen players. */
export function RestPanel({ c, initialPlayers, dispatch, onDone }: Props) {
  const [players, setPlayers] = useState(new Set(initialPlayers));
  const [hpPct, setHpPct] = useState(25);
  const [manaPct, setManaPct] = useState(25);
  const [staminaPct, setStaminaPct] = useState(25);
  const [ap, setAp] = useState(0);

  return (
    <>
      <p className="hint">Restores a share of max HP, mana and stamina.</p>
      <PlayerChips c={c} value={players} onChange={setPlayers} />
      <div className="modal-foot">
        <label>
          HP %
          <input type="number" min={0} value={hpPct} onChange={(e) => setHpPct(Number(e.target.value) || 0)} />
        </label>
        <label>
          Mana %
          <input type="number" min={0} value={manaPct} onChange={(e) => setManaPct(Number(e.target.value) || 0)} />
        </label>
        <label>
          Stamina %
          <input
            type="number"
            min={0}
            value={staminaPct}
            onChange={(e) => setStaminaPct(Number(e.target.value) || 0)}
          />
        </label>
        <label>
          AP
          <input type="number" min={0} value={ap} onChange={(e) => setAp(Number(e.target.value) || 0)} />
        </label>
        <button
          className="primary"
          disabled={!players.size}
          onClick={() => {
            dispatch({ type: 'rest', playerIds: [...players], hpPct, manaPct, staminaPct, ap });
            onDone();
          }}
        >
          Rest
        </button>
      </div>
    </>
  );
}
