/**
 * The contract every registered coil format must honor. A new format is
 * covered by these as soon as it is added to the registry.
 */
import { describe, expect, it } from 'vitest';

import { defaultCoil } from '../domain/coil';
import { defaultUnitPrefs } from '../units/units';
import { CoilFormatError, type CoilSession } from './coilFormat';
import { COIL_FORMATS } from './registry';

const session = (): CoilSession => ({
  coil: defaultCoil(),
  analysis: null,
  stale: false,
  unitPrefs: defaultUnitPrefs(),
});

describe('the format registry', () => {
  it('has unique ids, labels and names', () => {
    for (const key of ['id', 'name', 'openLabel', 'saveLabel'] as const) {
      const values = COIL_FORMATS.map((f) => f[key]);
      expect(new Set(values).size, key).toBe(values.length);
    }
  });

  it('lists JSTC first, as the one format that keeps everything', () => {
    expect(COIL_FORMATS[0]!.id).toBe('jstc');
    expect(COIL_FORMATS[0]!.lossy).toBe(false);
  });
});

describe.each(COIL_FORMATS.map((format) => [format.name, format] as const))(
  'the %s format',
  (_name, format) => {
    it('describes itself for menus and file dialogs', () => {
      expect(format.extension).toMatch(/^\.\w+$/);
      expect(format.mimeType).toMatch(/^\w+\/[\w.+-]+$/);
      expect(format.description).not.toBe('');
      for (const extension of format.openExtensions) expect(extension).toMatch(/^\.\w+$/);
    });

    it('writes the default coil without loss, and recognizes its own output', () => {
      const { text, losses } = format.write(session());
      expect(losses).toEqual([]);
      expect(format.recognizes(text)).toBe(true);
    });

    it('reads back the coil it wrote', () => {
      const result = format.read(format.write(session()).text);
      expect(result.status).toBe('ready');
      if (result.status !== 'ready') return;
      // Compare a few defining values: formats may differ in units on disk.
      const { coil } = result.session;
      const original = defaultCoil();
      expect(coil.secondary.turn_fxn).toEqual(original.secondary.turn_fxn);
      expect(coil.toploads).toHaveLength(original.toploads.length);
      expect(coil.r_max).toBeCloseTo(original.r_max, 9);
      expect(coil.primary?.tank_capacitance).toBeCloseTo(original.primary!.tank_capacitance!, 15);
    });

    it('does not recognize the output of any other format', () => {
      for (const other of COIL_FORMATS) {
        if (other === format) continue;
        expect(format.recognizes(other.write(session()).text), other.name).toBe(false);
      }
    });

    it('rejects text that is not a coil with a CoilFormatError', () => {
      expect(format.recognizes('just some notes')).toBe(false);
      expect(() => format.read('just some notes')).toThrow(CoilFormatError);
    });

    it('never reports losses unless it is declared lossy', () => {
      const curved = session();
      curved.coil.secondary = {
        ...curved.coil.secondary,
        path: { kind: 'arc', start: [0.05, 0.5], mid: [0.08, 0.8], end: [0.05, 1.1] },
      };
      const { losses } = format.write(curved);
      if (!format.lossy) expect(losses).toEqual([]);
    });
  },
);
