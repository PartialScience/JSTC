/**
 * Keeping the session across a refresh.
 *
 * The session is saved in two places, in the same envelope as a `.jstc` file
 * (so it is read back by the same lenient, migrating loader):
 *
 *  - sessionStorage holds THIS TAB's session. It survives a refresh and is
 *    private to the tab, so two tabs never overwrite each other; duplicating
 *    a tab copies the session at that moment and the two then diverge.
 *  - localStorage holds the session most recently edited in ANY tab. A new
 *    tab, or a later visit, starts from it.
 *
 * Tabs do not sync live: a coil never changes under the user because another
 * tab was edited. Undo history, the selection and other view state are not
 * kept. A browser that blocks storage simply starts from the demo coil.
 */
import { parseSession, serializeSession, type LoadedSession } from './coilFile';
import { useEditorStore, type EditorState } from './store';

export const TAB_SESSION_KEY = 'jstc.session.tab';
export const LAST_SESSION_KEY = 'jstc.session.last';

/** Quiet time after an edit before the session is written, so a drag is one
 *  write, not hundreds. */
const SAVE_DELAY_MS = 400;

type SessionSlice = Pick<
  EditorState,
  'coil' | 'analysis' | 'unitPrefs' | 'revision' | 'analyzedRevision'
>;

/** The parts of the store a saved session is made from. */
const sliceOf = (s: EditorState): SessionSlice => ({
  coil: s.coil,
  analysis: s.analysis,
  unitPrefs: s.unitPrefs,
  revision: s.revision,
  analyzedRevision: s.analyzedRevision,
});

const sameSlice = (a: SessionSlice, b: SessionSlice) =>
  a.coil === b.coil &&
  a.analysis === b.analysis &&
  a.unitPrefs === b.unitPrefs &&
  // Only whether the results are stale matters, not the counters themselves.
  (a.revision === a.analyzedRevision) === (b.revision === b.analyzedRevision);

function serialize(slice: SessionSlice, withResults: boolean): string {
  return serializeSession({
    coil: slice.coil,
    analysis: withResults ? slice.analysis : null,
    stale: slice.analyzedRevision !== slice.revision,
    unitPrefs: slice.unitPrefs,
  });
}

/** Write to one storage area, dropping the computed results if the session
 *  does not fit with them. Storage that is blocked or full is not an error:
 *  the session is just not remembered there. */
function write(storage: Storage, key: string, slice: SessionSlice): void {
  for (const withResults of [true, false]) {
    try {
      storage.setItem(key, serialize(slice, withResults));
      return;
    } catch {
      // Over quota (try again without results) or storage is unavailable.
    }
  }
}

function saveSession(slice: SessionSlice): void {
  try {
    write(window.sessionStorage, TAB_SESSION_KEY, slice);
    write(window.localStorage, LAST_SESSION_KEY, slice);
  } catch {
    // Reaching for storage itself can throw when it is disabled.
  }
}

function read(storage: Storage, key: string): LoadedSession | null {
  try {
    const text = storage.getItem(key);
    return text === null ? null : parseSession(text);
  } catch {
    // Blocked storage, or an entry that is no longer readable.
    return null;
  }
}

/** The session to start from: this tab's own, else the last one edited
 *  anywhere, else none. */
export function readSavedSession(): LoadedSession | null {
  try {
    return (
      read(window.sessionStorage, TAB_SESSION_KEY) ?? read(window.localStorage, LAST_SESSION_KEY)
    );
  } catch {
    return null;
  }
}

/**
 * Restore the saved session into the store, then keep saving it as it
 * changes. Called once at startup, before the app renders. Returns a
 * function that stops the saving.
 */
export function startAutosave(): () => void {
  const saved = readSavedSession();
  if (saved) {
    useEditorStore.getState().loadSession(saved);
    // The restored session is where this visit begins, not an edit to undo.
    useEditorStore.setState({ past: [], future: [] });
  }

  let savedSlice = sliceOf(useEditorStore.getState());
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    const slice = sliceOf(useEditorStore.getState());
    if (sameSlice(slice, savedSlice)) return;
    savedSlice = slice;
    saveSession(slice);
  };

  const unsubscribe = useEditorStore.subscribe((state) => {
    if (sameSlice(sliceOf(state), savedSlice)) return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(flush, SAVE_DELAY_MS);
  });

  // A tab can be closed or discarded inside the quiet time; write at once
  // whenever it is hidden or left.
  const onHidden = () => {
    if (document.visibilityState === 'hidden') flush();
  };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', onHidden);

  return () => {
    flush();
    unsubscribe();
    window.removeEventListener('pagehide', flush);
    document.removeEventListener('visibilitychange', onHidden);
  };
}
