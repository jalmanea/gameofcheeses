import { useEffect, useRef, useState } from 'react';
import { isHostMessage, normalizeRoomCode, type HostMessage, type PhoneMessage } from '../buzzer/protocol';
import { peerTransport } from '../buzzer/peerTransport';
import type { PhoneConnection, TransportError } from '../buzzer/transport';

/** Tries again this long after losing the host (a reload, a phone waking up, a blip). */
const RETRY_MS = 2500;

type Link = { kind: 'connecting' } | { kind: 'connected' } | { kind: 'lost'; error: TransportError | null };

const pickKey = (code: string) => `game-of-cheeses:buzzer-pick:${code}`;

function storedPick(code: string): string | null {
  try {
    return sessionStorage.getItem(pickKey(code));
  } catch {
    return null;
  }
}

function storePick(code: string, playerId: string | null) {
  try {
    if (playerId) sessionStorage.setItem(pickKey(code), playerId);
    else sessionStorage.removeItem(pickKey(code));
  } catch {
    // ignore
  }
}

/** The page players open on their phones: ?buzz=CODE. */
export function BuzzerPhone({ initialCode }: { initialCode: string }) {
  const [code, setCode] = useState(() => normalizeRoomCode(initialCode));
  if (!code) return <CodeEntry initial={initialCode} onJoin={setCode} />;
  return <Buzzer code={code} onLeave={() => setCode(null)} />;
}

function CodeEntry({ initial, onJoin }: { initial: string; onJoin: (code: string) => void }) {
  const [typed, setTyped] = useState(initial);
  const code = normalizeRoomCode(typed);
  return (
    <main className="phone phone-join">
      <h1>🧀 Game of Cheeses</h1>
      <form
        className="phone-join-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (code) onJoin(code);
        }}
      >
        <label htmlFor="room-code">Room code</label>
        <input
          id="room-code"
          className="text-input phone-code-input"
          value={typed}
          autoFocus
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={8}
          placeholder="ABCDE"
          onChange={(e) => setTyped(e.target.value)}
        />
        <button className="btn btn-primary" disabled={!code}>
          Join
        </button>
      </form>
      <p className="hint">The code is on the host's screen.</p>
    </main>
  );
}

function Buzzer({ code, onLeave }: { code: string; onLeave: () => void }) {
  const [link, setLink] = useState<Link>({ kind: 'connecting' });
  const [status, setStatus] = useState<HostMessage | null>(null);
  const [attempt, setAttempt] = useState(0);
  const conn = useRef<PhoneConnection | null>(null);
  const pick = useRef(storedPick(code));

  useEffect(() => {
    setLink({ kind: 'connecting' });
    let retry: ReturnType<typeof setTimeout> | undefined;
    const tryAgain = () => {
      retry = setTimeout(() => setAttempt((n) => n + 1), RETRY_MS);
    };
    const c = peerTransport.joinRoom(code, {
      onOpen: () => {
        setLink({ kind: 'connected' });
        // Back after a drop: tell the host who we are again.
        if (pick.current) c.send({ type: 'pick', playerId: pick.current } satisfies PhoneMessage);
      },
      onMessage: (data) => {
        if (isHostMessage(data)) setStatus(data);
      },
      onClose: () => {
        setLink({ kind: 'lost', error: null });
        tryAgain();
      },
      onError: (error) => {
        setLink({ kind: 'lost', error });
        tryAgain();
      },
    });
    conn.current = c;
    return () => {
      clearTimeout(retry);
      conn.current = null;
      c.close();
    };
  }, [code, attempt]);

  // Phones put background pages to sleep: reconnect straight away when the page is back.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && link.kind === 'lost') setAttempt((n) => n + 1);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [link.kind]);

  const send = (m: PhoneMessage) => conn.current?.send(m);
  const choose = (playerId: string | null) => {
    pick.current = playerId;
    storePick(code, playerId);
    if (playerId) send({ type: 'pick', playerId });
    // Show the change straight away; the host's next status confirms it.
    setStatus((s) => (s ? { ...s, you: playerId } : s));
  };

  // Buzz feels instant: react on touch, not on the click that follows it.
  const buzzer = status?.buzzer;
  const answering = buzzer === 'answering' && !!status?.you;
  const wasAnswering = useRef(false);
  useEffect(() => {
    if (answering && !wasAnswering.current) navigator.vibrate?.(200);
    wasAnswering.current = answering;
  }, [answering]);

  if (link.kind !== 'connected' || !status) {
    const message =
      link.kind === 'lost' && link.error === 'noRoom'
        ? `Looking for room ${code}… Is the game open on the host's screen?`
        : link.kind === 'lost' && link.error === 'network'
          ? "Can't reach the game. Some school and office Wi-Fi blocks this: try mobile data. Still trying…"
          : link.kind === 'lost'
            ? 'Lost the game. Reconnecting…'
            : `Joining room ${code}…`;
    return (
      <main className="phone phone-join">
        <h1>🧀 Game of Cheeses</h1>
        <p className="phone-message" role="status">
          {message}
        </p>
        <button className="btn btn-small btn-ghost" onClick={onLeave}>
          Use a different code
        </button>
      </main>
    );
  }

  const me = status.players.find((p) => p.id === status.you);
  if (!me) {
    return (
      <main className="phone phone-join">
        <h1>Who are you?</h1>
        {status.players.length === 0 ? (
          <p className="phone-message">Waiting for the host to start a game…</p>
        ) : (
          <div className="phone-players">
            {status.players.map((p) => (
              <button key={p.id} className="btn phone-player" style={{ borderColor: p.color }} onClick={() => choose(p.id)}>
                <span className="phone-player-dot" style={{ background: p.color }} />
                {p.name}
              </button>
            ))}
          </div>
        )}
      </main>
    );
  }

  const place = status.buzzPlace;
  // After the first buzz the others can still buzz, to get in line in case it's wrong.
  const open = buzzer === 'open' || (buzzer === 'buzzed' && place === null);
  const label: Record<string, string> = {
    waiting: 'Wait for the question…',
    open: 'BUZZ!',
    buzzed: place === null ? 'BUZZ!' : place === 1 ? 'You buzzed first! Wait for the host' : `You buzzed #${place}. Wait for the host`,
    answering: 'Your turn! Answer now',
    taken: `${status.answering ?? 'Someone'} is answering`,
    out: 'You already answered this one',
    solo: `${status.answering ?? 'Someone'} is answering alone`,
  };
  return (
    <main className="phone phone-buzzer" style={{ ['--player' as string]: me.color }}>
      <header className="phone-header">
        <span className="phone-player-dot" style={{ background: me.color }} />
        <strong>{me.name}</strong>
        <button className="btn btn-small btn-ghost" onClick={() => choose(null)}>
          Not you?
        </button>
      </header>
      <button
        className={`buzz-button buzz-${buzzer}`}
        disabled={!open}
        onPointerDown={(e) => {
          if (!open) return;
          e.preventDefault();
          send({ type: 'buzz' });
        }}
        onKeyDown={(e) => {
          if (open && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            send({ type: 'buzz' });
          }
        }}
        aria-live="polite"
      >
        {label[buzzer ?? 'waiting']}
        {buzzer === 'buzzed' && place === null && <small>Someone buzzed already</small>}
      </button>
    </main>
  );
}
