import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AnalysisResponse } from '../api/client';
import { blankCoil, defaultCoil } from '../domain/coil';
import { defaultUnitPrefs } from '../units/units';
import { LAST_SESSION_KEY, TAB_SESSION_KEY, readSavedSession, startAutosave } from './autosave';
import { parseSession, serializeSession } from './coilFile';
import { useEditorStore } from './store';

const analysis = {
  secondary: { resonant_frequency: 231000 },
  bundle: { geometry_fingerprint: 'fp', discretization_order: 30 },
} as unknown as AnalysisResponse;

const stored = (storage: Storage, key: string) => {
  const text = storage.getItem(key);
  return text === null ? null : parseSession(text);
};
const tab = () => stored(window.sessionStorage, TAB_SESSION_KEY);
const last = () => stored(window.localStorage, LAST_SESSION_KEY);

const sessionText = (coil = blankCoil()) =>
  serializeSession({ coil, analysis: null, stale: false, unitPrefs: defaultUnitPrefs() });

let stop: (() => void) | null = null;

beforeEach(() => {
  vi.useFakeTimers();
  window.sessionStorage.clear();
  window.localStorage.clear();
  useEditorStore.setState({
    coil: defaultCoil(),
    analysis: null,
    bundle: null,
    analyzedRevision: null,
    unitPrefs: defaultUnitPrefs(),
    revision: 0,
    past: [],
    future: [],
    selection: [],
  });
});

afterEach(() => {
  stop?.();
  stop = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const store = () => useEditorStore.getState();
const isDirty = () => store().analyzedRevision !== store().revision;

describe('restoring at startup', () => {
  it('starts from the demo coil, with nothing stored, on a first visit', () => {
    stop = startAutosave();
    expect(store().coil).toEqual(defaultCoil());
    expect(window.sessionStorage.getItem(TAB_SESSION_KEY)).toBeNull();
    expect(window.localStorage.getItem(LAST_SESSION_KEY)).toBeNull();
  });

  it("restores this tab's session after a refresh", () => {
    window.sessionStorage.setItem(TAB_SESSION_KEY, sessionText());
    stop = startAutosave();
    expect(store().coil).toEqual(blankCoil());
  });

  it('starts a new tab from the session last edited anywhere', () => {
    window.localStorage.setItem(LAST_SESSION_KEY, sessionText());
    stop = startAutosave();
    expect(store().coil).toEqual(blankCoil());
  });

  it("prefers this tab's own session over the shared one", () => {
    const mine = blankCoil();
    mine.z_max = 9;
    window.sessionStorage.setItem(TAB_SESSION_KEY, sessionText(mine));
    window.localStorage.setItem(LAST_SESSION_KEY, sessionText());
    stop = startAutosave();
    expect(store().coil.z_max).toBe(9);
  });

  it('does not make the restored session something to undo', () => {
    window.sessionStorage.setItem(TAB_SESSION_KEY, sessionText());
    stop = startAutosave();
    expect(store().past).toEqual([]);
    expect(store().future).toEqual([]);
  });

  it('restores results as up to date, or as stale, the way they were saved', () => {
    const text = (stale: boolean) =>
      serializeSession({ coil: defaultCoil(), analysis, stale, unitPrefs: defaultUnitPrefs() });

    window.sessionStorage.setItem(TAB_SESSION_KEY, text(false));
    stop = startAutosave();
    expect(store().analysis).toEqual(analysis);
    expect(store().bundle).toEqual(analysis.bundle);
    expect(isDirty()).toBe(false);
    stop();

    window.sessionStorage.setItem(TAB_SESSION_KEY, text(true));
    stop = startAutosave();
    expect(store().analysis).toEqual(analysis);
    expect(isDirty()).toBe(true);
  });

  it('restores the display units', () => {
    window.sessionStorage.setItem(
      TAB_SESSION_KEY,
      serializeSession({
        coil: defaultCoil(),
        analysis: null,
        stale: false,
        unitPrefs: { ...defaultUnitPrefs(), system: 'imperial' },
      }),
    );
    stop = startAutosave();
    expect(store().unitPrefs.system).toBe('imperial');
  });

  it("falls back to the shared session when the tab's entry is unreadable", () => {
    window.sessionStorage.setItem(TAB_SESSION_KEY, 'not a session');
    window.localStorage.setItem(LAST_SESSION_KEY, sessionText());
    stop = startAutosave();
    expect(store().coil).toEqual(blankCoil());
  });

  it('starts from the demo coil when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readSavedSession()).toBeNull();
    stop = startAutosave();
    expect(store().coil).toEqual(defaultCoil());
  });
});

describe('saving as the session changes', () => {
  it('writes both copies shortly after an edit, not on every change', () => {
    stop = startAutosave();
    store().updateSecondary({ wire_dia: 0.001 });
    store().updateSecondary({ wire_dia: 0.002 });
    expect(tab()).toBeNull();

    vi.advanceTimersByTime(1000);
    expect(tab()?.coil.secondary.wire_dia).toBe(0.002);
    expect(last()?.coil.secondary.wire_dia).toBe(0.002);
  });

  it('writes at once when the tab is hidden or left', () => {
    stop = startAutosave();
    store().updateSecondary({ wire_dia: 0.001 });
    window.dispatchEvent(new Event('pagehide'));
    expect(tab()?.coil.secondary.wire_dia).toBe(0.001);

    store().updateSecondary({ wire_dia: 0.003 });
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(tab()?.coil.secondary.wire_dia).toBe(0.003);
  });

  it('ignores changes that are not part of the session', () => {
    stop = startAutosave();
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    store().setTool('select');
    store().setSelection([{ kind: 'secondary' }]);
    vi.advanceTimersByTime(1000);
    expect(setItem).not.toHaveBeenCalled();
  });

  it('saves results, and whether they have gone stale', () => {
    stop = startAutosave();
    store().markRun(store().revision);
    store().recordAnalysis(analysis);
    vi.advanceTimersByTime(1000);
    expect(tab()?.analysis).toEqual(analysis);
    expect(tab()?.stale).toBe(false);

    store().updateSecondary({ wire_dia: 0.001 });
    vi.advanceTimersByTime(1000);
    expect(tab()?.stale).toBe(true);
  });

  it('saves a session replaced wholesale (demo, new, or an opened file)', () => {
    stop = startAutosave();
    store().loadSession({ coil: blankCoil(), analysis: null, stale: false });
    vi.advanceTimersByTime(1000);
    expect(tab()?.coil).toEqual(blankCoil());
  });

  it('saves the display units', () => {
    stop = startAutosave();
    store().setUnitSystem('imperial');
    vi.advanceTimersByTime(1000);
    expect(tab()?.unitPrefs.system).toBe('imperial');
  });

  it('drops the results, keeping the coil, when the session does not fit', () => {
    stop = startAutosave();
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if ((JSON.parse(value) as { analysis: unknown }).analysis !== null) {
        throw new DOMException('full', 'QuotaExceededError');
      }
      setItem.call(this, key, value);
    });
    store().markRun(store().revision);
    store().recordAnalysis(analysis);
    store().updateSecondary({ wire_dia: 0.001 });
    vi.advanceTimersByTime(1000);
    expect(tab()?.coil.secondary.wire_dia).toBe(0.001);
    expect(tab()?.analysis).toBeNull();
  });

  it('carries on without saving when storage is blocked', () => {
    stop = startAutosave();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    store().updateSecondary({ wire_dia: 0.001 });
    expect(() => vi.advanceTimersByTime(1000)).not.toThrow();
    expect(store().coil.secondary.wire_dia).toBe(0.001);
  });

  it('stops saving once stopped, after writing what was pending', () => {
    const stopNow = startAutosave();
    store().updateSecondary({ wire_dia: 0.001 });
    stopNow();
    expect(tab()?.coil.secondary.wire_dia).toBe(0.001);

    store().updateSecondary({ wire_dia: 0.005 });
    vi.advanceTimersByTime(1000);
    expect(tab()?.coil.secondary.wire_dia).toBe(0.001);
  });
});

describe('separate tabs', () => {
  it("a second tab starts from the first tab's edits but keeps its own afterwards", () => {
    // Tab A edits; its session becomes the shared "last" one.
    stop = startAutosave();
    store().updateSecondary({ wire_dia: 0.001 });
    vi.advanceTimersByTime(1000);
    stop();

    // Tab B: its own (empty) sessionStorage, the same localStorage.
    window.sessionStorage.clear();
    useEditorStore.setState({ coil: defaultCoil(), revision: 0, past: [] });
    stop = startAutosave();
    expect(store().coil.secondary.wire_dia).toBe(0.001);

    store().updateSecondary({ wire_dia: 0.007 });
    vi.advanceTimersByTime(1000);
    expect(tab()?.coil.secondary.wire_dia).toBe(0.007);
  });
});
