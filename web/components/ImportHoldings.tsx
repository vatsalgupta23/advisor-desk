'use client';

import { unstable_rethrow } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { previewImport, runImport } from '@/app/actions';
import { useToast } from '@/components/toast/ToastProvider';
import { count } from '@/lib/format';
import { formatCost, formatShares, importBlocker, readCsvFile, summaryLine, type ImportPreviewData } from '@/lib/import-file';

const GENERIC_ERROR = 'Something went wrong. Please try again.';
const EXAMPLE = 'ticker,shares,cost_per_share\nVTI,100,250.00\nBRK.B,20,410.50';

interface Loaded {
  text: string;
  preview: ImportPreviewData;
}

/**
 * Import holdings from a CSV file. The browser reads the file and hands the text to a Server Action
 * for a preview; the same text goes to the import action, and the server checks it again.
 */
export function ImportHoldings({ clientId, headingId }: { clientId: string; headingId: string }) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const [fileName, setFileName] = useState<string | null>(null);
  const latest = useRef(0);
  const errorBox = useRef<HTMLParagraphElement>(null);
  const [errorFocus, setErrorFocus] = useState(0);
  const summary = useRef<HTMLParagraphElement>(null);

  // After a preview arrives, move focus to the summary so it is read out and the table follows it.
  useEffect(() => {
    if (loaded) summary.current?.focus();
  }, [loaded]);

  // After a failed preview, keyboard focus goes to the message instead of being lost.
  useEffect(() => {
    if (errorFocus > 0) errorBox.current?.focus();
  }, [errorFocus]);

  const fail = (message: string) => {
    setError(message);
    setErrorFocus((n) => n + 1);
  };

  const reset = () => {
    latest.current += 1; // anything still in flight is ignored
    setFileName(null);
    setLoaded(null);
    setError(null);
    setInputKey((k) => k + 1); // a new file input, so the old file name disappears
  };

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const mine = ++latest.current; // only the latest pick may update the screen
    setLoaded(null); // a different file never shows the old preview
    setError(null);
    setFileName(file ? file.name : null);
    const input = e.target;
    if (!file) return;
    const read = await readCsvFile(file);
    // Clear the input so choosing the same path again (after editing the file) fires a new change event.
    input.value = '';
    if (mine !== latest.current) return;
    if (!read.ok) {
      fail(read.error);
      return;
    }
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof previewImport>>;
      try {
        result = await previewImport(clientId, read.text);
      } catch (err) {
        unstable_rethrow(err);
        result = { ok: false, error: GENERIC_ERROR };
      }
      if (mine !== latest.current) return;
      if (!result.ok) {
        fail(result.error);
        return;
      }
      setLoaded({ text: read.text, preview: result.preview });
    });
  }

  function runImportNow() {
    if (!loaded) return;
    const { text } = loaded;
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof runImport>>;
      try {
        result = await runImport(clientId, text);
      } catch (err) {
        unstable_rethrow(err);
        result = { ok: false, error: GENERIC_ERROR };
      }
      if (!result.ok) {
        if (result.uncertain) setLoaded(null); // do not offer a second click that could double the shares
        fail(result.error);
        toast.show({ kind: 'error', message: result.error });
        return;
      }
      toast.show({
        kind: 'success',
        message: `Imported ${count(result.imported)} ${result.imported === 1 ? 'holding' : 'holdings'}.`,
      });
      reset();
      document.getElementById(headingId)?.focus();
    });
  }

  const preview = loaded?.preview ?? null;
  const blocker = preview ? importBlocker(preview) : null;
  const blockerId = 'import-blocker';

  return (
    <details className="disclosure import-holdings">
      <summary>Import from a CSV file</summary>
      <div className="import-body">
        <p className="muted">
          Choose a CSV file with a header row (row 1) and one holding per row, starting at row 2. Columns can be in any order, and the header can be
          upper or lower case.
        </p>
        <ul className="import-format">
          <li>
            <code>ticker</code>: 1 to 10 letters, such as VTI or BRK.B
          </li>
          <li>
            <code>shares</code>: a number above 0
          </li>
          <li>
            <code>cost_per_share</code>: the price paid per share, above 0. <code>cost basis per share</code> and{' '}
            <code>costbasispershare</code> also work.
          </li>
        </ul>
        <p className="import-example-label" id="import-example-label">
          Example file
        </p>
        <pre className="import-example" aria-labelledby="import-example-label">
          {EXAMPLE}
        </pre>

        <div className="import-file">
          <label>
            CSV file (up to 100 KB, 500 rows)
            <input
              key={inputKey}
              type="file"
              accept=".csv,text/csv"
              onChange={onFile}
              disabled={pending}
              aria-describedby={error ? 'import-error' : undefined}
            />
          </label>
          {fileName && <span className="muted">Selected file: {fileName}</span>}
          {pending && !loaded && <span className="muted">Checking the file…</span>}
        </div>

        <p id="import-error" ref={errorBox} tabIndex={-1} className="form-note" role="status">
          {error && <span className="form-error">{error}</span>}
        </p>

        {preview && (
          <div className="import-preview">
            <p ref={summary} tabIndex={-1} className={`import-summary ${preview.fileError || preview.errorCount > 0 ? 'neg' : ''}`}>
              {summaryLine(preview)}
            </p>

            {!preview.fileError && preview.rows.length > 0 && (
              <div className="table-wrap">
                <table>
                  <caption className="visually-hidden">Rows found in the file</caption>
                  <thead>
                    <tr>
                      <th scope="col" className="num">Row</th>
                      <th scope="col">Ticker</th>
                      <th scope="col" className="num">Shares</th>
                      <th scope="col" className="num">Cost per share</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((r) => (
                      <tr key={r.line}>
                        <td className="num">{r.line}</td>
                        <td>{r.ticker || '—'}</td>
                        <td className="num">{r.shares === null ? '—' : formatShares(r.shares)}</td>
                        <td className="num">{r.costBasisPerShare === null ? '—' : formatCost(r.costBasisPerShare)}</td>
                        <td>
                          {r.error ? (
                            <span className="neg import-problem">Problem: {r.error}</span>
                          ) : (
                            (r.note ?? 'Ready')
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <p className="form-note">Tickers the client already holds are added to that holding at an average cost.</p>

            <div className="import-actions">
              <button
                type="button"
                className="button"
                onClick={runImportNow}
                disabled={blocker !== null || pending}
                aria-disabled={blocker !== null || pending}
                aria-describedby={blocker ? blockerId : undefined}
              >
                {pending ? 'Importing…' : `Import ${count(preview.validCount)} ${preview.validCount === 1 ? 'holding' : 'holdings'}`}
              </button>
              <button type="button" className="button button-secondary" onClick={reset} disabled={pending}>
                Clear
              </button>
            </div>
            {blocker && (
              <p id={blockerId} className="form-note">
                {blocker}
              </p>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
