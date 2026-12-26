/**
 * JSTC's own session file: the whole session, outputs included, so a
 * reopened coil shows its results without recomputing (see state/coilFile.ts
 * for the file layout and its compatibility contract).
 */
import {
  CoilFileError,
  FILE_EXTENSION,
  FILE_FORMAT,
  parseSession,
  serializeSession,
} from '../state/coilFile';
import { CoilFormatError, type CoilFormat } from './coilFormat';

export const jstcFormat: CoilFormat = {
  id: 'jstc',
  name: 'JSTC',
  openLabel: 'Open JSTC File',
  saveLabel: 'Save as JSTC File',
  description: 'JSTC coil',
  extension: FILE_EXTENSION,
  mimeType: 'application/json',
  openExtensions: [FILE_EXTENSION, '.json'],
  lossy: false,

  recognizes(text) {
    try {
      const parsed: unknown = JSON.parse(text);
      return (
        typeof parsed === 'object' &&
        parsed !== null &&
        (parsed as { format?: unknown }).format === FILE_FORMAT
      );
    } catch {
      return false;
    }
  },

  read(text) {
    try {
      const { warnings, ...session } = parseSession(text);
      return { status: 'ready', session, notices: warnings };
    } catch (err) {
      if (err instanceof CoilFileError) throw new CoilFormatError(err.message);
      throw err;
    }
  },

  write(session) {
    return { text: serializeSession(session), losses: [] };
  },
};
