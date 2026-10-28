// Phone buzzers: what the host's game and the players' phones say to each other, and what a
// phone shows. A buzz from a phone does what the host's buzz key does: it hides the question and
// pauses the timer. It never picks who answers; the host still does that, helped by the order
// the buzzes came in. Everything here is plain and pure, so it doesn't care how messages travel
// (see transport.ts).
import { hasAnswered } from '../game/reducer';
import type { GameState } from '../game/types';

/** A player as a phone sees them, to pick who they are. */
export interface PhonePlayer {
  id: string;
  name: string;
  color: string;
}

/**
 * What a phone's buzzer is doing:
 *   waiting    no question is open (or the answer is showing): buzzing does nothing
 *   open       a question is open and this player can buzz
 *   buzzed     someone buzzed; the host is choosing who answers
 *   answering  the host picked this player to answer
 *   taken      the host picked someone else to answer
 *   out        this player already answered this question
 *   solo       someone is answering alone (Gouda, Limburger)
 */
export type BuzzerState = 'waiting' | 'open' | 'buzzed' | 'answering' | 'taken' | 'out' | 'solo';

export type HostMessage = {
  type: 'status';
  players: PhonePlayer[];
  /** The player this phone picked, or null until it picks (or if that player left the game). */
  you: string | null;
  buzzer: BuzzerState;
  /** Who is answering, for 'taken' and 'solo'. */
  answering: string | null;
  /** This player's place in the buzz order (1 = first), or null if they haven't buzzed. */
  buzzPlace: number | null;
};

export type PhoneMessage =
  /** Which player this phone is. */
  | { type: 'pick'; playerId: string }
  | { type: 'buzz' };

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;

/** Checks a message from a phone; phones are other people's devices, so anything else is ignored. */
export function isPhoneMessage(data: unknown): data is PhoneMessage {
  if (!isObject(data)) return false;
  if (data.type === 'buzz') return true;
  return data.type === 'pick' && typeof data.playerId === 'string' && data.playerId.length < 50;
}

export function isHostMessage(data: unknown): data is HostMessage {
  return isObject(data) && data.type === 'status' && Array.isArray(data.players) && typeof data.buzzer === 'string';
}

/** Whether the question is open for buzzing at all (not counting who already answered). */
function openQuestion(state: GameState | null) {
  const active = state?.phase === 'clue' ? state.active : null;
  return active && active.stage === 'clue' && !active.answerRevealed ? active : null;
}

/** What a phone should show for `playerId` (null if it hasn't picked a player yet). */
export function buzzerState(state: GameState | null, playerId: string | null): { buzzer: BuzzerState; answering: string | null } {
  const active = openQuestion(state);
  if (!state || !active) return { buzzer: 'waiting', answering: null };
  const nameOf = (id: string) => state.players.find((p) => p.id === id)?.name ?? null;
  if (active.soloPlayerId) {
    return { buzzer: active.soloPlayerId === playerId ? 'answering' : 'solo', answering: nameOf(active.soloPlayerId) };
  }
  if (active.selectedPlayerId) {
    return { buzzer: active.selectedPlayerId === playerId ? 'answering' : 'taken', answering: nameOf(active.selectedPlayerId) };
  }
  if (playerId && hasAnswered(active, playerId)) return { buzzer: 'out', answering: null };
  if (active.buzzed) return { buzzer: 'buzzed', answering: null };
  return { buzzer: 'open', answering: null };
}

/**
 * Whether a buzz from this player counts: the question is open to them, and the host hasn't
 * picked anyone yet. Buzzes after the first don't change the game, they just join the order.
 */
export function canBuzz(state: GameState | null, playerId: string): boolean {
  const { buzzer } = buzzerState(state, playerId);
  return buzzer === 'open' || buzzer === 'buzzed';
}

/**
 * Whether buzzes made so far still stand. They're cleared whenever the question comes back
 * (after a wrong answer, or the host clears a buzz), on a new question, and when it ends.
 */
export function buzzesStand(state: GameState | null): boolean {
  return !!openQuestion(state)?.buzzed;
}

/** The status message for one phone. `buzzOrder` is the players who buzzed, first first. */
export function statusFor(state: GameState | null, playerId: string | null, buzzOrder: string[] = []): HostMessage {
  const players = (state?.players ?? []).map(({ id, name, color }) => ({ id, name, color }));
  const you = playerId && players.some((p) => p.id === playerId) ? playerId : null;
  const place = you ? buzzOrder.indexOf(you) : -1;
  return { type: 'status', players, you, ...buzzerState(state, you), buzzPlace: place >= 0 ? place + 1 : null };
}

// Room codes: short, easy to read out, no look-alike letters (no I/O/0/1).
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 5;

export function newRoomCode(random: () => number = Math.random): string {
  return Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[Math.floor(random() * CODE_LETTERS.length)]).join('');
}

/** Tidies a typed code ("ab c2d" → "ABC2D"); null if it can't be a room code. */
export function normalizeRoomCode(typed: string): string | null {
  const code = typed.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return code.length === CODE_LENGTH && [...code].every((c) => CODE_LETTERS.includes(c)) ? code : null;
}

const BUZZ_PARAM = 'buzz';

/** The page phones open to join: this app with ?buzz=CODE. */
export function joinUrl(code: string, base: string = window.location.href): string {
  const url = new URL(base);
  url.search = `?${BUZZ_PARAM}=${code}`;
  url.hash = '';
  return url.href;
}

/** On a phone's join page: the code from the URL ('' if there's none to fill in), else null. */
export function buzzPageCode(search: string = window.location.search): string | null {
  const params = new URLSearchParams(search);
  return params.has(BUZZ_PARAM) ? (params.get(BUZZ_PARAM) ?? '') : null;
}
