import { describe, expect, it } from 'vitest';
import { createGame, escapeAction, gameReducer } from './reducer';
import { soundCues } from './soundCues';
import { SAMPLE_BOARD } from './sampleBoard';
import { timeLeft } from './timer';
import type { Board, CheeseId, GameAction, GameState } from './types';

const TEAMS = [
  { name: 'Team 1', color: '#f00' },
  { name: 'Team 2', color: '#00f' },
];
const THREE = [...TEAMS, { name: 'Team 3', color: '#0f0' }];

const plain: Board = { ...SAMPLE_BOARD, cheeseSettings: { ...SAMPLE_BOARD.cheeseSettings, randomCount: 0, fixed: [] } };
const withCheese = (cheese: CheeseId): Board => ({
  ...plain,
  cheeseSettings: { ...plain.cheeseSettings, fixed: [{ categoryIndex: 0, clueIndex: 0, cheese }] },
});

function game(board = plain, players = TEAMS, timerSeconds: number | null = null): GameState {
  return createGame(board, players, { timerSeconds, cheeses: ['gouda', 'brie', 'limburger'], playStyle: 'turns' });
}
const run = (s: GameState, ...actions: GameAction[]) => actions.reduce(gameReducer, s);
const pick = (categoryIndex: number, clueIndex: number, at = 0): GameAction => ({ type: 'selectTile', categoryIndex, clueIndex, at });
const right: GameAction = { type: 'markCorrect', at: 0 };
const wrong: GameAction = { type: 'markWrong', at: 0 };
const scores = (s: GameState) => s.players.map((p) => p.score);

describe('taking turns', () => {
  it('gives the question to the team that picked it, with no buzzing or choosing', () => {
    const s = run(game(), pick(0, 0));
    expect(s.active?.selectedPlayerId).toBe('p1');
    expect(run(s, { type: 'buzz', at: 0 })).toBe(s);
    expect(run(s, { type: 'selectPlayer', playerId: 'p2', at: 0 })).toBe(s);
    expect(run(s, { type: 'selectPlayer', playerId: null, at: 0 })).toBe(s);
  });

  it('passes a wrong answer to the other team without a penalty', () => {
    const s = run(game(), pick(0, 0), wrong);
    expect(scores(s)).toEqual([0, 0]);
    expect(s.active?.selectedPlayerId).toBe('p2');
    expect(s.active?.answerRevealed).toBe(false);
  });

  it('hands the next pick to Team 2 when Team 1 answers right', () => {
    const s = run(game(), pick(0, 0), right);
    expect(scores(s)).toEqual([200, 0]);
    expect(s.phase).toBe('board');
    expect(s.controlPlayerId).toBe('p2');
  });

  it('hands the next pick to Team 2 even when Team 2 stole the question', () => {
    const s = run(game(), pick(0, 0), wrong, right);
    expect(scores(s)).toEqual([0, 200]);
    expect(s.controlPlayerId).toBe('p2');
    // ...and back to Team 1 after that, whoever answers.
    const t = run(s, pick(0, 1), wrong, right);
    expect(scores(t)).toEqual([400, 200]);
    expect(t.controlPlayerId).toBe('p1');
  });

  it('when both teams miss, the answer is shown and the pick still passes on', () => {
    const s = run(game(), pick(0, 0), wrong, wrong);
    expect(s.active?.selectedPlayerId).toBeNull();
    expect(scores(s)).toEqual([0, 0]);
    const revealed = run(s, { type: 'revealAnswer', at: 0 });
    expect(escapeAction(revealed.active!, 0)?.action).toEqual({ type: 'noOne' });
    const closed = run(revealed, { type: 'noOne' });
    expect(closed.controlPlayerId).toBe('p2');
  });

  it('lets the host back out of a mis-picked tile without passing the pick', () => {
    const s = run(game(), pick(0, 0));
    expect(escapeAction(s.active!, 0)?.action).toEqual({ type: 'cancelTile' });
    const back = run(s, { type: 'cancelTile' });
    expect(back.phase).toBe('board');
    expect(back.controlPlayerId).toBe('p1');
  });

  it('goes round every team in seat order from the picker', () => {
    let s = run(game(plain, THREE), pick(0, 0), right); // Team 2 picks next
    s = run(s, pick(0, 1));
    expect(s.active?.selectedPlayerId).toBe('p2');
    s = run(s, wrong);
    expect(s.active?.selectedPlayerId).toBe('p3');
    s = run(s, wrong);
    expect(s.active?.selectedPlayerId).toBe('p1');
    s = run(s, right);
    expect(s.controlPlayerId).toBe('p3');
  });

  it('gives the next team the full timer again', () => {
    const s = run(game(plain, TEAMS, 15), pick(0, 0, 0));
    expect(timeLeft(s.active!.timer!, 10_000)).toBe(5_000);
    const t = run(s, { type: 'markWrong', at: 10_000 });
    expect(timeLeft(t.active!.timer!, 10_000)).toBe(15_000);
    expect(timeLeft(t.active!.timer!, 12_000)).toBe(13_000);
  });

  it('plays the wrong sound when the question passes on', () => {
    const s = run(game(), pick(0, 0));
    expect(soundCues(s, run(s, wrong))).toContain('wrong');
  });

  it('keeps the risk of a Gouda wager', () => {
    const s = run(game(withCheese('gouda')), pick(0, 0), { type: 'dismissCheese', at: 0 }, { type: 'setWager', amount: 300, at: 0 }, wrong);
    expect(scores(s)).toEqual([-300, 0]);
    expect(s.active?.selectedPlayerId).toBeNull(); // answered alone: Team 2 doesn't get it
  });

  it('Limburger: the chosen team answers alone, with no penalty', () => {
    const s = run(game(withCheese('limburger')), pick(0, 0), { type: 'dismissCheese', at: 0 }, { type: 'handOff', playerId: 'p2', at: 0 }, wrong);
    expect(scores(s)).toEqual([0, 0]);
    expect(run(s, { type: 'revealAnswer', at: 0 }, { type: 'noOne' }).controlPlayerId).toBe('p2');
  });

  it('Brie: every team gets a go and every right answer scores', () => {
    const s = run(game(withCheese('brie')), pick(0, 0), { type: 'dismissCheese', at: 0 }, right);
    expect(s.active?.selectedPlayerId).toBe('p2');
    const t = run(s, right, { type: 'noOne' });
    expect(scores(t)).toEqual([200, 200]);
    expect(t.controlPlayerId).toBe('p2');
  });

  it('leaves buzz-in games as they were', () => {
    const s = createGame(plain, TEAMS, { timerSeconds: null, cheeses: [] });
    const t = run(s, pick(0, 0));
    expect(t.active?.selectedPlayerId).toBeNull();
    expect(t.active?.turns).toBeUndefined();
    const u = run(t, { type: 'selectPlayer', playerId: 'p2', at: 0 }, right);
    expect(u.controlPlayerId).toBe('p2');
    expect(run(t, { type: 'selectPlayer', playerId: 'p1', at: 0 }, wrong).players[0].score).toBe(-200);
  });
});
