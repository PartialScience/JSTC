/**
 * The contract every coil file format implements.
 *
 * A format knows how to read a file's text into a session and how to write a
 * session as text, and describes itself well enough for the top bar to offer
 * it in its menus and file dialogs. Nothing outside a format's own module
 * knows which formats exist: adding one means implementing `CoilFormat` and
 * listing it in `registry.ts`.
 *
 * Reading may need the user: a format whose files leave something open in
 * JSTC's model returns a review to show instead of a session. Writing may
 * lose information: a format that cannot hold everything says what it left
 * out, and the caller confirms with the user before saving.
 */
import type { ReactNode } from 'react';

import type { AnalysisResponse } from '../api/client';
import type { Coil } from '../domain/coil';
import type { UnitPrefs } from '../units/units';

/** Everything a file can carry about a design. */
export interface CoilSession {
  coil: Coil;
  /** The last computed outputs, or null when the format carries none. */
  analysis: AnalysisResponse | null;
  /** Whether those outputs are out of date with the coil. */
  stale: boolean;
  unitPrefs: UnitPrefs;
}

/** What a review hands back: the session to load, or the user backing out. */
export interface ReviewControls {
  fileName: string;
  onAccept: (session: CoilSession) => void;
  onCancel: () => void;
}

export type ReadResult =
  /** The file read cleanly; `notices` are things the user should know. */
  | { status: 'ready'; session: CoilSession; notices: string[] }
  /** The file needs the user's input before it can become a session. */
  | { status: 'review'; render: (controls: ReviewControls) => ReactNode };

export interface WriteResult {
  text: string;
  /** One sentence per part of the session the text does not carry. */
  losses: string[];
}

export interface CoilFormat {
  /** Stable identifier (test ids, remembered-file bookkeeping). */
  id: string;
  /** The format's name, as used in sentences ("JavaTC cannot describe..."). */
  name: string;
  /** Menu label of the action that opens a file of this format. */
  openLabel: string;
  /** Menu label of the action that saves in this format. */
  saveLabel: string;
  /** How file dialogs describe the format's files. */
  description: string;
  /** Extension given to saved files, with its dot. */
  extension: string;
  mimeType: string;
  /** Extensions the open dialog filters to; empty offers every file. */
  openExtensions: string[];
  /** Whether `write` can report losses. The user is told when a save in
   *  such a format lost nothing. */
  lossy: boolean;

  /** Could this text be a file of this format? Used only to point a user
   *  who opened a file with the wrong action at the right one. */
  recognizes(text: string): boolean;
  /** Read a file's text. Throws CoilFormatError when it is not this format. */
  read(text: string): ReadResult;
  write(session: CoilSession): WriteResult;
}

/** Thrown by `read` when text cannot be read as the format at all. Its
 *  message is shown to the user. */
export class CoilFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CoilFormatError';
  }
}
