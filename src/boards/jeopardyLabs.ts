// Import from JeopardyLabs (jeopardylabs.com). Its pages can't be fetched from this app (the site
// sends no CORS headers), so the host pastes a game page's source or picks the saved page, and the
// board is read out of its markup. Like board files, this is untrusted input: only plain text and
// http(s) image links make it into the board.
//
// JeopardyLabs names things the Jeopardy! way round: the "answer" is what's shown on the board
// (our question) and the "question" is the response (our answer). Responses phrased as a
// question ("What is Paris?") are turned into plain answers ("Paris").
import type { Board, Clue } from '../game/types';
import {
  DEFAULT_CHEESE_SETTINGS,
  defaultValue,
  MAX_CATEGORIES,
  MAX_ROWS,
  MAX_TITLE_LENGTH,
  MIN_CATEGORIES,
  MIN_ROWS,
} from './boardOps';

export const JEOPARDY_LABS_ORIGIN = 'https://jeopardylabs.com';
const MAX_TEXT = 1000;

/**
 * The canonical link for a JeopardyLabs game, e.g. "jeopardylabs.com/play/weather" →
 * "https://jeopardylabs.com/play/weather", or null if it isn't a game link.
 */
export function jeopardyLabsGameUrl(input: string): string | null {
  const trimmed = input.trim();
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  if (!/^(www\.)?jeopardylabs\.com$/i.test(url.hostname)) return null;
  const match = url.pathname.match(/^\/(?:play|print)\/([^/]+)/);
  return match ? `${JEOPARDY_LABS_ORIGIN}/play/${match[1]}` : null;
}

export type JeopardyLabsResult =
  | { ok: true; board: Board; notes: string[] }
  | { ok: false; error: string };

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…',
  deg: '°', times: '×', divide: '÷', plusmn: '±', frac12: '½', frac14: '¼', frac34: '¾',
  sup2: '²', sup3: '³', middot: '·', bull: '•', copy: '©', reg: '®', trade: '™',
  cent: '¢', pound: '£', euro: '€', yen: '¥', iexcl: '¡', iquest: '¿', laquo: '«', raquo: '»',
  le: '≤', ge: '≥', ne: '≠', pi: 'π', larr: '←', rarr: '→',
};

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (whole, name: string) => {
    if (name[0] === '#') {
      const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return NAMED_ENTITIES[name.toLowerCase()] ?? whole;
  });
}

/** "What is Paris?" → "Paris". Anything not phrased that way is left as it is. */
export function plainAnswer(response: string): string {
  const m = /^(?:what|who|where|when|which)(?:'s| is| are| was| were)\s+([\s\S]+?)\s*\?*$/i.exec(response.trim());
  if (!m) return response;
  return m[1].charAt(0).toUpperCase() + m[1].slice(1);
}

/** Rich text to plain text, keeping line breaks between paragraphs. */
function htmlToText(html: string, max = MAX_TEXT): string {
  const text = decodeEntities(
    html
      .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '')
      .replace(/<br\b[^>]*>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6])\s*>/gi, '\n')
      .replace(/<[^>]*>/g, ''),
  );
  return text
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim()
    .slice(0, max);
}

/** The markup inside the <div> whose opening tag ends at `start`. */
function divInner(html: string, start: number): string {
  const tags = /<div\b|<\/div\s*>/gi;
  tags.lastIndex = start;
  let depth = 1;
  for (let m = tags.exec(html); m; m = tags.exec(html)) {
    depth += m[0][1] === '/' ? -1 : 1;
    if (depth === 0) return html.slice(start, m.index);
  }
  return html.slice(start);
}

interface DivTag {
  attrs: string;
  inner: string;
}

/** Every <div> carrying all of the given classes, in document order. */
function divsWithClass(html: string, ...classes: string[]): DivTag[] {
  const found: DivTag[] = [];
  const open = /<div\b([^>]*)>/gi;
  for (let m = open.exec(html); m; m = open.exec(html)) {
    const cls = m[1].match(/\bclass\s*=\s*"([^"]*)"/i)?.[1].split(/\s+/) ?? [];
    if (classes.every((c) => cls.includes(c))) found.push({ attrs: m[1], inner: divInner(html, open.lastIndex) });
  }
  return found;
}

function attr(attrs: string, name: string): string | undefined {
  return attrs.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, 'i'))?.[1];
}

/**
 * The first image in some markup: an absolute http(s) link, null if there's an image we can't
 * link to, or undefined if there's none. JeopardyLabs uploads are site-relative ("/ugc/…"); other
 * relative paths come from a page saved with its files ("Weather_files/…") and can't be reached.
 */
function firstImage(html: string): string | null | undefined {
  const raw = html.match(/<img\b[^>]*\bsrc\s*=\s*"([^"]+)"/i)?.[1];
  if (!raw) return undefined;
  const src = decodeEntities(raw).trim();
  if (!/^(https?:)?\/|^[a-z][a-z0-9+.-]*:/i.test(src)) return null;
  try {
    const url = new URL(src, JEOPARDY_LABS_ORIGIN);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href.slice(0, MAX_TEXT) : null;
  } catch {
    return null;
  }
}

function pageTitle(html: string): string {
  const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i)?.[1];
  const title = html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1];
  const fromTitle = title && htmlToText(title).replace(/\s*Jeopardy Template\s*$/i, '');
  return ((h1 && htmlToText(h1).replace(/\s+/g, ' ')) || fromTitle || '').slice(0, MAX_TITLE_LENGTH).trim();
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Reads a board out of a JeopardyLabs game page (its HTML source). Boards bigger than this
 * game allows are trimmed, with a note saying so. The board always gets `newId`.
 */
export function parseJeopardyLabs(html: string, newId: string): JeopardyLabsResult {
  const catCells = divsWithClass(html, 'cat-cell');
  if (catCells.length === 0) {
    return {
      ok: false,
      error:
        "This doesn't look like a JeopardyLabs game page. Paste the page's source (Ctrl+U), not the text you see on the page.",
    };
  }
  if (catCells.length < MIN_CATEGORIES) {
    return { ok: false, error: `A board needs at least ${MIN_CATEGORIES} categories (this game has ${catCells.length}).` };
  }

  // Each clue sits in a grid cell tagged with its position; row 0 is the category names.
  const cells = new Map<string, Clue>();
  let rowsInGame = 0;
  let lostImages = 0;
  for (const cell of divsWithClass(html, 'grid-cell')) {
    const row = Number(attr(cell.attrs, 'data-row'));
    const col = Number(attr(cell.attrs, 'data-col'));
    if (!Number.isInteger(row) || !Number.isInteger(col) || row < 1 || col < 0) continue;
    const front = divsWithClass(cell.inner, 'answer')[0]?.inner ?? '';
    const back = divsWithClass(cell.inner, 'question')[0]?.inner ?? '';
    const points = parseInt(htmlToText(divsWithClass(cell.inner, 'cell-inner')[0]?.inner ?? ''), 10);
    const clue: Clue = {
      value: Number.isFinite(points) && points > 0 ? points : defaultValue(row - 1),
      clue: htmlToText(front),
      answer: plainAnswer(htmlToText(back)),
    };
    const imageUrl = firstImage(front);
    if (imageUrl) clue.imageUrl = imageUrl;
    else if (imageUrl === null) lostImages++;
    cells.set(`${row - 1},${col}`, clue);
    rowsInGame = Math.max(rowsInGame, row);
  }
  if (rowsInGame < MIN_ROWS) {
    return { ok: false, error: `A board needs at least ${MIN_ROWS} questions per category (this game has ${rowsInGame}).` };
  }

  const notes: string[] = [];
  const categoryCount = Math.min(catCells.length, MAX_CATEGORIES);
  const rows = Math.min(rowsInGame, MAX_ROWS);
  if (catCells.length > MAX_CATEGORIES) {
    notes.push(`Kept the first ${MAX_CATEGORIES} of ${catCells.length} categories (the most a board can have).`);
  }
  if (rowsInGame > MAX_ROWS) notes.push(`Kept the first ${MAX_ROWS} of ${rowsInGame} rows (the most a board can have).`);

  // A missing clue takes its value from the rest of its row.
  const rowValue = (ri: number) =>
    Array.from({ length: categoryCount }, (_, ci) => cells.get(`${ri},${ci}`)).find(Boolean)?.value ?? defaultValue(ri);
  let missing = 0;
  const categories = catCells.slice(0, categoryCount).map((cat, ci) => ({
    name: htmlToText(cat.inner, 80).replace(/\s+/g, ' '),
    clues: Array.from({ length: rows }, (_, ri) => {
      const clue = cells.get(`${ri},${ci}`);
      if (clue) return clue;
      missing++;
      return { value: rowValue(ri), clue: '', answer: '' };
    }),
  }));
  if (missing) notes.push(`${plural(missing, 'question was', 'questions were')} missing and left empty.`);
  const images = categories.flatMap((c) => c.clues).filter((c) => c.imageUrl).length;
  if (images) notes.push(`${plural(images, 'question has a picture', 'questions have pictures')}, loaded from the web during play.`);
  if (lostImages) {
    notes.push(
      `${plural(lostImages, "picture couldn't", "pictures couldn't")} be imported. Paste the page's source instead, or save the page as "HTML only".`,
    );
  }

  return {
    ok: true,
    board: {
      id: newId,
      title: pageTitle(html) || 'Imported board',
      categories,
      cheeseSettings: { ...DEFAULT_CHEESE_SETTINGS },
    },
    notes,
  };
}
