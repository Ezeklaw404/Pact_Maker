import { useState } from 'react';
import type { Action } from '../../reducer';
import type { Campaign } from '../../types';
import { PlayerChips } from './PlayerChips';

interface Props {
  c: Campaign;
  selected: string[];
  dispatch: (a: Action) => void;
  onDone: () => void;
}

export function GroupsPanel({ c, selected, dispatch, onDone }: Props) {
  const [name, setName] = useState(`Group ${c.groups.length + 1}`);
  const [members, setMembers] = useState(new Set(selected));

  return (
    <>
      <p className="hint">Choose who goes in the new group. Leave everyone off for an empty group.</p>
      <label>
        Group name
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <h4>Members</h4>
      <PlayerChips c={c} value={members} onChange={setMembers} />
      <div className="modal-foot">
        <span />
        <button
          className="primary"
          disabled={!name.trim()}
          onClick={() => {
            dispatch({ type: 'newGroup', playerIds: [...members], name });
            onDone();
          }}
        >
          Add new group
        </button>
      </div>
    </>
  );
}
