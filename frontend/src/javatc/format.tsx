/**
 * JavaTC's load file as a coil format: the bridge between the top bar's
 * generic open/save flow and the JavaTC translation in this directory.
 */
import type { CoilFormat, CoilSession } from '../files/coilFormat';
import { CoilFormatError } from '../files/coilFormat';
import { JavaTcImportDialog } from '../ui/JavaTcImportDialog';
import { exportToJavaTc } from './export';
import { importJavaTc, planJavaTcImport, planNeedsReview, type JavaTcImportResult } from './import';
import { JavaTcFormatError, parseJavaTc } from './parse';
import { serializeJavaTc } from './serialize';

/** A JavaTC file carries no computed outputs. */
const asSession = ({ coil, unitPrefs }: JavaTcImportResult): CoilSession => ({
  coil,
  unitPrefs,
  analysis: null,
  stale: false,
});

export const javaTcFormat: CoilFormat = {
  id: 'javatc',
  name: 'JavaTC',
  openLabel: 'Import From JavaTC',
  saveLabel: 'Export to JavaTC (may lose information)',
  description: 'JavaTC load file',
  // JavaTC's own file picker takes any name; `.txt` opens anywhere.
  extension: '.txt',
  mimeType: 'text/plain',
  // JavaTC saves its load files without an extension, so offer every file.
  openExtensions: [],
  lossy: true,

  recognizes(text) {
    try {
      parseJavaTc(text);
      return true;
    } catch {
      return false;
    }
  },

  read(text) {
    let document;
    try {
      document = parseJavaTc(text);
    } catch (err) {
      if (err instanceof JavaTcFormatError) throw new CoilFormatError(err.message);
      throw err;
    }
    const plan = planJavaTcImport(document);
    if (!planNeedsReview(plan)) {
      return {
        status: 'ready',
        session: asSession(importJavaTc(document, { thicknesses: {}, domain: null })),
        notices: [],
      };
    }
    return {
      status: 'review',
      render: ({ fileName, onAccept, onCancel }) => (
        <JavaTcImportDialog
          fileName={fileName}
          document={document}
          plan={plan}
          onCancel={onCancel}
          onImport={(result) => onAccept(asSession(result))}
        />
      ),
    };
  },

  write({ coil, unitPrefs }) {
    // JavaTC works in inches or centimetres; follow the display system.
    const { document, losses } = exportToJavaTc(
      coil,
      unitPrefs.system === 'imperial' ? 'in' : 'cm',
    );
    return { text: serializeJavaTc(document), losses };
  },
};
