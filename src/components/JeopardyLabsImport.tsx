import { useRef, useState, type ChangeEvent } from 'react';
import { jeopardyLabsGameUrl, type JeopardyLabsResult } from '../boards/jeopardyLabs';

interface Props {
  /** Reads the page and adds the board to the library. */
  onImport: (html: string) => JeopardyLabsResult;
  /** Called with a summary once a board has been added. */
  onDone: (message: string) => void;
  onCancel: () => void;
}

const MAX_PAGE_SIZE = 5_000_000;

/**
 * Imports a JeopardyLabs game. The site can't be fetched from here, so the host opens the game,
 * copies its page source and pastes it in (or picks the saved page).
 */
export function JeopardyLabsImport({ onImport, onDone, onCancel }: Props) {
  const [link, setLink] = useState('');
  const [source, setSource] = useState('');
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const gameUrl = jeopardyLabsGameUrl(link);
  const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);
  const viewSource = isMac ? '⌥⌘U' : 'Ctrl+U';
  const selectAll = isMac ? '⌘A, ⌘C' : 'Ctrl+A, Ctrl+C';

  const run = (html: string) => {
    const result = onImport(html);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onDone([`Imported “${result.board.title}” from JeopardyLabs.`, ...result.notes].join(' '));
  };

  const pasteSource = (value: string) => {
    setError(null);
    // A link pasted here by mistake belongs in the link box.
    if (value.length < 300 && jeopardyLabsGameUrl(value)) {
      setLink(value.trim());
      setSource('');
      return;
    }
    setSource(value);
  };

  const pickFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_PAGE_SIZE) {
      setError(`${file.name} is too large to be a JeopardyLabs page.`);
      return;
    }
    run(await file.text());
  };

  return (
    <div className="jl-import">
      <h3>Import from JeopardyLabs</h3>
      <ol className="jl-steps">
        <li>
          <label>
            Paste the game's link:
            <input
              className="text-input jl-link"
              type="url"
              value={link}
              placeholder="https://jeopardylabs.com/play/…"
              autoFocus
              onChange={(e) => {
                setLink(e.target.value);
                setError(null);
              }}
            />
          </label>
          {link.trim() && !gameUrl && <span className="warn"> That isn't a JeopardyLabs game link (jeopardylabs.com/play/…).</span>}
        </li>
        <li>
          {gameUrl ? (
            <a href={gameUrl} target="_blank" rel="noopener noreferrer">
              Open the game ↗
            </a>
          ) : (
            'Open the game'
          )}
          , press <kbd>{viewSource}</kbd> to view its page source, then <kbd>{selectAll}</kbd> to copy all of it.
        </li>
        <li>
          Paste it here:
          <textarea
            className="text-input jl-source"
            rows={4}
            value={source}
            placeholder="<!DOCTYPE html>…"
            aria-label="JeopardyLabs page source"
            spellCheck={false}
            onChange={(e) => pasteSource(e.target.value)}
          />
          <span className="hint">
            Or save the page (<kbd>{isMac ? '⌘S' : 'Ctrl+S'}</kbd>) and{' '}
            <button type="button" className="btn-link" onClick={() => fileInput.current?.click()}>
              choose the saved file
            </button>
            .
          </span>
          <input ref={fileInput} type="file" accept=".html,.htm,text/html" hidden onChange={pickFile} />
        </li>
      </ol>

      {error && <p className="error">{error}</p>}

      <div className="row">
        <button className="btn btn-primary" disabled={!source.trim()} onClick={() => run(source)}>
          Import board
        </button>
        <button className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
