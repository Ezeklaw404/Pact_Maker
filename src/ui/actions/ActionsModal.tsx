import { useState } from 'react';
import type { Action } from '../../reducer';
import type { Campaign } from '../../types';
import { Modal } from '../parts';
import { ActionPanel } from './ActionPanel';
import { GrantPanel } from './GrantPanel';
import { GroupsPanel } from './GroupsPanel';
import { RestPanel } from './RestPanel';
import { TemplatesPanel } from './TemplatesPanel';
import { UpkeepPanel } from './UpkeepPanel';

const TABS = ['Upkeep', 'Rest', 'Grant XP', 'Action', 'Templates', 'Groups'] as const;
type ActionsTab = (typeof TABS)[number];

interface Props {
  c: Campaign;
  selected: string[];
  actors: string[];
  grantDefault: string[];
  dispatch: (a: Action) => void;
  onClose: () => void;
}

export function ActionsModal({ c, selected, actors, grantDefault, dispatch, onClose }: Props) {
  const [tab, setTab] = useState<ActionsTab>('Upkeep');
  const common = { c, dispatch, onDone: onClose };

  return (
    <Modal title="Actions" onClose={onClose}>
      <div className="tabs">
        {TABS.map((t) => (
          <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === 'Action' && <ActionPanel {...common} initialPlayers={actors} />}
      {tab === 'Grant XP' && <GrantPanel {...common} initialPlayers={grantDefault} />}
      {tab === 'Rest' && <RestPanel {...common} initialPlayers={actors} />}
      {tab === 'Upkeep' && <UpkeepPanel {...common} initialPlayers={actors} />}
      {tab === 'Templates' && <TemplatesPanel {...common} selected={selected} />}
      {tab === 'Groups' && <GroupsPanel {...common} selected={selected} />}
    </Modal>
  );
}
