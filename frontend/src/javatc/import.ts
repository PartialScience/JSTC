/**
 * Building a JSTC coil from a JavaTC document.
 *
 * The aim is that the imported coil is the same physical object JavaTC's
 * inputs describe: every winding, toroid and sphere lands exactly where the
 * JavaTC documentation places it. Three things cannot be carried over as
 * they are, so import is a two-step conversation:
 *
 *   1. `planJavaTcImport` reads the document and reports what the user must
 *      decide (a thickness for each zero-thickness disc and cylinder; the
 *      simulation domain, when JavaTC's surroundings have no JSTC
 *      equivalent) along with warnings about anything that will not be
 *      imported as written.
 *   2. `importJavaTc` builds the coil from the document and those answers.
 *
 * Exactly one value is ever invented: a file with no usable secondary gets
 * JSTC's default one, because a JSTC coil cannot exist without a secondary.
 * The plan says so in a warning.
 */
import type {
  GeometrySchema,
  GroundSchema,
  PrimarySchema,
  SecondarySchema,
  ToploadSchema,
} from '../api/client';
import { blankCoil, newGround, newTopload, type Coil } from '../domain/coil';
import { defaultUnitPrefs, type UnitPrefs } from '../units/units';
import type {
  JavaTcConnection,
  JavaTcCylinder,
  JavaTcDisc,
  JavaTcDocument,
  JavaTcSphere,
  JavaTcToroid,
} from './document';
import {
  MAX_OBJECTS_PER_TYPE,
  METRES_PER_UNIT,
  OBJECT_PRECISION,
  cylinderIsAccepted,
  discIsAccepted,
  expandRingGroup,
  primaryIsAccepted,
  ringGroupIsBuilt,
  roundTo,
  secondaryIsAccepted,
  sphereIsAccepted,
  toroidIsAccepted,
  windingIsAbsent,
  wireDiameterMetres,
} from './rules';

// ---------------------------------------------------------------------------
// The plan: what the user must decide, and what they should know
// ---------------------------------------------------------------------------

/** A zero-thickness JavaTC surface that needs a thickness to become a JSTC
 *  body. The body straddles the original surface: a disc is thickened
 *  equally above and below its height, a cylinder equally inside and outside
 *  its radius. */
export interface ThicknessQuestion {
  /** Key of this question's answer in `JavaTcImportAnswers.thicknesses`. */
  id: string;
  object: 'disc' | 'cylinder';
  /** The object as JavaTC lists it, in the file's units. */
  description: string;
  /** Largest thickness (metres) that keeps the body off the floor (disc) or
   *  off the axis (cylinder). */
  maxThickness: number;
}

/** Asked when JavaTC's surroundings cannot be mapped onto JSTC's domain,
 *  which is one grounded cylinder: a floor, a wall and a ceiling that all
 *  share the domain radius and height. JavaTC's own values (metres; null
 *  where the file has none) are reported for the user to choose from. */
export interface SurroundingsQuestion {
  groundPlaneRadius: number | null;
  wallRadius: number | null;
  ceilingHeight: number | null;
}

export interface JavaTcImportPlan {
  thicknesses: ThicknessQuestion[];
  surroundings: SurroundingsQuestion | null;
  warnings: string[];
}

/** The simulation domain: radius of the wall, height of the ceiling (metres). */
export interface DomainSize {
  radius: number;
  height: number;
}

export interface JavaTcImportAnswers {
  /** Thickness in metres for each `ThicknessQuestion`, by its id. */
  thicknesses: Record<string, number>;
  /** Required exactly when the plan has a surroundings question. */
  domain: DomainSize | null;
}

export interface JavaTcImportResult {
  coil: Coil;
  unitPrefs: UnitPrefs;
}

/** Whether a plan has anything to show the user before importing. */
export function planNeedsReview(plan: JavaTcImportPlan): boolean {
  return plan.thicknesses.length > 0 || plan.surroundings !== null || plan.warnings.length > 0;
}

/**
 * Why `thickness` (metres) cannot be used for a question, or null if it can.
 *
 * Zero is refused because the FEM mesher needs every conductor to enclose
 * area. A boundary-element solver has no such need - it can treat an open
 * surface directly - so once JSTC solves electrostatics with BEM this guard
 * should admit zero, which would then reproduce JavaTC's ideal sheet.
 */
export function thicknessProblem(question: ThicknessQuestion, thickness: number): string | null {
  if (!Number.isFinite(thickness) || thickness <= 0) return 'Enter a thickness greater than zero.';
  if (thickness > question.maxThickness) {
    return question.object === 'disc'
      ? 'Too thick: the disc would reach below the floor.'
      : 'Too thick: the wall would reach past the axis.';
  }
  return null;
}

/** Why a domain size cannot be used, or null if it can. */
export function domainProblem(domain: DomainSize): string | null {
  const positive = (v: number) => Number.isFinite(v) && v > 0;
  return positive(domain.radius) && positive(domain.height)
    ? null
    : 'Enter a radius and a height greater than zero.';
}

// ---------------------------------------------------------------------------
// Resolving the document's objects the way JavaTC's loader does
// ---------------------------------------------------------------------------

interface Numbered<T> {
  /** 1-based position among objects of its type in the file. */
  number: number;
  object: T;
}

interface ResolvedObjects {
  toroids: JavaTcToroid[];
  spheres: JavaTcSphere[];
  discs: Numbered<JavaTcDisc>[];
  cylinders: Numbered<JavaTcCylinder>[];
  warnings: string[];
}

/** A noun in its singular and plural forms, for counted messages. */
type Noun = readonly [singular: string, plural: string];

const counted = (count: number, [singular, plural]: Noun) =>
  `${count} ${count === 1 ? singular : plural}`;
const wasOrWere = (count: number) => (count === 1 ? 'was' : 'were');

/** Keep the objects JavaTC would hold, in file order, and say what was
 *  dropped. Dimensions are rounded as JavaTC rounds them on load. */
function resolveObjects(doc: JavaTcDocument): ResolvedObjects {
  const warnings: string[] = [];
  const round = (v: number) => roundTo(v, OBJECT_PRECISION);

  function keep<T>(all: T[], noun: Noun, accepted: (object: T) => boolean): Numbered<T>[] {
    const numbered = all.map((object, i) => ({ number: i + 1, object }));
    const valid = numbered.filter((n) => accepted(n.object));
    const rejected = numbered.length - valid.length;
    if (rejected > 0) {
      warnings.push(
        `${counted(rejected, noun)} with dimensions JavaTC flags as physically impossible ` +
          `${wasOrWere(rejected)} not imported.`,
      );
    }
    const excess = valid.length - MAX_OBJECTS_PER_TYPE;
    if (excess > 0) {
      warnings.push(
        `JavaTC holds at most ${MAX_OBJECTS_PER_TYPE} ${noun[1]}; ${counted(excess, noun)} ` +
          `beyond that ${wasOrWere(excess)} not imported.`,
      );
    }
    return valid.slice(0, MAX_OBJECTS_PER_TYPE);
  }

  const toroids = keep(
    doc.toroids.map((t) => ({
      ...t,
      minorDiameter: round(t.minorDiameter),
      majorDiameter: round(t.majorDiameter),
      height: round(t.height),
    })),
    ['toroid', 'toroids'],
    toroidIsAccepted,
  ).map((n) => n.object);

  const rings =
    doc.ringGroup && ringGroupIsBuilt(doc.ringGroup)
      ? keep(
          expandRingGroup(doc.ringGroup),
          ['ring of the ring toroid', 'rings of the ring toroid'],
          toroidIsAccepted,
        ).map((n) => n.object)
      : [];

  const spheres = keep(
    doc.spheres.map((s) => ({
      ...s,
      horizontalDiameter: round(s.horizontalDiameter),
      verticalDiameter: round(s.verticalDiameter),
      height: round(s.height),
    })),
    ['sphere', 'spheres'],
    sphereIsAccepted,
  ).map((n) => n.object);

  const discs = keep(
    doc.discs.map((d) => ({
      ...d,
      innerDiameter: round(d.innerDiameter),
      outerDiameter: round(d.outerDiameter),
      height: round(d.height),
    })),
    ['disc', 'discs'],
    discIsAccepted,
  );
  const raisedDiscs = discs.filter((d) => d.object.height > 0);
  const onFloor = discs.length - raisedDiscs.length;
  if (onFloor > 0) {
    warnings.push(
      `${counted(onFloor, ['disc', 'discs'])} at height zero cannot be given a thickness ` +
        `without reaching below the floor and ${wasOrWere(onFloor)} not imported.`,
    );
  }

  const cylinders = keep(
    doc.cylinders.map((c) => ({
      ...c,
      diameter: round(c.diameter),
      bottomHeight: round(c.bottomHeight),
      topHeight: round(c.topHeight),
    })),
    ['cylinder', 'cylinders'],
    cylinderIsAccepted,
  );

  return {
    toroids: [...toroids, ...rings],
    spheres,
    discs: raisedDiscs,
    cylinders,
    warnings,
  };
}

const discId = (number: number) => `disc-${number}`;
const cylinderId = (number: number) => `cylinder-${number}`;

// ---------------------------------------------------------------------------
// Planning
// ---------------------------------------------------------------------------

const DEFAULT_SECONDARY_NOTE =
  'JSTC cannot model a coil without a secondary, so its default secondary was added in its ' +
  'place. Replace it with your own before relying on any result.';

/** A quantity in the file's own units, for messages. */
function inFileUnits(doc: JavaTcDocument, value: number): string {
  return `${Number(value.toPrecision(6))} ${doc.units}`;
}

function surroundingsQuestion(doc: JavaTcDocument): SurroundingsQuestion | null {
  const scale = METRES_PER_UNIT[doc.units];
  const { groundPlaneRadius, wallRadius, ceilingHeight } = doc.surroundings;
  const enclosed = wallRadius > 0 && ceilingHeight > 0;
  if (enclosed && groundPlaneRadius === wallRadius) return null;
  const metresOrNull = (v: number) => (v > 0 ? v * scale : null);
  return {
    groundPlaneRadius: metresOrNull(groundPlaneRadius),
    // JavaTC drops the wall and the ceiling together when either is missing.
    wallRadius: enclosed ? wallRadius * scale : null,
    ceilingHeight: enclosed ? ceilingHeight * scale : null,
  };
}

/** Read a document and report what importing it involves. */
export function planJavaTcImport(doc: JavaTcDocument): JavaTcImportPlan {
  const scale = METRES_PER_UNIT[doc.units];
  const objects = resolveObjects(doc);
  const warnings: string[] = [];

  if (windingIsAbsent(doc.secondary)) {
    warnings.push(`This JavaTC file has no secondary coil. ${DEFAULT_SECONDARY_NOTE}`);
  } else if (!secondaryIsAccepted(doc.secondary)) {
    warnings.push(
      'The secondary in this file has inputs JavaTC itself refuses to run (it needs a real ' +
        `extent, at least one turn and a wire size), so it was not imported. ${DEFAULT_SECONDARY_NOTE}`,
    );
  }
  if (!windingIsAbsent(doc.primary) && !primaryIsAccepted(doc.primary)) {
    warnings.push(
      'The primary in this file has inputs JavaTC itself refuses to run (it needs a real ' +
        'extent, at least one turn and a conductor size), so the coil is imported without a primary.',
    );
  }
  warnings.push(...objects.warnings);
  if (doc.extraCapacitancePf > 0) {
    warnings.push(
      `This file adds ${Number(doc.extraCapacitancePf.toPrecision(6))} pF of external ` +
        'capacitance to the secondary. JSTC has no such input, so it is not imported and the ' +
        'resonant frequency will come out higher than JavaTC reports.',
    );
  }

  const thicknesses: ThicknessQuestion[] = [
    ...objects.discs.map(({ number, object: d }) => ({
      id: discId(number),
      object: 'disc' as const,
      description:
        `Disc ${number}: inner diameter ${inFileUnits(doc, d.innerDiameter)}, outer diameter ` +
        `${inFileUnits(doc, d.outerDiameter)}, at height ${inFileUnits(doc, d.height)}`,
      maxThickness: 2 * d.height * scale,
    })),
    ...objects.cylinders.map(({ number, object: c }) => ({
      id: cylinderId(number),
      object: 'cylinder' as const,
      description:
        `Cylinder ${number}: diameter ${inFileUnits(doc, c.diameter)}, from height ` +
        `${inFileUnits(doc, c.bottomHeight)} to ${inFileUnits(doc, c.topHeight)}`,
      maxThickness: c.diameter * scale,
    })),
  ];

  return { thicknesses, surroundings: surroundingsQuestion(doc), warnings };
}

// ---------------------------------------------------------------------------
// Building the coil
// ---------------------------------------------------------------------------

type Conductor = ToploadSchema | GroundSchema;

/** A conductor of the given shape, with JSTC's default material for its role
 *  (JavaTC's objects carry no material). */
function conductor(connection: JavaTcConnection, shape: GeometrySchema): Conductor {
  const template = connection === 'ground' ? newGround([0, 0], 1) : newTopload([0, 0], 1);
  return { ...template, shape };
}

/** An axis-aligned rectangle from its radial and axial extents. */
function rectangle(rMin: number, rMax: number, zMin: number, zMax: number): GeometrySchema {
  return {
    kind: 'rectangle',
    vertices: [
      [rMin, zMin],
      [rMax, zMin],
      [rMax, zMax],
      [rMin, zMax],
    ],
  };
}

function requireThickness(
  question: ThicknessQuestion | undefined,
  answers: JavaTcImportAnswers,
): number {
  if (!question) throw new Error('JavaTC import: object has no thickness question');
  const thickness = answers.thicknesses[question.id];
  const problem = thickness === undefined ? 'missing' : thicknessProblem(question, thickness);
  if (thickness === undefined || problem) {
    throw new Error(`JavaTC import: unusable thickness for ${question.id} (${problem})`);
  }
  return thickness;
}

/**
 * Build the coil a document describes, given the answers its plan asked for.
 *
 * Throws if an answer the plan requires is missing or fails `thicknessProblem`
 * / `domainProblem`: callers validate answers with those before calling.
 */
export function importJavaTc(
  doc: JavaTcDocument,
  answers: JavaTcImportAnswers,
): JavaTcImportResult {
  const scale = METRES_PER_UNIT[doc.units];
  const m = (value: number) => value * scale;
  const plan = planJavaTcImport(doc);
  const objects = resolveObjects(doc);
  const base = blankCoil();

  // --- windings -----------------------------------------------------------
  const s = doc.secondary;
  const secondary: SecondarySchema = secondaryIsAccepted(s)
    ? {
        material: s.material,
        turn_fxn: { kind: 'uniform', total_turns: s.turns },
        path: {
          kind: 'line',
          start: [m(s.radius1), m(s.height1)],
          end: [m(s.radius2), m(s.height2)],
        },
        wire_dia: wireDiameterMetres(s.wire, doc.units),
      }
    : base.secondary;

  const p = doc.primary;
  let primary: PrimarySchema | null = null;
  if (primaryIsAccepted(p)) {
    const ribbon = p.conductor === 'ribbon';
    // A ribbon's heights locate its bottom edge; JSTC centers a rectangular
    // section on the winding path, half the ribbon's height above that.
    const lift = ribbon ? m(p.ribbonHeight) / 2 : 0;
    primary = {
      material: p.material,
      turn_fxn: { kind: 'uniform', total_turns: p.turns },
      cross_section: ribbon
        ? {
            kind: 'rectangular',
            width: m(p.ribbonThickness),
            height: m(p.ribbonHeight),
          }
        : { kind: 'circular', diameter: wireDiameterMetres(p.wire, doc.units) },
      path: {
        kind: 'line',
        start: [m(p.radius1), m(p.height1) + lift],
        end: [m(p.radius2), m(p.height2) + lift],
      },
      tank_capacitance: Math.max(p.tankCapacitanceUf, 0) * 1e-6,
      lead_length: Math.max(m(p.leadLength), 0),
      lead_dia: Math.max(m(p.leadDiameter), 0),
    };
  }

  // --- objects --------------------------------------------------------------
  const question = new Map(plan.thicknesses.map((q) => [q.id, q]));
  const conductors: { connection: JavaTcConnection; shape: GeometrySchema }[] = [];

  for (const t of objects.toroids) {
    conductors.push({
      connection: t.connection,
      shape: {
        kind: 'circle',
        center: [m(t.majorDiameter - t.minorDiameter) / 2, m(t.height)],
        radius: m(t.minorDiameter) / 2,
      },
    });
  }
  for (const sp of objects.spheres) {
    const center: [number, number] = [0, m(sp.height)];
    conductors.push({
      connection: sp.connection,
      shape:
        sp.horizontalDiameter === sp.verticalDiameter
          ? { kind: 'circle', center, radius: m(sp.horizontalDiameter) / 2 }
          : {
              kind: 'ellipse',
              center,
              radius_r: m(sp.horizontalDiameter) / 2,
              radius_z: m(sp.verticalDiameter) / 2,
            },
    });
  }
  for (const { number, object: d } of objects.discs) {
    const half = requireThickness(question.get(discId(number)), answers) / 2;
    conductors.push({
      connection: d.connection,
      shape: rectangle(
        m(d.innerDiameter) / 2,
        m(d.outerDiameter) / 2,
        m(d.height) - half,
        m(d.height) + half,
      ),
    });
  }
  for (const { number, object: c } of objects.cylinders) {
    const half = requireThickness(question.get(cylinderId(number)), answers) / 2;
    conductors.push({
      connection: c.connection,
      shape: rectangle(
        m(c.diameter) / 2 - half,
        m(c.diameter) / 2 + half,
        m(c.bottomHeight),
        m(c.topHeight),
      ),
    });
  }

  // --- surroundings -----------------------------------------------------------
  let domain: DomainSize;
  if (plan.surroundings === null) {
    domain = {
      radius: m(doc.surroundings.wallRadius),
      height: m(doc.surroundings.ceilingHeight),
    };
  } else {
    if (!answers.domain || domainProblem(answers.domain)) {
      throw new Error('JavaTC import: the plan requires a usable domain size');
    }
    domain = answers.domain;
  }

  const coil: Coil = {
    ...base,
    secondary,
    primary,
    toploads: conductors
      .filter((c) => c.connection === 'topload')
      .map((c) => conductor('topload', c.shape)),
    grounds: conductors
      .filter((c) => c.connection === 'ground')
      .map((c) => conductor('ground', c.shape)),
    r_max: domain.radius,
    z_max: domain.height,
  };

  return {
    coil,
    unitPrefs: {
      ...defaultUnitPrefs(),
      system: doc.units === 'in' ? 'imperial' : 'SI',
    },
  };
}
