import { describe, expect, it } from 'vitest';
import { createGame, gameReducer } from '../game/reducer';
import { SAMPLE_BOARD } from '../game/sampleBoard';
import type { GameAction, GameState } from '../game/types';
import {
  buzzerState,
  buzzesStand,
  buzzPageCode,
  canBuzz,
  isPhoneMessage,
  joinUrl,
  newRoomCode,
  normalizeRoomCode,
  statusFor,
} from './protocol';

const PLAYERS = [
  { name: 'Ann', color: '#d62828' },
  { name: 'Bob', color: '#2f6fdb' },
  { name: 'Cy', color: '#2a9d4b' },
];

/** A game with Geography 200 (no cheese) open. */
function openQuestion(): GameState {
  const game = createGame(SAMPLE_BOARD, PLAYERS, { timerSeconds: 15, cheeses: [] });
  return gameReducer(game, { type: 'selectTile', categoryIndex: 0, clueIndex: 0, at: 0 });
}

const play = (state: GameState, ...actions: GameAction[]) => actions.reduce(gameReducer, state);

describe('phone buzzers', () => {
  it('opens the buzzers only while a question is up', () => {
    const board = createGame(SAMPLE_BOARD, PLAYERS, { timerSeconds: null, cheeses: [] });
    expect(buzzerState(board, 'p1').buzzer).toBe('waiting');
    const q = openQuestion();
    expect(buzzerState(q, 'p1').buzzer).toBe('open');
    expect(canBuzz(q, 'p1')).toBe(true);
    expect(buzzerState(play(q, { type: 'revealAnswer', at: 1 }), 'p1').buzzer).toBe('waiting');
  });

  it("locks everyone after a buzz, but lets the others join the order until the host picks", () => {
    const buzzed = play(openQuestion(), { type: 'buzz', at: 1000 });
    expect(buzzed.active?.buzzed).toBe(true);
    expect(buzzed.active?.timer?.runningSince).toBeNull(); // the game's own buzz pauses the timer
    expect(buzzerState(buzzed, 'p2').buzzer).toBe('buzzed');
    expect(canBuzz(buzzed, 'p2')).toBe(true);
    expect(statusFor(buzzed, 'p2', ['p1', 'p2']).buzzPlace).toBe(2);
    expect(statusFor(buzzed, 'p3', ['p1', 'p2']).buzzPlace).toBeNull();

    const picked = play(buzzed, { type: 'selectPlayer', playerId: 'p1', at: 1000 });
    expect(buzzerState(picked, 'p1')).toEqual({ buzzer: 'answering', answering: 'Ann' });
    expect(buzzerState(picked, 'p2')).toEqual({ buzzer: 'taken', answering: 'Ann' });
    expect(canBuzz(picked, 'p2')).toBe(false);
  });

  it('clears the buzzes when a wrong answer brings the question back', () => {
    const picked = play(openQuestion(), { type: 'buzz', at: 1000 }, { type: 'selectPlayer', playerId: 'p1', at: 1000 });
    expect(buzzesStand(picked)).toBe(true);
    const back = play(picked, { type: 'markWrong', at: 2000 });
    expect(buzzesStand(back)).toBe(false);
    expect(buzzerState(back, 'p2').buzzer).toBe('open');
    expect(buzzerState(back, 'p1').buzzer).toBe('out');
    expect(canBuzz(back, 'p1')).toBe(false);
    expect(statusFor(back, 'p2', []).buzzPlace).toBeNull();
  });

  it('keeps buzzers shut while someone answers alone', () => {
    const q = openQuestion();
    const solo: GameState = { ...q, active: { ...q.active!, soloPlayerId: 'p2', selectedPlayerId: 'p2' } };
    expect(buzzerState(solo, 'p1')).toEqual({ buzzer: 'solo', answering: 'Bob' });
    expect(buzzerState(solo, 'p2').buzzer).toBe('answering');
  });

  it("tells a phone the players, and forgets a pick that isn't in the game", () => {
    const status = statusFor(openQuestion(), 'p9');
    expect(status.you).toBeNull();
    expect(status.players.map((p) => p.name)).toEqual(['Ann', 'Bob', 'Cy']);
  });

  it('only accepts well-formed messages from phones', () => {
    expect(isPhoneMessage({ type: 'buzz' })).toBe(true);
    expect(isPhoneMessage({ type: 'pick', playerId: 'p1' })).toBe(true);
    expect(isPhoneMessage({ type: 'pick', playerId: 7 })).toBe(false);
    expect(isPhoneMessage({ type: 'score', delta: 1000 })).toBe(false);
    expect(isPhoneMessage('buzz')).toBe(false);
  });

  it('makes readable room codes and join links', () => {
    const code = newRoomCode();
    expect(normalizeRoomCode(code)).toBe(code);
    expect(normalizeRoomCode(' ab c2d ')).toBe('ABC2D');
    expect(normalizeRoomCode('AB10O')).toBeNull(); // no look-alike characters
    expect(normalizeRoomCode('ABC')).toBeNull();
    const url = joinUrl('ABC2D', 'https://example.github.io/gameofcheeses/?audience#x');
    expect(url).toBe('https://example.github.io/gameofcheeses/?buzz=ABC2D');
    expect(buzzPageCode(new URL(url).search)).toBe('ABC2D');
    expect(buzzPageCode('?buzz')).toBe('');
    expect(buzzPageCode('')).toBeNull();
  });
});
