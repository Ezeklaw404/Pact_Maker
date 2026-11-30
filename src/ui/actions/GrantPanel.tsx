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

/** Hand out generic spendable xp (e.g. end of session). */
export function GrantPanel({ c, initialPlayers, dispatch, onDone }: Props) {
  const regular = c.players.filter((p) => !p.gmOnly).map((p) => p.id);
  const [players, setPlayers] = useState(new Set(initialPlayers));
  const [amount, setAmount] = useState(10);

  return (
    <>
      <p className="hint">
        Players spend this on secondary stats, skills and techniques (not primary stats). Modifiers do not apply.
      </p>
      <PlayerChips c={c} value={players} onChange={setPlayers} allIds={regular} />
      <div className="modal-foot">
        <label>
          XP each
          <input type="number" step="any" value={amount} onChange={(e) => setAmount(Number(e.target.value) || 0)} />
        </label>
        <button
          className="primary"
          disabled={!players.size || amount === 0}
          onClick={() => {
            dispatch({ type: 'grantSpendable', playerIds: [...players], amount });
            onDone();
          }}
        >
          Grant
        </button>
      </div>
    </>
  );
}
