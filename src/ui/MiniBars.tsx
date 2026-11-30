import type { PlayerSummary } from '../view';

const KINDS = ['hp', 'mana', 'stamina'] as const;

export function MiniBars({ bars }: { bars?: PlayerSummary['bars'] }) {
  if (!bars) return null;
  return (
    <div className="mini-bars">
      {KINDS.map(
        (k) =>
          bars[k] !== undefined && (
            <div key={k} className={`pool-bar mini ${k}`} title={k}>
              <div className="pool-fill" style={{ width: `${bars[k]}%` }} />
            </div>
          ),
      )}
      {bars.ap && (
        <div className="ap mini-ap">
          {Array.from({ length: bars.ap.max }, (_, i) => (
            <span key={i} className={`ap-dot${i < bars.ap!.cur ? ' on' : ''}`} />
          ))}
        </div>
      )}
    </div>
  );
}
