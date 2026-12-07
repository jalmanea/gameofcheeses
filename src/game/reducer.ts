import {
  BLUE_DECAY_MS,
  blueValue,
  highestClueValue,
  parmesanValue,
  placeCheeses,
  WHEEL_SEGMENTS,
} from './cheeses';
import {
  hasPlatterStarted,
  platterPayout,
  platterSlots,
  revealPlatterAnswer,
  startPlatter,
  strikePlatter,
  tilePlatter,
} from './platter';
import { pauseTimer, resumeTimer, startTimer, timeLeft } from './timer';
import type { ActiveTile, Board, GameAction, GameSettings, GameState, Player, PlayerInput } from './types';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;

export const DEFAULT_SETTINGS: GameSettings = { timerSeconds: null, cheeses: [] };

/**
 * Builds a fresh game, hiding the board's cheeses. Player ids are deterministic
 * (p1..p6) and randomness is passed in, so this stays pure and testable.
 */
export function createGame(
  board: Board,
  inputs: PlayerInput[],
  settings: GameSettings = DEFAULT_SETTINGS,
  random: () => number = Math.random,
): GameState {
  if (inputs.length < MIN_PLAYERS || inputs.length > MAX_PLAYERS) {
    throw new Error(`A game needs ${MIN_PLAYERS}–${MAX_PLAYERS} players`);
  }
  const players: Player[] = inputs.map((p, i) => ({
    id: `p${i + 1}`,
    name: p.name.trim(),
    color: p.color,
    score: 0,
  }));
  return {
    board,
    settings,
    players,
    controlPlayerId: players[0].id,
    tiles: placeCheeses(board, settings.cheeses, random),
    active: null,
    phase: 'board',
  };
}

export function allTilesPlayed(state: GameState): boolean {
  return state.tiles.every((col) => col.every((t) => t.played));
}

/** The most a Gouda picker may wager: their score or the top clue value, whichever is higher. */
export function maxWager(state: GameState): number {
  const picker = state.players.find((p) => p.id === state.active?.pickerId);
  return Math.max(picker?.score ?? 0, highestClueValue(state.board));
}

/** True if this player has already answered (right or wrong) and can't be selected. */
export function hasAnswered(active: ActiveTile, playerId: string): boolean {
  return active.wrongPlayerIds.includes(playerId) || active.correctPlayerIds.includes(playerId);
}

/** Whether anyone may still be selected to answer this clue. */
function someoneCanAnswer(active: ActiveTile, players: Player[]): boolean {
  if (active.soloPlayerId) return !hasAnswered(active, active.soloPlayerId);
  return players.some((p) => !hasAnswered(active, p.id));
}

/** The player after this one in seat order, wrapping around. */
export function nextPlayerId(players: Player[], playerId: string): string {
  const i = players.findIndex((p) => p.id === playerId);
  return players[(i + 1) % players.length].id;
}

/**
 * Taking turns: who answers next. The picker first, then the others in seat order from the
 * picker, skipping anyone who has already answered. Null once everyone has had a go.
 */
export function nextAnswererId(active: ActiveTile, players: Player[]): string | null {
  const start = Math.max(0, players.findIndex((p) => p.id === active.pickerId));
  for (let k = 0; k < players.length; k++) {
    const p = players[(start + k) % players.length];
    if (!hasAnswered(active, p.id)) return p.id;
  }
  return null;
}

/** Whether a wrong answer costs the clue's value. Never when taking turns, except a Gouda wager; never on Swiss. */
export function wrongCosts(active: ActiveTile): boolean {
  if (active.cheese === 'swiss') return false;
  return !active.turns || active.cheese === 'gouda';
}

/** Backing out to the board is only allowed before the answer is shown or anyone has answered. */
export function canCancel(active: ActiveTile): boolean {
  if (active.platter && hasPlatterStarted(active.platter)) return false;
  return !active.answerRevealed && active.wrongPlayerIds.length === 0 && active.correctPlayerIds.length === 0;
}

/**
 * Closing the tile without (more) scoring: after the reveal, once Brie has a correct
 * answer, or once a Platter round is over.
 */
export function canFinish(active: ActiveTile): boolean {
  if (active.stage === 'platter') return !!active.platter?.finished;
  return active.stage === 'clue' && (active.answerRevealed || active.correctPlayerIds.length > 0);
}

/**
 * The points at stake at time `now`. Usually just `active.value`, but Blue cheese
 * decays while its clock runs (scoring happens while it's paused, so it's stable then).
 */
export function stakeValue(active: ActiveTile, now: number): number {
  if (!active.decay) return active.value;
  return blueValue(active.value, BLUE_DECAY_MS - timeLeft(active.decay, now));
}

/** What Esc does right now, shared by the keyboard handler and the on-screen hints. */
export function escapeAction(active: ActiveTile, at: number): { label: string; action: GameAction } | null {
  const finish = { label: active.correctPlayerIds.length > 0 ? 'done' : 'no one', action: { type: 'noOne' } as const };
  const cancel = { label: 'back to board', action: { type: 'cancelTile' } as const };
  if (active.stage === 'platter' && active.platter) {
    if (active.platter.finished) return { label: 'done', action: { type: 'noOne' } };
    if (hasPlatterStarted(active.platter)) return { label: 'end round', action: { type: 'platterEnd' } };
    return cancel;
  }
  if (active.stage !== 'clue') return canCancel(active) ? cancel : null;
  const unselect = { type: 'selectPlayer', playerId: null, at } as const;
  if (active.answerRevealed) {
    if (active.selectedPlayerId && !active.soloPlayerId && !active.turns) return { label: 'unselect', action: unselect };
    return canFinish(active) ? finish : null;
  }
  if ((active.selectedPlayerId || active.buzzed) && !active.soloPlayerId && !active.turns) {
    return { label: 'cancel buzz', action: unselect };
  }
  if (active.correctPlayerIds.length > 0) return finish;
  return canCancel(active) ? cancel : null;
}

/** The tile's printed value (before any cheese changes it). */
function clueValue(state: GameState, active: ActiveTile): number {
  return state.board.categories[active.categoryIndex].clues[active.clueIndex].value;
}

function addScore(players: Player[], playerId: string, delta: number): Player[] {
  return players.map((p) => (p.id === playerId ? { ...p, score: p.score + delta } : p));
}

/**
 * Feta: the answerer takes 10% of the leader's score. Leaders are worked out
 * before the answerer scores; tied leaders each lose 10%; nothing happens if the
 * answerer is a leader or a leader's score isn't positive.
 */
export function fetaSteal(players: Player[], answererId: string): Player[] {
  const top = Math.max(...players.map((p) => p.score));
  const leaders = players.filter((p) => p.score === top);
  if (leaders.some((p) => p.id === answererId) || top <= 0) return players;
  let result = players;
  for (const leader of leaders) {
    const steal = Math.round(leader.score * 0.1);
    result = addScore(addScore(result, leader.id, -steal), answererId, steal);
  }
  return result;
}

/**
 * Closes the active tile and moves to Results if it was the last one. Every Aged
 * Parmesan still on the board gets a turn older. Taking turns, the pick passes to the
 * player after the picker, whoever answered.
 */
function closeActiveTile(state: GameState): GameState {
  const active = state.active;
  if (!active) return state;
  const tiles = state.tiles.map((col, ci) =>
    col.map((t, ri) => {
      if (ci === active.categoryIndex && ri === active.clueIndex) return { ...t, played: true };
      if (t.cheese === 'parmesan' && !t.played) return { ...t, agedTurns: (t.agedTurns ?? 0) + 1 };
      return t;
    }),
  );
  const controlPlayerId = active.turns ? nextPlayerId(state.players, active.pickerId) : state.controlPlayerId;
  const next: GameState = { ...state, tiles, controlPlayerId, active: null, phase: 'board' };
  return allTilesPlayed(next) ? { ...next, phase: 'results' } : next;
}

/** Puts the clue into play and starts its timer (and Blue cheese's decay). */
function startClue(state: GameState, active: ActiveTile, at: number, patch: Partial<ActiveTile> = {}): GameState {
  const secs = state.settings.timerSeconds;
  // Taking turns, the picker answers first (Gouda and Limburger set their own answerer).
  if (active.turns && !patch.soloPlayerId) patch = { ...patch, selectedPlayerId: active.pickerId };
  return {
    ...state,
    active: {
      ...active,
      ...patch,
      stage: 'clue',
      timer: secs ? startTimer(secs, at) : null,
      decay: active.cheese === 'blue' ? startTimer(BLUE_DECAY_MS / 1000, at) : null,
    },
  };
}

/**
 * Taking turns: the question goes to the next player in line with a fresh timer (Blue cheese
 * keeps decaying), or, once everyone has answered, the clocks stop.
 */
function passTurn(state: GameState, active: ActiveTile, at: number): ActiveTile {
  const nextId = nextAnswererId(active, state.players);
  if (!nextId) return { ...active, selectedPlayerId: null, ...pauseClocks(active, at) };
  const secs = state.settings.timerSeconds;
  return { ...active, selectedPlayerId: nextId, timer: secs && !active.answerRevealed ? startTimer(secs, at) : active.timer };
}

/** Stops the clue's clocks: the timer and Blue cheese's decay. */
function pauseClocks(active: ActiveTile, at: number): Pick<ActiveTile, 'timer' | 'decay'> {
  return { timer: active.timer && pauseTimer(active.timer, at), decay: active.decay && pauseTimer(active.decay, at) };
}

/** Restarts the clocks, unless the answer is already showing. */
function resumeClocks(active: ActiveTile, at: number): Pick<ActiveTile, 'timer' | 'decay'> {
  if (active.answerRevealed) return { timer: active.timer, decay: active.decay };
  return { timer: active.timer && resumeTimer(active.timer, at), decay: active.decay && resumeTimer(active.decay, at) };
}

/**
 * The whole game's rules. Pure: no React, no DOM, no randomness.
 * Invalid actions return the *same* state object, so callers (e.g. the undo
 * history) can tell that nothing happened.
 */
export function gameReducer(state: GameState, action: GameAction): GameState {
  const active = state.active;
  switch (action.type) {
    case 'selectTile': {
      if (state.phase !== 'board') return state;
      const tile = state.tiles[action.categoryIndex]?.[action.clueIndex];
      if (!tile || tile.played) return state;
      const clue = state.board.categories[action.categoryIndex].clues[action.clueIndex];
      const cheese = tile.cheese ?? null;
      let value = clue.value;
      if (cheese === 'mozzarella') value = clue.value * 2;
      if (cheese === 'parmesan') value = parmesanValue(clue.value, tile.agedTurns ?? 0);
      if (cheese === 'platter') value = Math.round(clue.value * state.board.cheeseSettings.platterPotMultiplier);
      const opened: ActiveTile = {
        categoryIndex: action.categoryIndex,
        clueIndex: action.clueIndex,
        value,
        cheese,
        stage: 'cheese',
        pickerId: state.controlPlayerId,
        soloPlayerId: null,
        answerRevealed: false,
        buzzed: false,
        selectedPlayerId: null,
        wrongPlayerIds: [],
        correctPlayerIds: [],
        timer: null,
        decay: null,
        wheelSegment: null,
        platter: null,
        ...(state.settings.playStyle === 'turns' ? { turns: true } : {}),
      };
      const next: GameState = { ...state, phase: 'clue', active: opened };
      // A cheese tile shows its Cheese Reveal splash first.
      return cheese ? next : startClue(next, opened, action.at);
    }

    case 'dismissCheese': {
      if (!active || active.stage !== 'cheese') return state;
      if (active.cheese === 'gouda') return { ...state, active: { ...active, stage: 'wager' } };
      if (active.cheese === 'limburger') return { ...state, active: { ...active, stage: 'handoff' } };
      if (active.cheese === 'wheel') return { ...state, active: { ...active, stage: 'spin' } };
      if (active.cheese === 'platter') {
        const prompt = tilePlatter(state.board, active.categoryIndex, active.clueIndex);
        // Placement only puts a Platter on a tile with survey answers; without them, play it as a normal clue.
        if (!prompt || platterSlots(prompt).length === 0) {
          return startClue(state, active, action.at, { value: clueValue(state, active) });
        }
        return { ...state, active: { ...active, stage: 'platter', platter: startPlatter(active.pickerId) } };
      }
      return startClue(state, active, action.at);
    }

    case 'spinWheel': {
      if (!active || active.stage !== 'spin' || active.wheelSegment !== null) return state;
      const multiplier = WHEEL_SEGMENTS[action.segment];
      if (multiplier === undefined) return state;
      return {
        ...state,
        active: { ...active, wheelSegment: action.segment, value: Math.round(clueValue(state, active) * multiplier) },
      };
    }

    case 'beginClue': {
      if (!active || active.stage !== 'spin' || active.wheelSegment === null) return state;
      return startClue(state, active, action.at);
    }

    case 'platterReveal': {
      const round = active?.platter;
      if (!active || active.stage !== 'platter' || !round || round.finished || !round.turnPlayerId) return state;
      const prompt = tilePlatter(state.board, active.categoryIndex, active.clueIndex);
      if (!prompt || !platterSlots(prompt).includes(action.answerIndex)) return state;
      if (round.found.some((f) => f.answerIndex === action.answerIndex)) return state;
      const payout = platterPayout(prompt.answers[action.answerIndex].points, active.value);
      return {
        ...state,
        players: addScore(state.players, round.turnPlayerId, payout),
        active: { ...active, platter: revealPlatterAnswer(round, prompt, state.players, action.answerIndex) },
      };
    }

    case 'platterStrike': {
      const round = active?.platter;
      if (!active || active.stage !== 'platter' || !round || round.finished || !round.turnPlayerId) return state;
      return { ...state, active: { ...active, platter: strikePlatter(round, state.players) } };
    }

    case 'platterEnd': {
      const round = active?.platter;
      if (!active || active.stage !== 'platter' || !round || round.finished) return state;
      return { ...state, active: { ...active, platter: { ...round, turnPlayerId: null, finished: true } } };
    }

    case 'setWager': {
      if (!active || active.stage !== 'wager') return state;
      const amount = Math.round(action.amount);
      if (!Number.isFinite(amount) || amount < 0 || amount > maxWager(state)) return state;
      return startClue(state, active, action.at, {
        value: amount,
        soloPlayerId: active.pickerId,
        selectedPlayerId: active.pickerId,
      });
    }

    case 'handOff': {
      if (!active || active.stage !== 'handoff' || action.playerId === active.pickerId) return state;
      if (!state.players.some((p) => p.id === action.playerId)) return state;
      return startClue(state, active, action.at, {
        soloPlayerId: action.playerId,
        selectedPlayerId: action.playerId,
      });
    }

    case 'revealAnswer': {
      if (!active || active.stage !== 'clue' || active.answerRevealed) return state;
      // Showing the answer stops the clock.
      return { ...state, active: { ...active, answerRevealed: true, ...pauseClocks(active, action.at) } };
    }

    case 'buzz': {
      if (!active || active.stage !== 'clue' || active.answerRevealed || active.buzzed) return state;
      if (active.soloPlayerId || active.turns || !someoneCanAnswer(active, state.players)) return state;
      return { ...state, active: { ...active, buzzed: true, ...pauseClocks(active, action.at) } };
    }

    case 'selectPlayer': {
      // Taking turns, the order decides who answers.
      if (!active || active.stage !== 'clue' || active.soloPlayerId || active.turns) return state;

      if (action.playerId === null) {
        // Back to the open question: clears the selection and any buzz (e.g. a false alarm).
        if (!active.selectedPlayerId && !active.buzzed) return state;
        return {
          ...state,
          active: { ...active, selectedPlayerId: null, buzzed: false, ...resumeClocks(active, action.at) },
        };
      }
      if (active.selectedPlayerId === action.playerId) return state;
      if (!state.players.some((p) => p.id === action.playerId)) return state;
      if (hasAnswered(active, action.playerId)) return state;
      // Picking a player implies a buzz, so it also hides the question and pauses the clock.
      return {
        ...state,
        active: { ...active, selectedPlayerId: action.playerId, buzzed: true, ...pauseClocks(active, action.at) },
      };
    }

    case 'markCorrect': {
      const playerId = active?.selectedPlayerId;
      if (!active || active.stage !== 'clue' || !playerId) return state;
      const before = active.cheese === 'feta' ? fetaSteal(state.players, playerId) : state.players;
      const players = addScore(before, playerId, stakeValue(active, action.at));

      if (active.cheese === 'brie') {
        // Brie: the tile stays open so more players can be marked correct.
        // The first correct player takes board control.
        const updated: ActiveTile = {
          ...active,
          correctPlayerIds: [...active.correctPlayerIds, playerId],
          selectedPlayerId: null,
          buzzed: false,
        };
        // Taking turns, the next player in line answers too; the pick passes on as usual.
        if (active.turns) return { ...state, players, active: passTurn(state, updated, action.at) };
        return {
          ...state,
          players,
          controlPlayerId: active.correctPlayerIds.length === 0 ? playerId : state.controlPlayerId,
          active: { ...updated, ...(someoneCanAnswer(updated, state.players) ? resumeClocks(active, action.at) : {}) },
        };
      }
      return closeActiveTile({ ...state, players, controlPlayerId: playerId });
    }

    case 'markWrong': {
      const playerId = active?.selectedPlayerId;
      if (!active || active.stage !== 'clue' || !playerId) return state;
      const penalty = wrongCosts(active) ? stakeValue(active, action.at) : 0;
      const updated: ActiveTile = {
        ...active,
        selectedPlayerId: null,
        wrongPlayerIds: [...active.wrongPlayerIds, playerId],
        // The question comes back for anyone else who can still answer.
        buzzed: false,
      };
      if (active.turns && !active.soloPlayerId) {
        return {
          ...state,
          players: penalty ? addScore(state.players, playerId, -penalty) : state.players,
          active: passTurn(state, updated, action.at),
        };
      }
      // The others get whatever time was left; if nobody can answer, the clocks stay stopped.
      const clocks = someoneCanAnswer(updated, state.players) ? resumeClocks(active, action.at) : pauseClocks(active, action.at);
      return {
        ...state,
        players: penalty ? addScore(state.players, playerId, -penalty) : state.players,
        active: { ...updated, ...clocks },
      };
    }

    case 'noOne': {
      if (!active || !canFinish(active)) return state;
      return closeActiveTile(state);
    }

    case 'cancelTile': {
      // Back out of a tile picked by mistake, so it can be played later.
      if (!active || !canCancel(active)) return state;
      return { ...state, active: null, phase: 'board' };
    }

    case 'adjustScore': {
      if (!Number.isFinite(action.delta) || action.delta === 0) return state;
      if (!state.players.some((p) => p.id === action.playerId)) return state;
      return { ...state, players: addScore(state.players, action.playerId, action.delta) };
    }

    case 'setControl': {
      if (state.controlPlayerId === action.playerId) return state;
      if (!state.players.some((p) => p.id === action.playerId)) return state;
      return { ...state, controlPlayerId: action.playerId };
    }

    default: {
      const unknown: never = action;
      void unknown;
      return state;
    }
  }
}

export interface Standing {
  player: Player;
  /** Competition ranking: tied players share a rank (1, 1, 3, ...). */
  rank: number;
}

export function getStandings(players: Player[]): Standing[] {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  return sorted.map((player) => ({
    player,
    rank: 1 + sorted.filter((p) => p.score > player.score).length,
  }));
}

/** Every player with the top score (more than one means a tie). */
export function getWinners(players: Player[]): Player[] {
  if (players.length === 0) return [];
  const top = Math.max(...players.map((p) => p.score));
  return players.filter((p) => p.score === top);
}
