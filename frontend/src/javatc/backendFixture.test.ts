/**
 * Ties the frontend importer to the backend's accuracy tests.
 *
 * The backend validates JSTC against JavaTC's published results for its demo
 * coil. `api/tests/api/test_javatc_import.py` runs that same comparison on the
 * coil THIS importer builds from JavaTC's demo load file, which it reads from
 * `__fixtures__/demoImport.json`. The test below keeps that file honest: it
 * fails whenever the importer's output for the demo file differs from what
 * the backend is solving.
 *
 * After an intended change to the importer, replace the fixture with the new
 * output (the failure prints it) and re-run the backend test.
 */
import { describe, expect, it } from 'vitest';

import fixture from './__fixtures__/demoImport.json';
import { DEMO_FILE } from './__fixtures__/javatcReference';
import { importJavaTc, planJavaTcImport } from './import';
import { parseJavaTc } from './parse';

/** Thickness given to the demo coil's disc: a 1/16 in plate. */
const DISC_THICKNESS = 0.0625 * 0.0254;

describe('the backend JavaTC-import fixture', () => {
  it('is the coil the importer builds from the JavaTC demo file', () => {
    const doc = parseJavaTc(DEMO_FILE);
    const plan = planJavaTcImport(doc);
    const { coil } = importJavaTc(doc, {
      thicknesses: Object.fromEntries(plan.thicknesses.map((q) => [q.id, DISC_THICKNESS])),
      domain: null,
    });
    // Compare through JSON so the check is exactly what the backend reads.
    expect(JSON.parse(JSON.stringify(coil))).toEqual(fixture);
  });
});
