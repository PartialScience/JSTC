/**
 * The top bar: whole-session actions that sit above the editor. Load the demo
 * coil or a blank one, or open/save a coil file in any of the formats in
 * `files/registry.ts`.
 *
 * The bar knows the open and save FLOWS, not the formats. Opening reads the
 * chosen file through its format, which either yields a session or asks to
 * show a review first. Saving writes the session through the format and, if
 * the format had to leave something out, confirms that with the user before
 * any file is written. Where the file goes is the browser's business (see
 * `files/fileAccess.ts`).
 *
 * All loads go through the store's `loadSession`, so each is a single undo
 * step and sets the stale/up-to-date state correctly.
 */
import { useState, type ReactNode } from 'react';

import { blankCoil, defaultCoil } from '../domain/coil';
import { CoilFormatError, type CoilFormat, type CoilSession } from '../files/coilFormat';
import { forgetFileName, openCoilFile, rememberFileName, saveCoilFile } from '../files/fileAccess';
import { COIL_FORMATS } from '../files/registry';
import { useEditorStore } from '../state/store';
import { MenuButton } from './MenuButton';
import { SaveLossDialog } from './SaveLossDialog';

type Notice = { kind: 'error' | 'info'; text: string } | null;

/** A save waiting on the user's confirmation of what it leaves out. */
interface PendingSave {
  format: CoilFormat;
  text: string;
  losses: string[];
}

const errorDetail = (err: unknown) => (err instanceof Error ? ` ${err.message}` : '');

/** `dirty` (results stale vs. the coil) is derived by the analysis hook, so
 *  it is passed in — it becomes the saved session's `stale` flag. */
export function TopBar({ dirty }: { dirty: boolean }) {
  const loadSession = useEditorStore((s) => s.loadSession);
  const [notice, setNotice] = useState<Notice>(null);
  const [review, setReview] = useState<ReactNode>(null);
  const [pendingSave, setPendingSave] = useState<PendingSave | null>(null);

  const loadFresh = (coil: CoilSession['coil']) => {
    loadSession({ coil, analysis: null, stale: false });
    forgetFileName();
    setNotice(null);
  };

  const open = async (format: CoilFormat) => {
    let file;
    try {
      file = await openCoilFile(format);
    } catch (err) {
      setNotice({ kind: 'error', text: `Could not open the file.${errorDetail(err)}` });
      return;
    }
    if (!file) return;

    /** Load a session read from the file; the coil takes the file's name. */
    const load = (session: CoilSession, notices: string[]) => {
      loadSession(session);
      rememberFileName(file.name);
      setReview(null);
      setNotice(notices.length > 0 ? { kind: 'info', text: notices.join(' ') } : null);
    };

    try {
      const result = format.read(file.text);
      if (result.status === 'ready') {
        load(result.session, result.notices);
      } else {
        setReview(
          result.render({
            fileName: file.name,
            onAccept: (session) => load(session, []),
            onCancel: () => setReview(null),
          }),
        );
      }
    } catch (err) {
      // A file of another format was picked: say which action opens it.
      const other = COIL_FORMATS.find((f) => f !== format && f.recognizes(file.text));
      const text = other
        ? `This is a ${other.name} file. To open it, use ${other.openLabel}.`
        : err instanceof CoilFormatError
          ? err.message
          : `Could not open "${file.name}".`;
      setNotice({ kind: 'error', text });
    }
  };

  const writeFile = async (format: CoilFormat, text: string, exact: boolean) => {
    try {
      const name = await saveCoilFile(format, text);
      if (name === null) return;
      // Only a format that can lose information needs to say it did not.
      setNotice(
        format.lossy && exact
          ? { kind: 'info', text: `Saved "${name}" with nothing left out.` }
          : null,
      );
    } catch (err) {
      setNotice({ kind: 'error', text: `Could not save the file.${errorDetail(err)}` });
    }
  };

  const save = (format: CoilFormat) => {
    const { coil, analysis, unitPrefs } = useEditorStore.getState();
    const { text, losses } = format.write({ coil, analysis, stale: dirty, unitPrefs });
    if (losses.length > 0) setPendingSave({ format, text, losses });
    else void writeFile(format, text, true);
  };

  const confirmPendingSave = () => {
    if (pendingSave) void writeFile(pendingSave.format, pendingSave.text, false);
    setPendingSave(null);
  };

  return (
    <div className="topbar" data-testid="topbar">
      <div className="topbar-brand">
        <span className="topbar-brand-mark" aria-hidden="true" />
        JSTC
      </div>
      <div className="topbar-group">
        <button
          type="button"
          className="topbar-btn"
          data-testid="topbar-demo"
          onClick={() => loadFresh(defaultCoil())}
        >
          Demo coil
        </button>
        <button
          type="button"
          className="topbar-btn"
          data-testid="topbar-new"
          onClick={() => loadFresh(blankCoil())}
        >
          New coil
        </button>
        <MenuButton
          label="Open"
          className="topbar-btn"
          testId="topbar-open"
          actions={COIL_FORMATS.map((format) => ({
            id: format.id,
            label: format.openLabel,
            onSelect: () => void open(format),
          }))}
        />
        <MenuButton
          label="Save"
          className="topbar-btn"
          testId="topbar-save"
          actions={COIL_FORMATS.map((format) => ({
            id: format.id,
            label: format.saveLabel,
            onSelect: () => save(format),
          }))}
        />
      </div>

      <a
        className="topbar-github"
        href="https://github.com/PartialScience/JSTC"
        target="_blank"
        rel="noreferrer noopener"
        data-testid="topbar-github"
        aria-label="View source on GitHub"
        title="View source on GitHub"
      >
        {/* Official GitHub mark; inherits color via currentColor. */}
        <svg viewBox="0 0 16 16" width="18" height="18" fill="currentColor" aria-hidden="true">
          <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
        </svg>
      </a>

      {notice && (
        <div
          className={notice.kind === 'error' ? 'topbar-notice error' : 'topbar-notice'}
          data-testid="topbar-notice"
          role={notice.kind === 'error' ? 'alert' : 'status'}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            className="topbar-notice-dismiss"
            aria-label="Dismiss"
            onClick={() => setNotice(null)}
          >
            ✕
          </button>
        </div>
      )}

      {review}
      {pendingSave && (
        <SaveLossDialog
          formatName={pendingSave.format.name}
          losses={pendingSave.losses}
          onCancel={() => setPendingSave(null)}
          onConfirm={confirmPendingSave}
        />
      )}
    </div>
  );
}
