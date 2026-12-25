/**
 * Ties the frontend importer to the backend's accuracy tests.
 *
 * The backend validates JSTC against JavaTC's published results for its demo
 * coil. `api/tests/api/test_javatc_import.py` runs that same comparison on the
 * coil THIS importer builds from JavaTC's demo load file, read from a JSON
 * fixture. The test below keeps the fixture honest: it fails whenever the
 * importer's output for the demo file drifts from what the backend is testing.
 *
 * After an intended change to the importer, regenerate the fixture with
 *   UPDATE_JAVATC_FIXTURE=1 npx vitest run src/javatc/backendFixture.test.ts
 * and re-run the backend test.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { DEMO_FILE } from './__fixtures__/javatcReference';
import { importJavaTc, planJavaTcImport } from './import';
import { parseJavaTc } from './parse';

const FIXTURE = resolve(__dirname, '../../../api/tests/api/fixtures/javatc_demo_import.json');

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
    const text = `${JSON.stringify(coil, null, 2)}\n`;
    if (process.env.UPDATE_JAVATC_FIXTURE) writeFileSync(FIXTURE, text);
    expect(readFileSync(FIXTURE, 'utf8')).toBe(text);
  });
});
