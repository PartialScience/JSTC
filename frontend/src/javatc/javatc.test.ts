import { describe, expect, it } from 'vitest';

import type { GeometrySchema, GroundSchema, ToploadSchema } from '../api/client';
import { blankCoil, defaultCoil, type Coil } from '../domain/coil';
import {
  DEMO_FILE,
  DEMO_INSTALLED,
  DEMO_SCRIPT,
  EVERYTHING_FILE,
  EVERYTHING_INSTALLED,
  RING_ASYMMETRIC,
  RING_CENTIMETRES,
  RING_SYMMETRIC,
  type InstalledObject,
  type InstalledRing,
} from './__fixtures__/javatcReference';
import { exportToJavaTc } from './export';
import {
  importJavaTc,
  planJavaTcImport,
  planNeedsReview,
  thicknessProblem,
  domainProblem,
  type JavaTcImportAnswers,
  type JavaTcImportPlan,
} from './import';
import { JavaTcFormatError, parseJavaTc } from './parse';
import { awgDiameterMetres } from './rules';
import { serializeJavaTc } from './serialize';

const INCH = 0.0254;
const CM = 0.01;

/** Answers giving every thickness question the same thickness. */
function answersFor(
  plan: JavaTcImportPlan,
  thickness: number,
  domain: JavaTcImportAnswers['domain'] = null,
): JavaTcImportAnswers {
  return {
    thicknesses: Object.fromEntries(plan.thicknesses.map((q) => [q.id, thickness])),
    domain,
  };
}

/** A key=value file from entries, for cases no JavaTC-written fixture covers. */
function fileOf(entries: Record<string, string | number>[]): string {
  return entries.flatMap((group) => Object.entries(group).map(([k, v]) => `${k}=${v}`)).join(',\n');
}

const SECONDARY = {
  s_radius1: 2,
  s_radius2: 2,
  s_height1: 10,
  s_height2: 30,
  s_turn: 500,
  s_wd: 24,
};
const ROOM = { g_radius: 100, w_radius: 100, ceil_height: 150 };

type Conductor = ToploadSchema | GroundSchema;

/** The bounding extents of a rectangle shape. */
function extents(shape: GeometrySchema) {
  if (shape.kind !== 'rectangle') throw new Error(`expected a rectangle, got ${shape.kind}`);
  const rs = shape.vertices.map((v) => v[0]);
  const zs = shape.vertices.map((v) => v[1]);
  return {
    rMin: Math.min(...rs),
    rMax: Math.max(...rs),
    zMin: Math.min(...zs),
    zMax: Math.max(...zs),
  };
}

/**
 * Assert that the conductors of an imported coil are the objects JavaTC
 * installed for the same file. Zero-thickness discs and cylinders must
 * straddle JavaTC's surface by half of `thickness`.
 */
function expectConductorsToMatch(coil: Coil, installed: InstalledObject[], thickness: number) {
  const expected = (connection: 'topload' | 'ground') =>
    installed.filter((o) => o.connection === connection);
  const check = (conductors: Conductor[], objects: InstalledObject[]) => {
    expect(conductors).toHaveLength(objects.length);
    objects.forEach((object, i) => {
      const shape = conductors[i]!.shape;
      switch (object.type) {
        case 'toroid':
          expect(shape.kind).toBe('circle');
          if (shape.kind !== 'circle') return;
          expect(shape.center[0]).toBeCloseTo((object.innerRadius + object.outerRadius) / 2, 10);
          expect(shape.center[1]).toBeCloseTo(object.height, 10);
          expect(shape.radius).toBeCloseTo((object.outerRadius - object.innerRadius) / 2, 10);
          return;
        case 'sphere': {
          const round = object.horizontalRadius === object.verticalRadius;
          expect(shape.kind).toBe(round ? 'circle' : 'ellipse');
          if (shape.kind !== 'circle' && shape.kind !== 'ellipse') return;
          expect(shape.center[0]).toBe(0);
          expect(shape.center[1]).toBeCloseTo(object.height, 10);
          const [rr, rz] =
            shape.kind === 'circle'
              ? [shape.radius, shape.radius]
              : [shape.radius_r, shape.radius_z];
          expect(rr).toBeCloseTo(object.horizontalRadius, 10);
          expect(rz).toBeCloseTo(object.verticalRadius, 10);
          return;
        }
        case 'disc': {
          const e = extents(shape);
          expect(e.rMin).toBeCloseTo(object.innerRadius, 10);
          expect(e.rMax).toBeCloseTo(object.outerRadius, 10);
          expect(e.zMin).toBeCloseTo(object.height - thickness / 2, 10);
          expect(e.zMax).toBeCloseTo(object.height + thickness / 2, 10);
          return;
        }
        case 'cylinder': {
          const e = extents(shape);
          expect(e.rMin).toBeCloseTo(object.radius - thickness / 2, 10);
          expect(e.rMax).toBeCloseTo(object.radius + thickness / 2, 10);
          expect(e.zMin).toBeCloseTo(object.bottomHeight, 10);
          expect(e.zMax).toBeCloseTo(object.topHeight, 10);
          return;
        }
      }
    });
  };
  check(coil.toploads, expected('topload'));
  check(coil.grounds, expected('ground'));
}

// ---------------------------------------------------------------------------

describe('parseJavaTc', () => {
  it('reads every field of the demo file with the meaning JavaTC gives it', () => {
    const doc = parseJavaTc(DEMO_FILE);
    expect(doc.units).toBe('in');
    expect(doc.surroundings).toEqual({
      groundPlaneRadius: 100,
      wallRadius: 100,
      ceilingHeight: 150,
    });
    expect(doc.secondary).toEqual({
      radius1: 2.26925,
      height1: 23,
      radius2: 2.26925,
      height2: 44.8085,
      turns: 895,
      wire: { kind: 'awg', gauge: 24 },
      material: 'copper',
    });
    expect(doc.primary).toEqual({
      radius1: 3.75,
      height1: 23,
      radius2: 7.969,
      height2: 23,
      turns: 8.438,
      wire: { kind: 'diameter', diameter: 0.25 },
      material: 'copper',
      conductor: 'round',
      ribbonHeight: 1,
      ribbonThickness: 0.1,
      tankCapacitanceUf: 0.0188,
      leadLength: 30,
      leadDiameter: 0.2,
    });
    expect(doc.toroids).toEqual([
      { minorDiameter: 6.25, majorDiameter: 21, height: 48.8085, connection: 'topload' },
    ]);
    expect(doc.discs).toEqual([
      { innerDiameter: 0, outerDiameter: 8.25, height: 48.8085, connection: 'topload' },
    ]);
    expect(doc.spheres).toEqual([]);
    expect(doc.cylinders).toEqual([]);
    expect(doc.ringGroup).toBeNull();
    expect(doc.extraCapacitancePf).toBe(0);
  });

  it('reads repeated objects of each type, with their own connections', () => {
    const doc = parseJavaTc(EVERYTHING_FILE);
    expect(doc.units).toBe('cm');
    expect(doc.secondary.wire).toEqual({ kind: 'diameter', diameter: 0.045 });
    expect(doc.secondary.material).toBe('aluminum');
    expect(doc.primary.wire).toEqual({ kind: 'awg', gauge: 6 });
    expect(doc.primary.conductor).toBe('ribbon');
    expect(doc.toroids.map((t) => t.connection)).toEqual(['topload', 'ground']);
    expect(doc.spheres).toHaveLength(2);
    expect(doc.discs.map((d) => d.connection)).toEqual(['topload', 'ground']);
    expect(doc.cylinders).toEqual([
      { diameter: 18, bottomHeight: 60, topHeight: 100, connection: 'ground' },
    ]);
  });

  it('reads the older load script to the same document as the load file', () => {
    expect(parseJavaTc(DEMO_SCRIPT)).toEqual(parseJavaTc(DEMO_FILE));
  });

  it('reads r_height as the ceiling in a script that predates ceil_height', () => {
    const older = DEMO_SCRIPT.replace(/ceil_height/g, 'r_height');
    expect(older).not.toBe(DEMO_SCRIPT);
    expect(parseJavaTc(older).surroundings.ceilingHeight).toBe(150);
  });

  it('keeps the previous connection when both flags of a pair are false', () => {
    const doc = parseJavaTc(
      fileOf([
        { units: 0 },
        { 't.inner': 2, 't.outer': 10, 't.height': 40, TT: 'false', TG: 'true' },
        { 't.inner': 2, 't.outer': 12, 't.height': 50, TT: 'false', TG: 'false' },
      ]),
    );
    expect(doc.toroids.map((t) => t.connection)).toEqual(['ground', 'ground']);
  });

  it('reads the JavaTC 3D fields', () => {
    const doc = parseJavaTc(
      fileOf([
        { units: 0, Cext: 12.5 },
        {
          r_inner: 0.5,
          r_outer: 20,
          ringgroupminor: 6,
          ringN: 5,
          StartAngle: 90,
          EndAngle: 270,
          r_height: 40,
          RT: 'false',
          RG: 'true',
        },
      ]),
    );
    expect(doc.extraCapacitancePf).toBe(12.5);
    expect(doc.ringGroup).toEqual({
      ringDiameter: 0.5,
      groupMajorDiameter: 20,
      groupMinorDiameter: 6,
      ringCount: 5,
      startAngleDeg: 90,
      endAngleDeg: 270,
      height: 40,
      connection: 'ground',
    });
  });

  it('reads a missing or non-numeric field as zero, as JavaTC does', () => {
    const doc = parseJavaTc('units=1,\ns_turn=abc,\ns_radius1=4');
    expect(doc.secondary.turns).toBe(0);
    expect(doc.secondary.radius1).toBe(4);
    expect(doc.secondary.height2).toBe(0);
  });

  it('accepts Windows line endings', () => {
    expect(parseJavaTc(DEMO_FILE.replace(/\n/g, '\r\n'))).toEqual(parseJavaTc(DEMO_FILE));
  });

  it.each([
    ['a JSTC session file', '{"format":"jstc-coil","version":3}'],
    ['plain prose', 'This is not a coil.'],
    ['an empty file', ''],
  ])('rejects %s', (_label, text) => {
    expect(() => parseJavaTc(text)).toThrow(JavaTcFormatError);
  });

  it('rejects a units value JavaTC does not define', () => {
    expect(() => parseJavaTc('units=2,\ns_radius1=4')).toThrow(/units/);
  });
});

describe('serializeJavaTc', () => {
  it.each([
    ['the demo file', DEMO_FILE],
    ['the every-field file', EVERYTHING_FILE],
  ])('writes %s exactly as JavaTC wrote it', (_label, text) => {
    expect(serializeJavaTc(parseJavaTc(text))).toBe(text);
  });

  it('writes numbers without unit-conversion noise', () => {
    const { document } = exportToJavaTc(defaultCoil(), 'in');
    const text = serializeJavaTc(document);
    expect(text).toContain('s_radius1=2.27,');
    expect(text).toContain('s_height2=44.8,');
    expect(text).not.toMatch(/\d{13,}/);
  });
});

describe('importJavaTc: the demo file', () => {
  const doc = parseJavaTc(DEMO_FILE);
  const plan = planJavaTcImport(doc);

  it('asks only for the thickness of the disc', () => {
    expect(plan.warnings).toEqual([]);
    expect(plan.surroundings).toBeNull();
    expect(plan.thicknesses).toHaveLength(1);
    expect(plan.thicknesses[0]).toMatchObject({ id: 'disc-1', object: 'disc' });
    expect(plan.thicknesses[0]!.description).toContain('outer diameter 8.25 in');
    expect(plan.thicknesses[0]!.maxThickness).toBeCloseTo(2 * 48.8085 * INCH, 12);
    expect(planNeedsReview(plan)).toBe(true);
  });

  it('places every conductor where JavaTC installs it', () => {
    const thickness = 0.002;
    const { coil } = importJavaTc(doc, answersFor(plan, thickness));
    expectConductorsToMatch(coil, DEMO_INSTALLED, thickness);
  });

  it('carries the windings, wire sizes and domain over in metres', () => {
    const { coil, unitPrefs } = importJavaTc(doc, answersFor(plan, 0.002));
    expect(coil.secondary.path).toEqual({
      kind: 'line',
      start: [2.26925 * INCH, 23 * INCH],
      end: [2.26925 * INCH, 44.8085 * INCH],
    });
    expect(coil.secondary.turn_fxn).toEqual({ kind: 'uniform', total_turns: 895 });
    expect(coil.secondary.material).toBe('copper');
    // AWG 24 by JavaTC's gauge formula: 0.0201 in.
    expect(coil.secondary.wire_dia).toBe(awgDiameterMetres(24));
    expect(coil.secondary.wire_dia / INCH).toBeCloseTo(0.0201, 5);

    expect(coil.primary).toEqual({
      material: 'copper',
      turn_fxn: { kind: 'uniform', total_turns: 8.438 },
      cross_section: { kind: 'circular', diameter: 0.25 * INCH },
      path: { kind: 'line', start: [3.75 * INCH, 23 * INCH], end: [7.969 * INCH, 23 * INCH] },
      tank_capacitance: 0.0188e-6,
      lead_length: 30 * INCH,
      lead_dia: 0.2 * INCH,
    });
    expect(coil.r_max).toBeCloseTo(100 * INCH, 12);
    expect(coil.z_max).toBeCloseTo(150 * INCH, 12);
    expect(unitPrefs.system).toBe('imperial');
  });
});

describe('importJavaTc: the every-field file', () => {
  const doc = parseJavaTc(EVERYTHING_FILE);
  const plan = planJavaTcImport(doc);
  const domain = { radius: 2.5, height: 4 };

  it('asks for a thickness per disc and cylinder, and for the domain', () => {
    expect(plan.thicknesses.map((q) => q.id)).toEqual(['disc-1', 'disc-2', 'cylinder-1']);
    // A floor (300 cm) wider than the wall (250 cm) has no JSTC equivalent.
    expect(plan.surroundings).toEqual({ groundPlaneRadius: 3, wallRadius: 2.5, ceilingHeight: 4 });
    expect(plan.warnings).toEqual([]);
  });

  it('places every conductor where JavaTC installs it', () => {
    const thickness = 0.003;
    const { coil } = importJavaTc(doc, answersFor(plan, thickness, domain));
    expectConductorsToMatch(coil, EVERYTHING_INSTALLED, thickness);
  });

  it('centers a ribbon primary half its height above the stated bottom edge', () => {
    const { coil } = importJavaTc(doc, answersFor(plan, 0.003, domain));
    expect(coil.primary?.cross_section).toEqual({
      kind: 'rectangular',
      width: 0.15 * CM,
      height: 2.5 * CM,
    });
    expect(coil.primary?.path).toEqual({
      kind: 'line',
      start: [12 * CM, (48 + 1.25) * CM],
      end: [25 * CM, (55 + 1.25) * CM],
    });
    expect(coil.primary?.material).toBe('aluminum');
  });

  it('uses the answered domain and the file units', () => {
    const { coil, unitPrefs } = importJavaTc(doc, answersFor(plan, 0.003, domain));
    expect(coil.r_max).toBe(2.5);
    expect(coil.z_max).toBe(4);
    expect(coil.secondary.wire_dia).toBeCloseTo(0.045 * CM, 12);
    expect(coil.secondary.material).toBe('aluminum');
    expect(unitPrefs.system).toBe('SI');
  });

  it('refuses to build without the answers its plan requires', () => {
    expect(() => importJavaTc(doc, answersFor(plan, 0.003))).toThrow(/domain/);
    expect(() => importJavaTc(doc, { thicknesses: {}, domain })).toThrow(/thickness/);
    expect(() => importJavaTc(doc, answersFor(plan, 0, domain))).toThrow(/thickness/);
  });
});

describe('importJavaTc: ring toroids', () => {
  const ringFile = (units: 0 | 1, ring: Record<string, string | number>) =>
    fileOf([{ units }, SECONDARY, ROOM, ring]);

  const expectRings = (text: string, installed: InstalledRing[]) => {
    const doc = parseJavaTc(text);
    const plan = planJavaTcImport(doc);
    expect(plan.warnings).toEqual([]);
    const { coil } = importJavaTc(doc, answersFor(plan, 0));
    const conductors = installed[0]!.connection === 'ground' ? coil.grounds : coil.toploads;
    expect(conductors).toHaveLength(installed.length);
    installed.forEach((ring, i) => {
      const shape = conductors[i]!.shape;
      expect(shape.kind).toBe('circle');
      if (shape.kind !== 'circle') return;
      expect(shape.center[0]).toBeCloseTo(ring.centerRadius, 10);
      expect(shape.center[1]).toBeCloseTo(ring.centerHeight, 10);
      expect(shape.radius).toBeCloseTo(ring.tubeRadius, 10);
    });
  };

  it('expands a symmetric group into the toroids JavaTC 3D installs', () => {
    expectRings(
      ringFile(0, {
        r_inner: 0.5,
        r_outer: 20,
        ringgroupminor: 6,
        ringN: 5,
        StartAngle: 90,
        EndAngle: 270,
        r_height: 40,
        RG: 'false',
      }),
      RING_SYMMETRIC,
    );
  });

  it('reproduces the placement JavaTC 3D gives an asymmetric group', () => {
    expectRings(
      ringFile(0, {
        r_inner: 0.75,
        r_outer: 30,
        ringgroupminor: 8,
        ringN: 4,
        StartAngle: 30,
        EndAngle: 200,
        r_height: 55.5,
        RG: 'true',
      }),
      RING_ASYMMETRIC,
    );
  });

  it('expands a centimetre group', () => {
    expectRings(
      ringFile(1, {
        r_inner: 1.2,
        r_outer: 50,
        ringgroupminor: 15,
        ringN: 3,
        StartAngle: 90,
        EndAngle: 270,
        r_height: 100,
        RG: 'false',
      }),
      RING_CENTIMETRES,
    );
  });

  it('builds no rings when a required ring field is zero, as the loader does', () => {
    const doc = parseJavaTc(
      ringFile(0, { r_inner: 0.5, r_outer: 20, ringgroupminor: 6, ringN: 0, r_height: 40 }),
    );
    const { coil } = importJavaTc(doc, answersFor(planJavaTcImport(doc), 0));
    expect(coil.toploads).toEqual([]);
  });
});

describe('importJavaTc: files JavaTC would not run as written', () => {
  it('adds the default secondary, and says so, when the file has none', () => {
    const doc = parseJavaTc(
      fileOf([
        { units: 0 },
        ROOM,
        { 't.inner': 4, 't.outer': 20, 't.height': 30, TT: 'true', TG: 'false' },
      ]),
    );
    const plan = planJavaTcImport(doc);
    expect(plan.warnings).toHaveLength(1);
    expect(plan.warnings[0]).toMatch(/no secondary coil/);
    expect(plan.warnings[0]).toMatch(/default secondary was added/);
    const { coil } = importJavaTc(doc, answersFor(plan, 0));
    expect(coil.secondary).toEqual(blankCoil().secondary);
    expect(coil.toploads).toHaveLength(1);
  });

  it.each([
    ['no turns', { s_turn: 0 }],
    ['no wire size', { s_wd: 0 }],
    ['no extent', { s_height2: 10 }],
    ['both ends on the axis', { s_radius1: 0, s_radius2: 0 }],
  ])('treats a secondary with %s as unusable and says so', (_label, override) => {
    const doc = parseJavaTc(fileOf([{ units: 0 }, { ...SECONDARY, ...override }, ROOM]));
    const plan = planJavaTcImport(doc);
    expect(plan.warnings).toHaveLength(1);
    expect(plan.warnings[0]).toMatch(/JavaTC itself refuses to run/);
    expect(plan.warnings[0]).toMatch(/default secondary was added/);
    expect(importJavaTc(doc, answersFor(plan, 0)).coil.secondary).toEqual(blankCoil().secondary);
  });

  it('imports without a primary, silently, when the file has none', () => {
    const doc = parseJavaTc(fileOf([{ units: 0 }, SECONDARY, ROOM]));
    const plan = planJavaTcImport(doc);
    expect(plan.warnings).toEqual([]);
    expect(planNeedsReview(plan)).toBe(false);
    expect(importJavaTc(doc, answersFor(plan, 0)).coil.primary).toBeNull();
  });

  it('drops a primary JavaTC would refuse, with a warning', () => {
    const doc = parseJavaTc(
      fileOf([
        { units: 0 },
        SECONDARY,
        ROOM,
        {
          p_radius1: 4,
          p_radius2: 8,
          p_height1: 10,
          p_height2: 10,
          p_turn: 0.5,
          p_wd: 0.25,
          p_ws: 1,
        },
      ]),
    );
    const plan = planJavaTcImport(doc);
    expect(plan.warnings).toEqual([expect.stringMatching(/imported without a primary/)]);
    expect(importJavaTc(doc, answersFor(plan, 0)).coil.primary).toBeNull();
  });

  it('skips objects JavaTC flags as impossible, with a warning', () => {
    const doc = parseJavaTc(
      fileOf([
        { units: 0 },
        SECONDARY,
        ROOM,
        // A tube wider than half the outside diameter closes its own hole.
        { 't.inner': 12, 't.outer': 20, 't.height': 30, TT: 'true', TG: 'false' },
        { 't.inner': 4, 't.outer': 20, 't.height': 30, TT: 'true', TG: 'false' },
        { 'd.inner': 9, 'd.outer': 5, 'd.height': 30, DT: 'true', DG: 'false' },
      ]),
    );
    const plan = planJavaTcImport(doc);
    expect(plan.warnings).toEqual([
      expect.stringMatching(/^1 toroid with dimensions .* was not imported/),
      expect.stringMatching(/^1 disc with dimensions .* was not imported/),
    ]);
    expect(plan.thicknesses).toEqual([]);
    expect(importJavaTc(doc, answersFor(plan, 0)).coil.toploads).toHaveLength(1);
  });

  it('skips a disc lying on the floor, which cannot be thickened', () => {
    const doc = parseJavaTc(
      fileOf([
        { units: 0 },
        SECONDARY,
        ROOM,
        { 'd.inner': 0, 'd.outer': 50, 'd.height': 0, DT: 'false', DG: 'true' },
      ]),
    );
    const plan = planJavaTcImport(doc);
    expect(plan.thicknesses).toEqual([]);
    expect(plan.warnings).toEqual([
      expect.stringMatching(/1 disc at height zero .* was not imported/),
    ]);
  });

  it('imports only as many objects of a type as JavaTC holds', () => {
    const toroid = (i: number) => ({
      't.inner': 1,
      't.outer': 10 + i,
      't.height': 40,
      TT: 'true',
      TG: 'false',
    });
    const doc = parseJavaTc(
      fileOf([{ units: 0 }, SECONDARY, ROOM, ...Array.from({ length: 23 }, (_, i) => toroid(i))]),
    );
    const plan = planJavaTcImport(doc);
    expect(plan.warnings).toEqual([
      expect.stringMatching(/at most 20 toroids; 3 toroids beyond that were/),
    ]);
    expect(importJavaTc(doc, answersFor(plan, 0)).coil.toploads).toHaveLength(20);
  });

  it('warns that external secondary capacitance is not imported', () => {
    const doc = parseJavaTc(fileOf([{ units: 0, Cext: 15 }, SECONDARY, ROOM]));
    expect(planJavaTcImport(doc).warnings).toEqual([
      expect.stringMatching(/15 pF of external capacitance/),
    ]);
  });
});

describe('importJavaTc: surroundings', () => {
  const planFor = (room: Record<string, number>) =>
    planJavaTcImport(parseJavaTc(fileOf([{ units: 0 }, SECONDARY, room])));

  it('needs no answer when the floor and wall radii agree', () => {
    expect(planFor(ROOM).surroundings).toBeNull();
  });

  it('asks when the floor radius differs from the wall radius', () => {
    expect(planFor({ g_radius: 80, w_radius: 100, ceil_height: 150 }).surroundings).toEqual({
      groundPlaneRadius: 80 * INCH,
      wallRadius: 100 * INCH,
      ceilingHeight: 150 * INCH,
    });
  });

  it('asks when there is no floor', () => {
    expect(planFor({ g_radius: 0, w_radius: 100, ceil_height: 150 }).surroundings).toEqual({
      groundPlaneRadius: null,
      wallRadius: 100 * INCH,
      ceilingHeight: 150 * INCH,
    });
  });

  it('reports neither wall nor ceiling when JavaTC drops them both', () => {
    expect(planFor({ g_radius: 100, w_radius: 100, ceil_height: 0 }).surroundings).toEqual({
      groundPlaneRadius: 100 * INCH,
      wallRadius: null,
      ceilingHeight: null,
    });
    expect(planFor({ g_radius: 0, w_radius: 0, ceil_height: 0 }).surroundings).toEqual({
      groundPlaneRadius: null,
      wallRadius: null,
      ceilingHeight: null,
    });
  });
});

describe('answer validation', () => {
  const question = { id: 'disc-1', object: 'disc' as const, description: '', maxThickness: 0.01 };

  it('refuses a zero, negative or non-numeric thickness', () => {
    for (const bad of [0, -0.001, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(thicknessProblem(question, bad)).toMatch(/greater than zero/);
    }
  });

  it('refuses a thickness that would leave the domain', () => {
    expect(thicknessProblem(question, 0.011)).toMatch(/below the floor/);
    expect(thicknessProblem({ ...question, object: 'cylinder' }, 0.011)).toMatch(/past the axis/);
  });

  it('accepts a thickness within range', () => {
    expect(thicknessProblem(question, 0.01)).toBeNull();
    expect(thicknessProblem(question, 1e-6)).toBeNull();
  });

  it('requires a positive domain radius and height', () => {
    expect(domainProblem({ radius: 2, height: 3 })).toBeNull();
    expect(domainProblem({ radius: 0, height: 3 })).not.toBeNull();
    expect(domainProblem({ radius: 2, height: Number.NaN })).not.toBeNull();
  });
});

describe('exportToJavaTc', () => {
  it('exports the default coil exactly, with nothing lost', () => {
    const { document, losses } = exportToJavaTc(defaultCoil(), 'in');
    expect(losses).toEqual([]);
    expect(document.secondary.radius1).toBeCloseTo(2.27, 12);
    expect(document.secondary.wire.kind).toBe('diameter');
    expect(document.primary.conductor).toBe('round');
    expect(document.primary.tankCapacitanceUf).toBeCloseTo(0.0188, 12);
    expect(document.toroids).toHaveLength(1);
    expect(document.toroids[0]!.minorDiameter).toBeCloseTo(6.25, 12);
    expect(document.toroids[0]!.majorDiameter).toBeCloseTo(21, 12);
    expect(document.toroids[0]!.height).toBeCloseTo(48.8, 12);
    expect(document.surroundings.groundPlaneRadius).toBeCloseTo(100, 12);
    expect(document.surroundings.wallRadius).toBeCloseTo(100, 12);
    expect(document.surroundings.ceilingHeight).toBeCloseTo(150, 12);
  });

  it.each(['in', 'cm'] as const)('round-trips the default coil through a %s file', (units) => {
    const original = defaultCoil();
    const doc = parseJavaTc(serializeJavaTc(exportToJavaTc(original, units).document));
    const plan = planJavaTcImport(doc);
    expect(planNeedsReview(plan)).toBe(false);
    const { coil } = importJavaTc(doc, answersFor(plan, 0));

    const flat = (c: Coil) => JSON.parse(JSON.stringify(c)) as unknown;
    const expectClose = (a: unknown, b: unknown, path: string) => {
      if (typeof a === 'number' && typeof b === 'number') {
        expect(a, path).toBeCloseTo(b, 9);
      } else if (Array.isArray(a) && Array.isArray(b)) {
        expect(a.length, path).toBe(b.length);
        a.forEach((x, i) => expectClose(x, b[i], `${path}[${i}]`));
      } else if (a && b && typeof a === 'object' && typeof b === 'object') {
        expect(Object.keys(a).sort(), path).toEqual(Object.keys(b).sort());
        for (const [k, v] of Object.entries(a)) {
          expectClose(v, (b as Record<string, unknown>)[k], `${path}.${k}`);
        }
      } else {
        expect(a, path).toEqual(b);
      }
    };
    expectClose(flat(coil), flat(original), 'coil');
  });

  it('locates a ribbon primary by its bottom edge', () => {
    const coil = defaultCoil();
    coil.primary = {
      ...coil.primary!,
      cross_section: { kind: 'rectangular', width: 0.002, height: 0.03 },
      path: { kind: 'line', start: [0.1, 0.5], end: [0.2, 0.5] },
    };
    const { document, losses } = exportToJavaTc(coil, 'cm');
    expect(losses).toEqual([]);
    expect(document.primary.conductor).toBe('ribbon');
    expect(document.primary.ribbonHeight).toBeCloseTo(3, 12);
    expect(document.primary.ribbonThickness).toBeCloseTo(0.2, 12);
    expect(document.primary.height1).toBeCloseTo(50 - 1.5, 12);
    expect(document.primary.wire).toEqual({ kind: 'diameter', diameter: 0 });
  });

  it('exports on-axis circles and ellipses as spheres and spheroids', () => {
    const coil = defaultCoil();
    coil.toploads = [
      { material: 'aluminum', shape: { kind: 'circle', center: [0, 1.5], radius: 0.1 } },
      {
        material: 'aluminum',
        shape: { kind: 'ellipse', center: [0, 1.8], radius_r: 0.2, radius_z: 0.05 },
      },
    ];
    const { document, losses } = exportToJavaTc(coil, 'cm');
    expect(losses).toEqual([]);
    expect(document.toroids).toEqual([]);
    expect(document.spheres).toHaveLength(2);
    expect(document.spheres[0]).toMatchObject({ connection: 'topload' });
    expect(document.spheres[0]!.horizontalDiameter).toBeCloseTo(20, 12);
    expect(document.spheres[0]!.verticalDiameter).toBeCloseTo(20, 12);
    expect(document.spheres[1]!.horizontalDiameter).toBeCloseTo(40, 12);
    expect(document.spheres[1]!.verticalDiameter).toBeCloseTo(10, 12);
    expect(document.spheres[1]!.height).toBeCloseTo(180, 12);
  });

  it('exports grounds as grounded objects', () => {
    const coil = defaultCoil();
    coil.grounds = [
      { material: 'copper', shape: { kind: 'circle', center: [0.5, 0.2], radius: 0.02 } },
    ];
    const { document } = exportToJavaTc(coil, 'in');
    expect(document.toroids.map((t) => t.connection)).toEqual(['topload', 'ground']);
  });

  it.each([
    [
      'a curved secondary',
      (c: Coil) => {
        c.secondary = {
          ...c.secondary,
          path: { kind: 'arc', start: [0.05, 0.5], mid: [0.08, 0.8], end: [0.05, 1.1] },
        };
      },
      /secondary follows a curved path/,
    ],
    [
      'graded secondary turns',
      (c: Coil) => {
        c.secondary = {
          ...c.secondary,
          turn_fxn: {
            kind: 'graded',
            points: [
              [0, 0],
              [0.5, 300],
              [1, 895],
            ],
          },
        };
      },
      /secondary has a graded turn density/,
    ],
    [
      'a secondary of less than one turn',
      (c: Coil) => {
        c.secondary = { ...c.secondary, turn_fxn: { kind: 'uniform', total_turns: 0.5 } };
      },
      /secondary has less than one turn/,
    ],
  ])('leaves out the whole secondary for %s', (_label, mutate, message) => {
    const coil = defaultCoil();
    mutate(coil);
    const { document, losses } = exportToJavaTc(coil, 'in');
    expect(losses).toEqual([expect.stringMatching(message)]);
    expect(document.secondary).toMatchObject({
      radius1: 0,
      height1: 0,
      radius2: 0,
      height2: 0,
      turns: 0,
      wire: { kind: 'diameter', diameter: 0 },
    });
    // Everything else still exports.
    expect(document.primary.turns).toBeCloseTo(8.438, 12);
    expect(document.toroids).toHaveLength(1);
  });

  it('leaves out the whole primary when its path is curved', () => {
    const coil = defaultCoil();
    coil.primary = {
      ...coil.primary!,
      path: {
        kind: 'spline',
        points: [
          [0.1, 0.5],
          [0.15, 0.52],
          [0.2, 0.6],
        ],
      },
    };
    const { document, losses } = exportToJavaTc(coil, 'in');
    expect(losses).toEqual([expect.stringMatching(/primary follows a curved path/)]);
    expect(document.primary).toMatchObject({
      radius1: 0,
      radius2: 0,
      turns: 0,
      tankCapacitanceUf: 0,
    });
  });

  it('omits shapes JavaTC has no exact form for, naming each', () => {
    const coil = defaultCoil();
    coil.toploads = [
      ...coil.toploads,
      {
        material: 'aluminum',
        shape: {
          kind: 'rectangle',
          vertices: [
            [0, 1],
            [0.2, 1],
            [0.2, 1.01],
            [0, 1.01],
          ],
        },
      },
      {
        material: 'aluminum',
        shape: {
          kind: 'polygon',
          vertices: [
            [0.1, 1],
            [0.2, 1],
            [0.15, 1.2],
          ],
        },
      },
      // A tube wider than its center radius closes its own hole.
      { material: 'aluminum', shape: { kind: 'circle', center: [0.05, 1.4], radius: 0.08 } },
      {
        material: 'aluminum',
        shape: { kind: 'ellipse', center: [0.3, 1.4], radius_r: 0.1, radius_z: 0.05 },
      },
    ];
    const { document, losses } = exportToJavaTc(coil, 'in');
    expect(document.toroids).toHaveLength(1);
    expect(document.spheres).toEqual([]);
    expect(document.discs).toEqual([]);
    expect(losses).toEqual([expect.stringMatching(/^Toploads #2, #3, #4 and #5 have shapes/)]);
  });

  it('explains what JavaTC can hold once, however many roles lose shapes', () => {
    const coil = defaultCoil();
    const triangle: GeometrySchema = {
      kind: 'polygon',
      vertices: [
        [0.1, 1],
        [0.2, 1],
        [0.15, 1.2],
      ],
    };
    coil.toploads = [{ material: 'aluminum', shape: triangle }];
    coil.grounds = [{ material: 'copper', shape: triangle }];
    const { losses } = exportToJavaTc(coil, 'in');
    expect(losses).toHaveLength(2);
    expect(losses[0]).toMatch(/^Topload #1 has a shape .* JavaTC only has toroids/);
    expect(losses[1]).toBe(
      'Ground #1 has a shape JavaTC cannot represent exactly, so it is left out.',
    );
  });

  it('omits objects beyond the number JavaTC holds', () => {
    const coil = defaultCoil();
    coil.toploads = Array.from({ length: 22 }, (_, i) => ({
      material: 'aluminum' as const,
      shape: {
        kind: 'circle' as const,
        center: [0.3, 1 + i * 0.05] as [number, number],
        radius: 0.01,
      },
    }));
    const { document, losses } = exportToJavaTc(coil, 'in');
    expect(document.toroids).toHaveLength(20);
    expect(losses).toEqual([expect.stringMatching(/^Toploads #21 and #22 are left out/)]);
  });

  it('leaves out the surroundings when a wall is not grounded', () => {
    const coil = defaultCoil();
    coil.bc_top = { bc_type: 'neumann', value: 0 };
    const { document, losses } = exportToJavaTc(coil, 'in');
    expect(document.surroundings).toEqual({
      groundPlaneRadius: 0,
      wallRadius: 0,
      ceilingHeight: 0,
    });
    expect(losses).toEqual([expect.stringMatching(/wall that is not grounded/)]);
  });

  it('treats an explicit zero-volt wall as grounded', () => {
    const coil = defaultCoil();
    coil.bc_right = { bc_type: 'dirichlet', value: 0 };
    expect(exportToJavaTc(coil, 'in').losses).toEqual([]);
  });
});
