import { joinUrl } from '../buzzer/protocol';
import type { BuzzerRoom } from '../buzzer/useBuzzerRoom';
import type { GameState } from '../game/types';
import { QrCode } from './JoinCard';

interface Props {
  state: GameState;
  /** The open room, or null while phone buzzers are off. */
  room: BuzzerRoom | null;
  onToggle: (on: boolean) => void;
  showCode: boolean;
  onShowCode: (show: boolean) => void;
  onClose: () => void;
}

/** Host-only: turn phone buzzers on or off, see the room code and who has joined. */
export function BuzzerPanel({ state, room, onToggle, showCode, onShowCode, onClose }: Props) {
  return (
    <section className="adjust buzzer-panel" aria-label="Phone buzzers">
      <div className="row">
        <label className="setup-toggle">
          <input type="checkbox" checked={!!room} onChange={(e) => onToggle(e.target.checked)} /> Phone buzzers
        </label>
        <button className="btn btn-small btn-ghost" onClick={onClose} aria-label="Close phone buzzers">
          ✕
        </button>
      </div>
      {!room ? (
        <p className="hint">Players buzz from their phones. A buzz hides the question and pauses the timer; you still pick who answers.</p>
      ) : (
        <>
          <div className="buzzer-room">
            {room.status === 'open' && <QrCode text={joinUrl(room.code)} className="buzzer-panel-qr" />}
            <div>
              <div className="join-code">{room.code}</div>
              <p className="hint">
                {room.status === 'open'
                  ? 'Players scan the code, or open this game and type the code.'
                  : room.status === 'opening'
                    ? 'Opening the room…'
                    : "Can't reach the buzzer service. Check the internet connection. Still trying…"}
              </p>
              {room.status === 'open' && (
                <button className="btn btn-small" onClick={() => void navigator.clipboard?.writeText(joinUrl(room.code))}>
                  Copy join link
                </button>
              )}
            </div>
          </div>
          <label className="setup-toggle">
            <input type="checkbox" checked={showCode} onChange={(e) => onShowCode(e.target.checked)} /> Show the join code on the board
          </label>
          <ul className="buzzer-players">
            {state.players.map((p) => {
              const count = room.phones.filter((ph) => ph.playerId === p.id).length;
              return (
                <li key={p.id}>
                  <span className="phone-player-dot" style={{ background: p.color }} /> {p.name}:{' '}
                  {count === 0 ? <span className="hint">no phone</span> : count === 1 ? '📱 joined' : `📱 ${count} phones`}
                </li>
              );
            })}
          </ul>
          {room.phones.some((ph) => !ph.playerId) && (
            <p className="hint">{room.phones.filter((ph) => !ph.playerId).length} phone(s) still choosing a player.</p>
          )}
        </>
      )}
    </section>
  );
}

/** Host-only: who buzzed on this question, in the order the buzzes arrived. */
export function BuzzOrder({ state, order }: { state: GameState; order: string[] }) {
  if (order.length === 0) return null;
  return (
    <div className="buzz-order" role="status">
      <strong>Buzzed:</strong>
      {order.map((id, i) => {
        const p = state.players.find((x) => x.id === id);
        return p ? (
          <span key={id} className="buzz-order-player">
            {i + 1}. <span className="phone-player-dot" style={{ background: p.color }} /> {p.name}
          </span>
        ) : null;
      })}
    </div>
  );
}
