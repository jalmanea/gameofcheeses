import { addPlatterAnswer, platterPromptProblems, removePlatterAnswer, updatePlatterAnswer } from '../boards/boardOps';
import { cluePlatter, MAX_PLATTER_ANSWERS, MIN_PLATTER_ANSWERS } from '../game/platter';
import type { Board } from '../game/types';

interface Props {
  board: Board;
  setBoard: (board: Board) => void;
  categoryIndex: number;
  clueIndex: number;
  /** For screen readers, e.g. "Science, row 3". */
  label: string;
}

const isEmpty = (s: string) => !s.trim();

/** A Cheese Platter tile's survey answers, edited inside its cell in place of the single answer. */
export function PlatterEditor({ board, setBoard, categoryIndex: ci, clueIndex: ri, label }: Props) {
  const prompt = cluePlatter(board.categories[ci].clues[ri]);
  if (!prompt) return null;
  const answers = prompt.answers;
  const total = answers.reduce((sum, a) => sum + (Number.isFinite(a.points) ? a.points : 0), 0);
  const problems = platterPromptProblems(prompt);
  const multiplier = board.cheeseSettings.platterPotMultiplier;

  return (
    <div className="platter-cell">
      <ol className="platter-answers">
        {answers.map((a, j) => (
          <li key={j} className="platter-answer-row">
            <input
              className={`text-input${isEmpty(a.text) ? ' input-empty' : ''}`}
              value={a.text}
              maxLength={1000}
              placeholder={`Answer ${j + 1}`}
              aria-label={`${label} survey answer ${j + 1}`}
              onChange={(e) => setBoard(updatePlatterAnswer(board, ci, ri, j, { text: e.target.value }))}
            />
            <input
              className={`text-input platter-points${a.points > 0 ? '' : ' input-empty'}`}
              type="number"
              min={1}
              max={100}
              value={a.points > 0 ? a.points : ''}
              placeholder="pts"
              aria-label={`${label} survey answer ${j + 1} popularity`}
              onChange={(e) =>
                setBoard(updatePlatterAnswer(board, ci, ri, j, { points: Math.max(0, Math.round(Number(e.target.value) || 0)) }))
              }
            />
            <button
              className="btn btn-small btn-ghost"
              disabled={answers.length <= MIN_PLATTER_ANSWERS}
              onClick={() => setBoard(removePlatterAnswer(board, ci, ri, j))}
              aria-label={`Remove survey answer ${j + 1}`}
            >
              ✕
            </button>
          </li>
        ))}
      </ol>
      <div className="row row-tight">
        <button className="btn btn-small" disabled={answers.length >= MAX_PLATTER_ANSWERS} onClick={() => setBoard(addPlatterAnswer(board, ci, ri))}>
          + Answer
        </button>
        <span className="hint" title={`An answer pays its share of the pot: popularity ÷ 100 × ${multiplier} × the tile value`}>
          Total {total}
        </span>
      </div>
      {problems.length > 0 && <span className="warn">⚠ {problems.join(', ')}</span>}
    </div>
  );
}
