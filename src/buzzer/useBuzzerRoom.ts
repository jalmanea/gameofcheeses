import { useEffect, useRef, useState } from 'react';
import type { GameAction, GameState } from '../game/types';
import { buzzesStand, canBuzz, isPhoneMessage, newRoomCode, statusFor } from './protocol';
import { peerTransport } from './peerTransport';
import type { BuzzerTransport, HostRoom } from './transport';

export type RoomStatus = 'opening' | 'open' | 'error';

export interface BuzzerRoom {
  status: RoomStatus;
  code: string;
  /** Each connected phone and the player it picked (null until it picks). */
  phones: { phoneId: string; playerId: string | null }[];
  /** Players who buzzed on this question, in the order the buzzes arrived. */
  buzzOrder: string[];
}

/** The room code is kept for the tab, so a reload or a rematch keeps the phones' code. */
const CODE_KEY = 'game-of-cheeses:buzzer-room';
/** Right after a reload the old room can take a few seconds to free its code. */
const RETRY_MS = 3000;
const SAME_CODE_RETRIES = 3;
const NO_BUZZES: string[] = [];

function storedCode(): string {
  try {
    const saved = sessionStorage.getItem(CODE_KEY);
    if (saved) return saved;
  } catch {
    // no storage: a new code every time
  }
  return newRoomCode();
}

function storeCode(code: string) {
  try {
    sessionStorage.setItem(CODE_KEY, code);
  } catch {
    // ignore
  }
}

/**
 * Host side of phone buzzers: while `enabled`, keeps a room open and tells every phone what its
 * buzzer should show. The first buzz on a question is the game's buzz (the question hides and
 * the timer pauses); the host still picks who answers. Returns null while disabled.
 */
export function useBuzzerRoom(
  state: GameState | null,
  enabled: boolean,
  dispatch: (action: GameAction) => void,
  transport: BuzzerTransport = peerTransport,
): BuzzerRoom | null {
  const [status, setStatus] = useState<RoomStatus>('opening');
  const [code, setCode] = useState(storedCode);
  const [phones, setPhones] = useState<Map<string, string | null>>(() => new Map());
  const [buzzOrder, setBuzzOrder] = useState<string[]>([]);
  const buzzOrderRef = useRef(buzzOrder);
  buzzOrderRef.current = buzzOrder;
  const room = useRef<HostRoom | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const phonesRef = useRef(phones);
  phonesRef.current = phones;
  const dispatchRef = useRef(dispatch);
  dispatchRef.current = dispatch;
  const sameCodeTries = useRef(0);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    setStatus('opening');
    const r = transport.openRoom(code, {
      onReady: () => {
        storeCode(code);
        sameCodeTries.current = 0;
        setStatus('open');
      },
      onPhoneJoined: (phoneId) => {
        setPhones((m) => new Map(m).set(phoneId, null));
        r.send(phoneId, statusFor(stateRef.current, null));
      },
      onPhoneLeft: (phoneId) =>
        setPhones((m) => {
          const next = new Map(m);
          next.delete(phoneId);
          return next;
        }),
      onMessage: (phoneId, data) => {
        if (!isPhoneMessage(data) || !phonesRef.current.has(phoneId)) return;
        if (data.type === 'pick') {
          const known = stateRef.current?.players.some((p) => p.id === data.playerId);
          setPhones((m) => new Map(m).set(phoneId, known ? data.playerId : null));
        } else {
          const playerId = phonesRef.current.get(phoneId);
          const game = stateRef.current;
          if (!playerId || !canBuzz(game, playerId)) return;
          // Buzzes from before the question last came back don't count any more.
          const order = buzzesStand(game) ? buzzOrderRef.current : [];
          if (order.includes(playerId)) return;
          buzzOrderRef.current = [...order, playerId];
          setBuzzOrder(buzzOrderRef.current);
          if (order.length === 0) dispatchRef.current({ type: 'buzz', at: Date.now() });
        }
      },
      onError: (error) => {
        r.close();
        if (error === 'codeTaken' && sameCodeTries.current >= SAME_CODE_RETRIES) {
          // Someone else really has this code: switch to a new one.
          sameCodeTries.current = 0;
          setCode(newRoomCode());
          return;
        }
        if (error === 'codeTaken') sameCodeTries.current++;
        else setStatus('error');
        setTimeout(() => setAttempt((n) => n + 1), RETRY_MS);
      },
    });
    room.current = r;
    return () => {
      room.current = null;
      r.close();
      setPhones(new Map());
    };
  }, [enabled, code, attempt, transport]);

  // Once the question comes back (or moves on), the buzzes are cleared for everyone.
  const order = buzzesStand(state) ? buzzOrder : NO_BUZZES;

  // Every phone gets a fresh status whenever the game, its pick or the buzzes change.
  useEffect(() => {
    const r = room.current;
    if (!r) return;
    for (const [phoneId, playerId] of phones) r.send(phoneId, statusFor(state, playerId, order));
  }, [state, phones, order]);

  if (!enabled) return null;
  return { status, code, phones: [...phones].map(([phoneId, playerId]) => ({ phoneId, playerId })), buzzOrder: order };
}
