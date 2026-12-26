/**
 * Opening and saving coil files through the browser.
 *
 * Where the browser has native file dialogs (the File System Access API:
 * Chrome, Edge), saving asks where to put the file - pre-filled with the
 * name of the file last opened or saved and opened on its folder, so saving
 * over it while editing is one confirm and renaming is done in the same
 * dialog. Other browsers (Firefox, Safari) offer web pages no save dialog at
 * all, so there a save is a download under that same name and an open is the
 * browser's ordinary file chooser. The `browser-fs-access` library picks
 * between the two.
 *
 * The "current file" is what the next save is offered as. It belongs to the
 * tab, not to the coil: its name survives a refresh (sessionStorage), while
 * the handle that lets the dialog open on the file's folder does not - a
 * browser will not keep that across a reload without a permission prompt.
 */
import {
  fileOpen,
  fileSave,
  type FileSystemHandle as PickerStartHandle,
  type FileWithHandle,
} from 'browser-fs-access';

import type { CoilFormat } from './coilFormat';

type FileHandle = NonNullable<FileWithHandle['handle']>;

/** Name given to a save when no file has been opened or saved yet. */
const DEFAULT_STEM = 'coil';

const STEM_STORAGE_KEY = 'jstc.currentFile.name';

interface CurrentFile {
  /** The file's name without its extension: a coil opened from one format
   *  can be saved in another under the same name. */
  stem: string;
  handle: FileHandle | null;
}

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

let current: CurrentFile | null = null;

/** The current file, picking its name back up after a refresh. */
function currentFile(): CurrentFile | null {
  if (current === null) {
    const stem = readStoredStem();
    if (stem !== null) current = { stem, handle: null };
  }
  return current;
}

const stemOf = (fileName: string) => fileName.replace(/\.[^./\\]+$/, '') || DEFAULT_STEM;

/** Make a file the current one, once it has loaded or been saved. */
export function rememberFile(fileName: string, handle: FileHandle | null): void {
  current = { stem: stemOf(fileName), handle };
  storeStem(current.stem);
}

/** Forget the current file (a new or demo coil has no file). */
export function forgetFile(): void {
  current = null;
  storeStem(null);
}

/** The name the next save in `format` is offered as. */
export function suggestedFileName(format: CoilFormat): string {
  return `${currentFile()?.stem ?? DEFAULT_STEM}${format.extension}`;
}

const isCancel = (err: unknown) => err instanceof DOMException && err.name === 'AbortError';

/** Options shared by the open and save dialogs of a format. */
function dialogOptions(format: CoilFormat) {
  const startIn = currentFile()?.handle;
  return {
    description: format.description,
    // Lets the browser remember a folder per format.
    id: `jstc-${format.id}`,
    // The library types `startIn` with its own handle interface, which names
    // permission methods TypeScript's DOM typings do not have yet; at run
    // time it is the same browser object.
    ...(startIn ? { startIn: startIn as unknown as PickerStartHandle } : {}),
  };
}

export interface OpenedFile {
  name: string;
  text: string;
  handle: FileHandle | null;
}

/** Ask the user for a file of `format`. Resolves to null if they cancel. */
export async function openCoilFile(format: CoilFormat): Promise<OpenedFile | null> {
  let file: FileWithHandle;
  try {
    file = await fileOpen({
      ...dialogOptions(format),
      // With no extensions the dialog offers every file.
      ...(format.openExtensions.length > 0
        ? { mimeTypes: [format.mimeType], extensions: format.openExtensions }
        : {}),
    });
  } catch (err) {
    if (isCancel(err)) return null;
    throw err;
  }
  return { name: file.name, text: await file.text(), handle: file.handle ?? null };
}

/**
 * Save `text` as a file of `format`, asking the user where (or downloading,
 * in a browser without save dialogs). The saved file becomes the current
 * one. Resolves to its name, or null if the user cancelled.
 */
export async function saveCoilFile(format: CoilFormat, text: string): Promise<string | null> {
  const fileName = suggestedFileName(format);
  let handle: FileHandle | null;
  try {
    handle = await fileSave(new Blob([text], { type: format.mimeType }), {
      ...dialogOptions(format),
      fileName,
      extensions: [format.extension],
    });
  } catch (err) {
    if (isCancel(err)) return null;
    throw err;
  }
  // A download has no handle and keeps the offered name.
  const savedName = handle?.name ?? fileName;
  rememberFile(savedName, handle);
  return savedName;
}
