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

/** Start of a round: restores each chosen character's upkeep AP. */
export function UpkeepPanel({ c, initialPlayers, dispatch, onDone }: Props) {
  const [players, setPlayers] = useState(new Set(initialPlayers));
  const total = c.players.filter((p) => players.has(p.id)).length;

  return (
    <>
      <p className="hint">Restores each character&apos;s upkeep AP (3 by default), up to their max.</p>
      <PlayerChips c={c} value={players} onChange={setPlayers} />
      <div className="modal-foot">
        <button
          className="primary"
          disabled={!total}
          onClick={() => {
            dispatch({ type: 'upkeep', playerIds: [...players] });
            onDone();
          }}
        >
          Upkeep ({total})
        </button>
      </div>
    </>
  );
}
