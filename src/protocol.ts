import type { PoolKey, Target } from './types';
import type { PlayerView } from './view';

/** view = look only. edit = change own HP/Mana/AP (default). admin = also XP and maximums. */
export type Permission = 'view' | 'edit' | 'admin';

export type PlayerRequest =
  | { type: 'award'; targets: Target[] }
  | { type: 'pool'; pool: PoolKey; cur?: number; max?: number }
  | { type: 'setLevel'; target: Target; level: number }
  | { type: 'spend'; target: Target }
  | { type: 'use'; abilityId: string; targetIds?: string[]; damage?: number }
  | { type: 'mod'; op: 'add'; name: string; value: number }
  | { type: 'mod'; op: 'toggle' | 'remove'; modId: string }
  | { type: 'boost'; op: 'add'; name: string; mult: number }
  | { type: 'boost'; op: 'toggle' | 'remove'; boostId: string };

export type ToHost = { k: 'req'; req: PlayerRequest };

export type ToPlayer = { k: 'view'; view: PlayerView; permission: Permission } | { k: 'notice'; text: string };
