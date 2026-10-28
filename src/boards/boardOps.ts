// Pure helpers for creating, resizing and checking boards. No React, no storage.
import { canBeRandom } from '../game/cheeses';
import { blankPlatterAnswers, cluePlatter, isUsablePrompt, MAX_PLATTER_ANSWERS, MIN_PLATTER_ANSWERS } from '../game/platter';
import type { Board, Category, CheeseId, CheeseSettings, Clue, PlatterPrompt } from '../game/types';

export const MIN_CATEGORIES = 3;
export const MAX_CATEGORIES = 8;
export const MIN_ROWS = 3;
export const MAX_ROWS = 6;
export const MAX_TITLE_LENGTH = 60;

export const DEFAULT_CHEESE_SETTINGS: CheeseSettings = {
  randomCount: 0,
  pool: [],
  fixed: [],
  platterPotMultiplier: 2,
};

/** Default value for a row: 200, 400, 600, ... */
export function defaultValue(rowIndex: number): number {
  return (rowIndex + 1) * 200;
}

function blankClue(rowIndex: number): Clue {
  return { value: defaultValue(rowIndex), clue: '', answer: '' };
}

function blankCategory(rows: number): Category {
  return { name: '', clues: Array.from({ length: rows }, (_, i) => blankClue(i)) };
}

export function createBlankBoard(id: string, categories = 6, rows = 5): Board {
  return {
    id,
    title: 'Untitled board',
    categories: Array.from({ length: categories }, () => blankCategory(rows)),
    cheeseSettings: { ...DEFAULT_CHEESE_SETTINGS },
  };
}

export function rowCount(board: Board): number {
  return board.categories[0]?.clues.length ?? 0;
}

export function addCategory(board: Board): Board {
  if (board.categories.length >= MAX_CATEGORIES) return board;
  return { ...board, categories: [...board.categories, blankCategory(rowCount(board))] };
}

export const MAX_RANDOM_CHEESES = 10;

type Fixed = CheeseSettings['fixed'];

function withFixed(board: Board, fixed: Fixed): Board {
  return { ...board, cheeseSettings: { ...board.cheeseSettings, fixed } };
}

export function removeCategory(board: Board, index: number): Board {
  if (board.categories.length <= MIN_CATEGORIES) return board;
  // Fixed cheeses in the removed column go with it; later columns shift left.
  const fixed = board.cheeseSettings.fixed
    .filter((f) => f.categoryIndex !== index)
    .map((f) => (f.categoryIndex > index ? { ...f, categoryIndex: f.categoryIndex - 1 } : f));
  return withFixed({ ...board, categories: board.categories.filter((_, i) => i !== index) }, fixed);
}

export function moveCategory(board: Board, index: number, delta: -1 | 1): Board {
  const target = index + delta;
  if (target < 0 || target >= board.categories.length) return board;
  const categories = [...board.categories];
  [categories[index], categories[target]] = [categories[target], categories[index]];
  // Fixed cheeses move with their category.
  const fixed = board.cheeseSettings.fixed.map((f) =>
    f.categoryIndex === index
      ? { ...f, categoryIndex: target }
      : f.categoryIndex === target
        ? { ...f, categoryIndex: index }
        : f,
  );
  return withFixed({ ...board, categories }, fixed);
}

/** Grows or shrinks every category to `rows` clues; new rows get default values. */
export function setRowCount(board: Board, rows: number): Board {
  const n = Math.min(MAX_ROWS, Math.max(MIN_ROWS, rows));
  return withFixed(
    {
      ...board,
      categories: board.categories.map((c) => ({
        ...c,
        clues: Array.from({ length: n }, (_, i) => c.clues[i] ?? blankClue(i)),
      })),
    },
    board.cheeseSettings.fixed.filter((f) => f.clueIndex < n),
  );
}

/** The cheese the author fixed on this tile, if any. */
export function fixedCheeseAt(board: Board, categoryIndex: number, clueIndex: number): CheeseId | null {
  return board.cheeseSettings.fixed.find((f) => f.categoryIndex === categoryIndex && f.clueIndex === clueIndex)?.cheese ?? null;
}

/**
 * Sets (or with null, clears) the fixed cheese on one tile. Making a tile a Cheese Platter
 * gives it survey answers to fill in; making it anything else removes them.
 */
export function setFixedCheese(board: Board, categoryIndex: number, clueIndex: number, cheese: CheeseId | null): Board {
  const others = board.cheeseSettings.fixed.filter((f) => !(f.categoryIndex === categoryIndex && f.clueIndex === clueIndex));
  const next = withFixed(board, cheese ? [...others, { categoryIndex, clueIndex, cheese }] : others);
  const clue = next.categories[categoryIndex]?.clues[clueIndex];
  if (!clue) return next;
  if (cheese === 'platter') {
    return clue.platterAnswers ? next : updateClue(next, categoryIndex, clueIndex, { platterAnswers: blankPlatterAnswers() });
  }
  return clue.platterAnswers ? updateClue(next, categoryIndex, clueIndex, { platterAnswers: undefined }) : next;
}

export function setRandomCheeseCount(board: Board, count: number): Board {
  const randomCount = Math.min(MAX_RANDOM_CHEESES, Math.max(0, Math.floor(count)));
  return { ...board, cheeseSettings: { ...board.cheeseSettings, randomCount } };
}

export function toggleCheeseInPool(board: Board, cheese: CheeseId, on: boolean): Board {
  const pool = board.cheeseSettings.pool.filter((c) => c !== cheese);
  return { ...board, cheeseSettings: { ...board.cheeseSettings, pool: on ? [...pool, cheese] : pool } };
}

export const PLATTER_POT_CHOICES = [1, 1.5, 2, 2.5, 3, 4, 5] as const;

export function setPlatterPotMultiplier(board: Board, multiplier: number): Board {
  if (!Number.isFinite(multiplier) || multiplier <= 0) return board;
  return { ...board, cheeseSettings: { ...board.cheeseSettings, platterPotMultiplier: multiplier } };
}

type PlatterAnswers = NonNullable<Clue['platterAnswers']>;

/** Changes one Platter tile's survey answers (does nothing on a tile without a survey). */
function withPlatterAnswers(
  board: Board,
  categoryIndex: number,
  clueIndex: number,
  change: (answers: PlatterAnswers) => PlatterAnswers,
): Board {
  const clue = board.categories[categoryIndex]?.clues[clueIndex];
  if (!clue?.platterAnswers) return board;
  const platterAnswers = change(clue.platterAnswers);
  return platterAnswers === clue.platterAnswers ? board : updateClue(board, categoryIndex, clueIndex, { platterAnswers });
}

export function updatePlatterAnswer(
  board: Board,
  categoryIndex: number,
  clueIndex: number,
  answerIndex: number,
  patch: Partial<PlatterAnswers[number]>,
): Board {
  return withPlatterAnswers(board, categoryIndex, clueIndex, (answers) =>
    answers.map((a, j) => (j === answerIndex ? { ...a, ...patch } : a)),
  );
}

export function addPlatterAnswer(board: Board, categoryIndex: number, clueIndex: number): Board {
  return withPlatterAnswers(board, categoryIndex, clueIndex, (answers) =>
    answers.length >= MAX_PLATTER_ANSWERS ? answers : [...answers, { text: '', points: 0 }],
  );
}

export function removePlatterAnswer(board: Board, categoryIndex: number, clueIndex: number, answerIndex: number): Board {
  return withPlatterAnswers(board, categoryIndex, clueIndex, (answers) =>
    answers.length <= MIN_PLATTER_ANSWERS ? answers : answers.filter((_, j) => j !== answerIndex),
  );
}

/**
 * Brings a board saved by an older version up to date. Platter surveys used to live in a
 * separate pool (`platterPrompts`) and were dealt out to Platter tiles at random; now each
 * Platter tile holds its own. Fixed Platter tiles without a survey take the pool's prompts
 * in order, and the Platter leaves the random pool.
 */
export function migrateBoard(board: Board & { platterPrompts?: PlatterPrompt[] }): Board {
  const { platterPrompts, ...rest } = board;
  let next: Board = rest;
  const pool = (platterPrompts ?? []).filter(isUsablePrompt);
  for (const f of next.cheeseSettings.fixed) {
    if (f.cheese !== 'platter') continue;
    const clue = next.categories[f.categoryIndex]?.clues[f.clueIndex];
    if (!clue || clue.platterAnswers) continue;
    const prompt = pool.shift();
    next = updateClue(
      next,
      f.categoryIndex,
      f.clueIndex,
      prompt ? { clue: prompt.prompt, answer: '', platterAnswers: prompt.answers } : { platterAnswers: blankPlatterAnswers() },
    );
  }
  if (next.cheeseSettings.pool.includes('platter')) next = toggleCheeseInPool(next, 'platter', false);
  return next;
}

/** Problems with a Platter tile's survey answers, as short phrases (empty if they're fine). Its question is checked like any other. */
export function platterPromptProblems(p: PlatterPrompt): string[] {
  const problems: string[] = [];
  const n = p.answers.length;
  if (n < MIN_PLATTER_ANSWERS || n > MAX_PLATTER_ANSWERS) {
    problems.push(`needs ${MIN_PLATTER_ANSWERS}–${MAX_PLATTER_ANSWERS} answers`);
  }
  if (p.answers.some((a) => !a.text.trim())) problems.push('an answer is empty');
  if (p.answers.some((a) => !(a.points > 0))) problems.push('an answer has no points');
  return problems;
}

export function setCategoryName(board: Board, index: number, name: string): Board {
  return {
    ...board,
    categories: board.categories.map((c, i) => (i === index ? { ...c, name } : c)),
  };
}

export function updateClue(board: Board, categoryIndex: number, clueIndex: number, patch: Partial<Clue>): Board {
  return {
    ...board,
    categories: board.categories.map((c, ci) =>
      ci === categoryIndex
        ? { ...c, clues: c.clues.map((clue, ri) => (ri === clueIndex ? { ...clue, ...patch } : clue)) }
        : c,
    ),
  };
}

/** Resets every row to the default 200, 400, 600, ... values. */
export function resetValues(board: Board): Board {
  return {
    ...board,
    categories: board.categories.map((c) => ({
      ...c,
      clues: c.clues.map((clue, i) => ({ ...clue, value: defaultValue(i) })),
    })),
  };
}

export function duplicateBoard(board: Board, id: string): Board {
  const copy = structuredClone(board);
  return { ...copy, id, title: `${board.title} (copy)`.slice(0, MAX_TITLE_LENGTH) };
}

export type BoardWarning =
  | { kind: 'emptyTitle' }
  | { kind: 'emptyCategory'; categoryIndex: number }
  | { kind: 'emptyClue'; categoryIndex: number; clueIndex: number }
  | { kind: 'emptyAnswer'; categoryIndex: number; clueIndex: number }
  | { kind: 'badValue'; categoryIndex: number; clueIndex: number }
  | { kind: 'emptyCheesePool' }
  | { kind: 'badPlatter'; categoryIndex: number; clueIndex: number };

/** True if this tile is a Cheese Platter: survey answers replace its single answer. */
export function isPlatterTile(board: Board, categoryIndex: number, clueIndex: number): boolean {
  return fixedCheeseAt(board, categoryIndex, clueIndex) === 'platter';
}

/** Problems worth flagging before play. A board with warnings can still be played. */
export function validateBoard(board: Board): BoardWarning[] {
  const warnings: BoardWarning[] = [];
  if (!board.title.trim()) warnings.push({ kind: 'emptyTitle' });
  board.categories.forEach((c, ci) => {
    if (!c.name.trim()) warnings.push({ kind: 'emptyCategory', categoryIndex: ci });
    c.clues.forEach((clue, ri) => {
      if (!clue.clue.trim() && !clue.imageUrl) warnings.push({ kind: 'emptyClue', categoryIndex: ci, clueIndex: ri });
      if (isPlatterTile(board, ci, ri)) {
        const prompt = cluePlatter(clue);
        if (!prompt || platterPromptProblems(prompt).length) warnings.push({ kind: 'badPlatter', categoryIndex: ci, clueIndex: ri });
      } else if (!clue.answer.trim()) {
        warnings.push({ kind: 'emptyAnswer', categoryIndex: ci, clueIndex: ri });
      }
      if (!Number.isFinite(clue.value) || clue.value <= 0) {
        warnings.push({ kind: 'badValue', categoryIndex: ci, clueIndex: ri });
      }
    });
  });
  const cs = board.cheeseSettings;
  if (cs.randomCount > 0 && !cs.pool.some(canBeRandom)) warnings.push({ kind: 'emptyCheesePool' });
  return warnings;
}

/** One short line per kind of problem, e.g. "4 questions are empty". */
export function summarizeWarnings(warnings: BoardWarning[]): string[] {
  const count = (kind: BoardWarning['kind']) => warnings.filter((w) => w.kind === kind).length;
  const lines: string[] = [];
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  if (count('emptyTitle')) lines.push('The board has no title');
  const cats = count('emptyCategory');
  if (cats) lines.push(`${plural(cats, 'category has', 'categories have')} no name`);
  const clues = count('emptyClue');
  if (clues) lines.push(`${plural(clues, 'question is', 'questions are')} empty`);
  const answers = count('emptyAnswer');
  if (answers) lines.push(`${plural(answers, 'answer is', 'answers are')} empty`);
  const values = count('badValue');
  if (values) lines.push(`${plural(values, 'value is', 'values are')} not a positive number`);
  if (count('emptyCheesePool')) lines.push('Random cheeses are on, but no cheeses are picked for the pool');
  const platters = count('badPlatter');
  if (platters) lines.push(`${plural(platters, 'Cheese Platter has', 'Cheese Platters have')} incomplete survey answers`);
  return lines;
}
