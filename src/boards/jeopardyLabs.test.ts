import { describe, expect, it } from 'vitest';
import { jeopardyLabsGameUrl, parseJeopardyLabs, plainAnswer } from './jeopardyLabs';
import { validateBoard } from './boardOps';

interface FakeCell {
  points?: number;
  front: string;
  back: string;
}

/** A page shaped like a JeopardyLabs game: a category row, then one grid row per value. */
function fakePage(title: string, categories: string[], cells: FakeCell[][]): string {
  const catRow = categories
    .map(
      (name, col) => `
        <div class="grid-cell " data-row="0" data-col="${col}">
          <div class="cell"><div class="cell-inner cat-cell" role="columnheader">${name}</div></div>
        </div>`,
    )
    .join('');
  const rows = cells
    .map(
      (row, r) => `
      <div class="grid-row grid-row-questions" role="row">
        ${row
          .map(
            (cell, col) => `
          <div class="
              cell-group
              grid-cell
          " role="cell" id="cell-${r}${col}" tabindex="0"
          data-row="${r + 1}" data-col="${col}">
            <div class="cell points">
              <div class="cell-inner" data-category="x">${cell.points ?? (r + 1) * 100}</div>
              <div class="front answer" tabindex="0">${cell.front}</div>
              <div class="back question" tabindex="0">${cell.back}</div>
            </div>
          </div>`,
          )
          .join('')}
      </div>`,
    )
    .join('');
  return `<!doctype html><html><head><title>${title} Jeopardy Template</title>
    <script>var s = document.querySelectorAll(".grid-row-cats .cat-cell");</script></head>
    <body><div class="grid grid-play"><div class="grid-row grid-row-cats">${catRow}</div>${rows}</div>
    <div id="options"><div class="modal"><h1>${title}</h1></div></div></body></html>`;
}

const grid = (cols: number, rows: number, make = (r: number, c: number): FakeCell => ({ front: `Clue ${r}-${c}`, back: `Answer ${r}-${c}` })) =>
  Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => make(r, c)));

describe('JeopardyLabs links', () => {
  it('accepts game links with or without the scheme', () => {
    expect(jeopardyLabsGameUrl('https://jeopardylabs.com/play/weather')).toBe('https://jeopardylabs.com/play/weather');
    expect(jeopardyLabsGameUrl('  jeopardylabs.com/play/weather?x=1 ')).toBe('https://jeopardylabs.com/play/weather');
    expect(jeopardyLabsGameUrl('http://www.jeopardylabs.com/print/weather')).toBe('https://jeopardylabs.com/play/weather');
  });

  it('rejects other sites and pages', () => {
    expect(jeopardyLabsGameUrl('https://jeopardylabs.com/browse/')).toBeNull();
    expect(jeopardyLabsGameUrl('https://evil.example/play/weather')).toBeNull();
    expect(jeopardyLabsGameUrl('https://jeopardylabs.com.evil.example/play/weather')).toBeNull();
    expect(jeopardyLabsGameUrl('not a link')).toBeNull();
  });
});

describe('JeopardyLabs answers', () => {
  it('turns responses phrased as questions into plain answers', () => {
    expect(plainAnswer('What is Paris?')).toBe('Paris');
    expect(plainAnswer('who is george washington')).toBe('George washington');
    expect(plainAnswer("What's the Black Sea?")).toBe('The Black Sea');
    expect(plainAnswer('What are mitochondria??')).toBe('Mitochondria');
    expect(plainAnswer('Paris')).toBe('Paris');
    expect(plainAnswer('Whatever')).toBe('Whatever');
  });
});

describe('JeopardyLabs import', () => {
  it('reads the title, categories, values, clues and answers', () => {
    const page = fakePage('Weather', ['Water Cycle', 'Clouds', 'Weather <br>Vocabulary'], grid(3, 3));
    const r = parseJeopardyLabs(page, 'new-id');
    if (!r.ok) throw new Error(r.error);
    expect(r.board.id).toBe('new-id');
    expect(r.board.title).toBe('Weather');
    expect(r.board.categories.map((c) => c.name)).toEqual(['Water Cycle', 'Clouds', 'Weather Vocabulary']);
    expect(r.board.categories[1].clues[2]).toEqual({ value: 300, clue: 'Clue 2-1', answer: 'Answer 2-1' });
    expect(validateBoard(r.board)).toEqual([]);
    expect(r.notes).toEqual([]);
  });

  it('turns rich text into plain text and keeps picture links', () => {
    const page = fakePage(
      'Flags',
      ['A &amp; B', 'C', 'D'],
      grid(3, 3, (r, c) =>
        r === 0 && c === 0
          ? {
              points: 250,
              front:
                '<p><img src="/ugc/2021-05-06%2Fjapan.gif" style="width: 294px"></p><p>A. Korea &nbsp; &nbsp;B. Japan</p><p>It&rsquo;s &#8220;red&#x201D;</p>',
              back: '<p>Japan</p><script>alert(1)</script>',
            }
          : { front: 'x', back: 'y' },
      ),
    );
    const r = parseJeopardyLabs(page, 'id');
    if (!r.ok) throw new Error(r.error);
    expect(r.board.categories[0].name).toBe('A & B');
    expect(r.board.categories[0].clues[0]).toEqual({
      value: 250,
      clue: 'A. Korea B. Japan\nIt’s “red”',
      answer: 'Japan',
      imageUrl: 'https://jeopardylabs.com/ugc/2021-05-06%2Fjapan.gif',
    });
    expect(r.notes).toEqual(['1 question has a picture, loaded from the web during play.']);
  });

  it('drops pictures that are not web links, and says so', () => {
    const fronts = ['<img src="javascript:alert(1)">Hi', '<img src="Weather_files/flag.gif">Hi', '<img src="https://example.com/a.png">Hi'];
    const page = fakePage('T', ['A', 'B', 'C'], grid(3, 3, (r, c) => ({ front: r === 0 ? fronts[c] : 'Hi', back: 'a' })));
    const r = parseJeopardyLabs(page, 'id');
    if (!r.ok) throw new Error(r.error);
    expect(r.board.categories[0].clues[0]).toEqual({ value: 100, clue: 'Hi', answer: 'a' });
    expect(r.board.categories[1].clues[0].imageUrl).toBeUndefined();
    expect(r.board.categories[2].clues[0].imageUrl).toBe('https://example.com/a.png');
    expect(r.notes[1]).toMatch(/^2 pictures couldn't be imported/);
  });

  it('trims games bigger than a board allows', () => {
    const r = parseJeopardyLabs(fakePage('Big', 'ABCDEFGHIJ'.split(''), grid(10, 7)), 'id');
    if (!r.ok) throw new Error(r.error);
    expect(r.board.categories).toHaveLength(8);
    expect(r.board.categories[0].clues).toHaveLength(6);
    expect(r.notes).toEqual([
      'Kept the first 8 of 10 categories (the most a board can have).',
      'Kept the first 6 of 7 rows (the most a board can have).',
    ]);
  });

  it('fills in missing cells', () => {
    const cells = grid(3, 3, (r, c) => ({ points: (r + 1) * 10, front: `Clue ${r}-${c}`, back: 'a' }));
    cells[2].pop();
    const r = parseJeopardyLabs(fakePage('Gaps', ['A', 'B', 'C'], cells), 'id');
    if (!r.ok) throw new Error(r.error);
    expect(r.board.categories[2].clues[2]).toEqual({ value: 30, clue: '', answer: '' });
    expect(r.notes).toEqual(['1 question was missing and left empty.']);
  });

  it('explains what went wrong with pages it cannot use', () => {
    const notAGame = parseJeopardyLabs('Water Cycle Clouds 100 200 300', 'id');
    expect(notAGame.ok).toBe(false);
    if (!notAGame.ok) expect(notAGame.error).toMatch(/page's source/);
    const tooSmall = parseJeopardyLabs(fakePage('Small', ['A', 'B'], grid(2, 3)), 'id');
    expect(tooSmall).toEqual({ ok: false, error: 'A board needs at least 3 categories (this game has 2).' });
    const tooShort = parseJeopardyLabs(fakePage('Short', ['A', 'B', 'C'], grid(3, 2)), 'id');
    expect(tooShort).toEqual({ ok: false, error: 'A board needs at least 3 questions per category (this game has 2).' });
  });
});
