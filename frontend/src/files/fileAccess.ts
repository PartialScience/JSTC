/**
 * Opening and saving coil files through the browser.
 *
 * Opening is the browser's ordinary file chooser, in every browser.
 *
 * Saving asks where to put the file wherever the browser has a native save
 * dialog (the File System Access API: Chrome, Edge). The dialog is pre-filled
 * with the name of the file last opened or saved, and opens on the folder of
 * the last SAVE, so saving over a file while editing is one confirm and
 * renaming is done in the same dialog. Other browsers (Firefox, Safari) offer
 * web pages no save dialog at all, so there a save is a download under that
 * same name. The `browser-fs-access` library picks between the two.
 *
 * Both memories belong to the tab, not to the coil. The name survives a
 * refresh (sessionStorage). The save folder does not: it is known only
 * through the handle of the saved file, which a browser will not keep across
 * a reload without a permission prompt.
 */
import {
  fileSave,
  type FileSystemHandle as PickerStartHandle,
  type FileWithHandle,
} from 'browser-fs-access';

import type { CoilFormat } from './coilFormat';

type FileHandle = NonNullable<FileWithHandle['handle']>;

/** Name given to a save when no file has been opened or saved yet. */
const DEFAULT_STEM = 'coil';

const STEM_STORAGE_KEY = 'jstc.currentFile.name';

function readStoredStem(): string | null {
  try {
    return window.sessionStorage.getItem(STEM_STORAGE_KEY);
  } catch {
    return null;
  }
}

function storeStem(stem: string | null): void {
  try {
    if (stem === null) window.sessionStorage.removeItem(STEM_STORAGE_KEY);
    else window.sessionStorage.setItem(STEM_STORAGE_KEY, stem);
  } catch {
    // Storage is blocked: the name is simply not remembered across a refresh.
  }
}

/** The current file's name without its extension (a coil opened from one
 *  format can be saved in another under the same name), or null when the
 *  coil has no file. `undefined` until first asked for after a (re)load. */
let currentStem: string | null | undefined;

/** The file of the last save: where the next save dialog opens. Opening a
 *  file, or starting a new coil, does not change it. */
let lastSaved: FileHandle | null = null;

const stemOf = (fileName: string) => fileName.replace(/\.[^./\\]+$/, '') || DEFAULT_STEM;

/** Name the coil after a file, once that file has loaded or been saved. */
export function rememberFileName(fileName: string): void {
  currentStem = stemOf(fileName);
  storeStem(currentStem);
}

/** Forget the file name (a new or demo coil has no file). */
export function forgetFileName(): void {
  currentStem = null;
  storeStem(null);
}

/** The name the next save in `format` is offered as. */
export function suggestedFileName(format: CoilFormat): string {
  if (currentStem === undefined) currentStem = readStoredStem();
  return `${currentStem ?? DEFAULT_STEM}${format.extension}`;
}

const isCancel = (err: unknown) => err instanceof DOMException && err.name === 'AbortError';

export interface OpenedFile {
  name: string;
  text: string;
}

/**
 * Ask the user for a file of `format` with the browser's file chooser.
 * Resolves to null if they cancel (in a browser that reports it; in one that
 * does not, the promise simply never settles).
 */
export function openCoilFile(format: CoilFormat): Promise<OpenedFile | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    // With no extensions the chooser offers every file.
    input.accept = format.openExtensions.join(',');
    input.style.display = 'none';
    input.addEventListener('cancel', () => {
      input.remove();
      resolve(null);
    });
    input.addEventListener('change', () => {
      input.remove();
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      file.text().then((text) => resolve({ name: file.name, text }), reject);
    });
    document.body.append(input);
    input.click();
  });
}

/**
 * Save `text` as a file of `format`, asking the user where (or downloading,
 * in a browser without save dialogs). The coil takes the saved file's name.
 * Resolves to that name, or null if the user cancelled.
 */
export async function saveCoilFile(format: CoilFormat, text: string): Promise<string | null> {
  const fileName = suggestedFileName(format);
  let handle: FileHandle | null;
  try {
    handle = await fileSave(new Blob([text], { type: format.mimeType }), {
      description: format.description,
      fileName,
      extensions: [format.extension],
      // The library types `startIn` with its own handle interface, which
      // names permission methods TypeScript's DOM typings do not have yet;
      // at run time it is the same browser object.
      ...(lastSaved ? { startIn: lastSaved as unknown as PickerStartHandle } : {}),
    });
  } catch (err) {
    if (isCancel(err)) return null;
    throw err;
  }
  if (handle) lastSaved = handle;
  // A download has no handle and keeps the offered name.
  const savedName = handle?.name ?? fileName;
  rememberFileName(savedName);
  return savedName;
}
