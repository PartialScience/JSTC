import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fileOpen, fileSave } from 'browser-fs-access';

import {
  forgetFile,
  openCoilFile,
  rememberFile,
  saveCoilFile,
  suggestedFileName,
} from './fileAccess';
import { COIL_FORMATS } from './registry';

vi.mock('browser-fs-access', () => ({ fileOpen: vi.fn(), fileSave: vi.fn() }));

const jstc = COIL_FORMATS.find((f) => f.id === 'jstc')!;
const javaTc = COIL_FORMATS.find((f) => f.id === 'javatc')!;

type Handle = Parameters<typeof rememberFile>[1];
const handleNamed = (name: string) => ({ kind: 'file', name }) as unknown as NonNullable<Handle>;
const cancelled = () => new DOMException('The user aborted a request.', 'AbortError');

/** The single options object the library was last called with. */
const lastOptions = (fn: typeof fileOpen | typeof fileSave, index: number) => {
  const calls = vi.mocked(fn).mock.calls as unknown[][];
  const call = calls[calls.length - 1]!;
  return call[index] as Record<string, unknown>;
};

beforeEach(() => {
  window.sessionStorage.clear();
  forgetFile();
});
afterEach(() => vi.resetAllMocks());

describe('the suggested file name', () => {
  it('is "coil" until a file has been opened or saved', () => {
    expect(suggestedFileName(jstc)).toBe('coil.jstc');
    expect(suggestedFileName(javaTc)).toBe('coil.txt');
  });

  it("follows the current file, swapping in the format's extension", () => {
    rememberFile('Hydron 160mm DRSSTC.jstc', null);
    expect(suggestedFileName(jstc)).toBe('Hydron 160mm DRSSTC.jstc');
    expect(suggestedFileName(javaTc)).toBe('Hydron 160mm DRSSTC.txt');
  });

  it('keeps a name that has no extension, or dots of its own', () => {
    rememberFile('SavedCoil', null);
    expect(suggestedFileName(jstc)).toBe('SavedCoil.jstc');
    rememberFile('coil v1.2.jstc', null);
    expect(suggestedFileName(jstc)).toBe('coil v1.2.jstc');
  });

  it('returns to "coil" once the file is forgotten', () => {
    rememberFile('mine.jstc', null);
    forgetFile();
    expect(suggestedFileName(jstc)).toBe('coil.jstc');
  });

  it('survives a refresh, which keeps sessionStorage but not module state', async () => {
    rememberFile('mine.jstc', handleNamed('mine.jstc'));
    vi.resetModules();
    const reloaded = await import('./fileAccess');
    expect(reloaded.suggestedFileName(jstc)).toBe('mine.jstc');
  });

  it('is still usable when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => rememberFile('mine.jstc', null)).not.toThrow();
    expect(suggestedFileName(jstc)).toBe('mine.jstc');
    vi.restoreAllMocks();
  });
});

describe('openCoilFile', () => {
  it("returns the picked file's name, text and handle", async () => {
    const handle = handleNamed('a.jstc');
    const file = Object.assign(new File(['{"x":1}'], 'a.jstc'), { handle });
    vi.mocked(fileOpen).mockResolvedValue(file);
    expect(await openCoilFile(jstc)).toEqual({ name: 'a.jstc', text: '{"x":1}', handle });
    expect(lastOptions(fileOpen, 0)).toMatchObject({
      description: 'JSTC coil',
      mimeTypes: ['application/json'],
      extensions: ['.jstc', '.json'],
      id: 'jstc-jstc',
    });
  });

  it('reports no handle for a file from an ordinary file chooser', async () => {
    vi.mocked(fileOpen).mockResolvedValue(new File(['units=0'], 'SavedCoil'));
    expect(await openCoilFile(javaTc)).toEqual({
      name: 'SavedCoil',
      text: 'units=0',
      handle: null,
    });
  });

  it("opens the dialog on the current file's folder", async () => {
    const handle = handleNamed('a.jstc');
    rememberFile('a.jstc', handle);
    vi.mocked(fileOpen).mockResolvedValue(new File([''], 'b.jstc'));
    await openCoilFile(jstc);
    expect(lastOptions(fileOpen, 0).startIn).toBe(handle);
  });

  it('resolves to null when the user cancels', async () => {
    vi.mocked(fileOpen).mockRejectedValue(cancelled());
    expect(await openCoilFile(jstc)).toBeNull();
  });

  it('passes any other failure on', async () => {
    vi.mocked(fileOpen).mockRejectedValue(new Error('Permission denied.'));
    await expect(openCoilFile(jstc)).rejects.toThrow('Permission denied.');
  });
});

describe('saveCoilFile', () => {
  it('offers the suggested name and makes the chosen file the current one', async () => {
    const chosen = handleNamed('renamed by user.jstc');
    vi.mocked(fileSave).mockResolvedValue(chosen);
    expect(await saveCoilFile(jstc, '{"a":1}')).toBe('renamed by user.jstc');

    const [blob] = vi.mocked(fileSave).mock.calls[0]!;
    expect(await (blob as Blob).text()).toBe('{"a":1}');
    expect((blob as Blob).type).toBe('application/json');
    expect(lastOptions(fileSave, 1)).toMatchObject({
      fileName: 'coil.jstc',
      extensions: ['.jstc'],
      description: 'JSTC coil',
    });

    // The next save is offered as that file, in its folder.
    await saveCoilFile(jstc, '{"a":2}');
    expect(lastOptions(fileSave, 1)).toMatchObject({
      fileName: 'renamed by user.jstc',
      startIn: chosen,
    });
  });

  it('always asks: it never hands the library a file to overwrite silently', async () => {
    rememberFile('a.jstc', handleNamed('a.jstc'));
    vi.mocked(fileSave).mockResolvedValue(handleNamed('a.jstc'));
    await saveCoilFile(jstc, '{}');
    expect(vi.mocked(fileSave).mock.calls[0]![2]).toBeUndefined();
  });

  it('keeps the offered name when the browser can only download', async () => {
    rememberFile('mine.jstc', null);
    vi.mocked(fileSave).mockResolvedValue(null);
    expect(await saveCoilFile(javaTc, 'units=0')).toBe('mine.txt');
    expect(suggestedFileName(jstc)).toBe('mine.jstc');
  });

  it('resolves to null, changing nothing, when the user cancels', async () => {
    rememberFile('mine.jstc', null);
    vi.mocked(fileSave).mockRejectedValue(cancelled());
    expect(await saveCoilFile(jstc, '{}')).toBeNull();
    expect(suggestedFileName(jstc)).toBe('mine.jstc');
  });

  it('passes any other failure on', async () => {
    vi.mocked(fileSave).mockRejectedValue(new Error('Disk full.'));
    await expect(saveCoilFile(jstc, '{}')).rejects.toThrow('Disk full.');
  });
});
