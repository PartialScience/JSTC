import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { fileSave } from 'browser-fs-access';

import {
  forgetFileName,
  openCoilFile,
  rememberFileName,
  saveCoilFile,
  suggestedFileName,
} from './fileAccess';
import { COIL_FORMATS } from './registry';

vi.mock('browser-fs-access', () => ({ fileSave: vi.fn() }));

const jstc = COIL_FORMATS.find((f) => f.id === 'jstc')!;
const javaTc = COIL_FORMATS.find((f) => f.id === 'javatc')!;

type Handle = NonNullable<Awaited<ReturnType<typeof fileSave>>>;
const handleNamed = (name: string) => ({ kind: 'file', name }) as unknown as Handle;
const cancelled = () => new DOMException('The user aborted a request.', 'AbortError');

/** The options the library's save was last called with. */
const lastSaveOptions = () => {
  const calls = vi.mocked(fileSave).mock.calls as unknown[][];
  return calls[calls.length - 1]![1] as Record<string, unknown>;
};

/** The file chooser the module put up. */
const chooser = () => document.querySelector<HTMLInputElement>('input[type="file"]')!;

beforeEach(() => {
  window.sessionStorage.clear();
  forgetFileName();
});
afterEach(() => {
  vi.resetAllMocks();
  document.querySelectorAll('input[type="file"]').forEach((input) => input.remove());
});

describe('the suggested file name', () => {
  it('is "coil" until a file has been opened or saved', () => {
    expect(suggestedFileName(jstc)).toBe('coil.jstc');
    expect(suggestedFileName(javaTc)).toBe('coil.txt');
  });

  it("follows the current file, swapping in the format's extension", () => {
    rememberFileName('Hydron 160mm DRSSTC.jstc');
    expect(suggestedFileName(jstc)).toBe('Hydron 160mm DRSSTC.jstc');
    expect(suggestedFileName(javaTc)).toBe('Hydron 160mm DRSSTC.txt');
  });

  it('keeps a name that has no extension, or dots of its own', () => {
    rememberFileName('SavedCoil');
    expect(suggestedFileName(jstc)).toBe('SavedCoil.jstc');
    rememberFileName('coil v1.2.jstc');
    expect(suggestedFileName(jstc)).toBe('coil v1.2.jstc');
  });

  it('returns to "coil" once the file is forgotten', () => {
    rememberFileName('mine.jstc');
    forgetFileName();
    expect(suggestedFileName(jstc)).toBe('coil.jstc');
  });

  it('survives a refresh, which keeps sessionStorage but not module state', async () => {
    rememberFileName('mine.jstc');
    vi.resetModules();
    const reloaded = await import('./fileAccess');
    expect(reloaded.suggestedFileName(jstc)).toBe('mine.jstc');
  });

  it('is still usable when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => rememberFileName('mine.jstc')).not.toThrow();
    expect(suggestedFileName(jstc)).toBe('mine.jstc');
    vi.restoreAllMocks();
  });
});

describe('openCoilFile', () => {
  it('puts up the ordinary file chooser, filtered to the format', async () => {
    const opened = openCoilFile(jstc);
    expect(chooser().accept).toBe('.jstc,.json');
    fireEvent.change(chooser(), { target: { files: [new File(['{"x":1}'], 'a.jstc')] } });
    expect(await opened).toEqual({ name: 'a.jstc', text: '{"x":1}' });
    // The chooser is cleaned up once it has answered.
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });

  it('offers every file for a format with no extensions to filter by', () => {
    void openCoilFile(javaTc);
    expect(chooser().accept).toBe('');
  });

  it('resolves to null when the user cancels', async () => {
    const opened = openCoilFile(jstc);
    fireEvent(chooser(), new Event('cancel'));
    expect(await opened).toBeNull();
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });

  it('does not name the coil or move the save folder by itself', async () => {
    vi.mocked(fileSave).mockResolvedValue(handleNamed('saved.jstc'));
    await saveCoilFile(jstc, '{}');
    const saveFolder = lastSaveOptions().startIn;

    const opened = openCoilFile(jstc);
    fireEvent.change(chooser(), { target: { files: [new File(['{}'], 'elsewhere.jstc')] } });
    await opened;
    expect(suggestedFileName(jstc)).toBe('saved.jstc');

    await saveCoilFile(jstc, '{}');
    expect(lastSaveOptions().startIn).not.toBe(saveFolder);
    expect((lastSaveOptions().startIn as Handle).name).toBe('saved.jstc');
  });
});

describe('saveCoilFile', () => {
  it('offers the suggested name and names the coil after the chosen file', async () => {
    const chosen = handleNamed('renamed by user.jstc');
    vi.mocked(fileSave).mockResolvedValue(chosen);
    expect(await saveCoilFile(jstc, '{"a":1}')).toBe('renamed by user.jstc');

    const [blob] = vi.mocked(fileSave).mock.calls[0]!;
    expect(await (blob as Blob).text()).toBe('{"a":1}');
    expect((blob as Blob).type).toBe('application/json');
    expect(lastSaveOptions()).toMatchObject({
      fileName: 'coil.jstc',
      extensions: ['.jstc'],
      description: 'JSTC coil',
    });

    // The next save is offered as that file, in its folder.
    await saveCoilFile(jstc, '{"a":2}');
    expect(lastSaveOptions()).toMatchObject({
      fileName: 'renamed by user.jstc',
      startIn: chosen,
    });
  });

  it('leaves the folder to the browser until there has been a save', async () => {
    // A freshly loaded page: no save has happened yet.
    vi.resetModules();
    const fresh = await import('./fileAccess');
    vi.mocked(fileSave).mockResolvedValue(handleNamed('a.jstc'));
    await fresh.saveCoilFile(jstc, '{}');
    expect(lastSaveOptions()).not.toHaveProperty('startIn');
  });

  it('opens on the last save whatever was opened or started since', async () => {
    const chosen = handleNamed('first.jstc');
    vi.mocked(fileSave).mockResolvedValue(chosen);
    await saveCoilFile(jstc, '{}');

    rememberFileName('opened from somewhere else.jstc');
    await saveCoilFile(jstc, '{}');
    expect(lastSaveOptions()).toMatchObject({
      fileName: 'opened from somewhere else.jstc',
      startIn: chosen,
    });

    forgetFileName();
    await saveCoilFile(javaTc, 'units=0');
    expect(lastSaveOptions()).toMatchObject({ fileName: 'coil.txt', startIn: chosen });
  });

  it('always asks: it never hands the library a file to overwrite silently', async () => {
    vi.mocked(fileSave).mockResolvedValue(handleNamed('a.jstc'));
    await saveCoilFile(jstc, '{}');
    await saveCoilFile(jstc, '{}');
    expect(vi.mocked(fileSave).mock.calls[1]![2]).toBeUndefined();
  });

  it('keeps the offered name when the browser can only download', async () => {
    rememberFileName('mine.jstc');
    vi.mocked(fileSave).mockResolvedValue(null);
    expect(await saveCoilFile(javaTc, 'units=0')).toBe('mine.txt');
    expect(suggestedFileName(jstc)).toBe('mine.jstc');
  });

  it('resolves to null, changing nothing, when the user cancels', async () => {
    rememberFileName('mine.jstc');
    vi.mocked(fileSave).mockRejectedValue(cancelled());
    expect(await saveCoilFile(jstc, '{}')).toBeNull();
    expect(suggestedFileName(jstc)).toBe('mine.jstc');
  });

  it('passes any other failure on', async () => {
    vi.mocked(fileSave).mockRejectedValue(new Error('Disk full.'));
    await expect(saveCoilFile(jstc, '{}')).rejects.toThrow('Disk full.');
  });
});
