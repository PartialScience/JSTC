/**
 * The contents of a JavaTC coil file, as JavaTC itself reads them.
 *
 * This is a faithful, unit-preserving model of the file - every length is in
 * the file's own unit, and each field carries the meaning JavaTC's program
 * gives it (which its file keys often disguise: see `parse.ts` for the key
 * each field comes from). Nothing here knows about JSTC's coil model; the
 * translation in both directions lives in `import.ts` and `export.ts`.
 *
 * Fields of the file that describe JavaTC features JSTC has no counterpart
 * for (ambient temperature, the supply transformer, the spark gaps, the
 * one-shot desired-coupling input) are deliberately absent.
 */

/** The unit every length in a file is expressed in. */
export type JavaTcLengthUnit = 'in' | 'cm';

/** Whether an object is tied to the top of the secondary or to ground. */
export type JavaTcConnection = 'topload' | 'ground';

export type JavaTcMaterial = 'copper' | 'aluminum';

/** A wire size, entered either as an AWG gauge number or as a bare-conductor
 *  diameter in the file's length unit. */
export type JavaTcWire = { kind: 'awg'; gauge: number } | { kind: 'diameter'; diameter: number };

/** A winding wound in a straight line from its grounded end (radius1,
 *  height1) to its high-voltage end (radius2, height2). Heights are measured
 *  from the ground plane. All four dimensions zero means "no such winding". */
export interface JavaTcWinding {
  radius1: number;
  height1: number;
  radius2: number;
  height2: number;
  turns: number;
  wire: JavaTcWire;
  material: JavaTcMaterial;
}

export type JavaTcSecondary = JavaTcWinding;

export interface JavaTcPrimary extends JavaTcWinding {
  /** Round wire (sized by `wire`) or flat ribbon (sized by the two ribbon
   *  fields). For a ribbon, `height1`/`height2` locate its BOTTOM edge. */
  conductor: 'round' | 'ribbon';
  /** Vertical extent of the ribbon. */
  ribbonHeight: number;
  /** Radial extent of the ribbon. */
  ribbonThickness: number;
  /** Tank capacitance in microfarads. */
  tankCapacitanceUf: number;
  leadLength: number;
  leadDiameter: number;
}

/** A toroid: `minorDiameter` is the tube's diameter, `majorDiameter` the
 *  overall outside diameter, `height` the height of the tube's center. */
export interface JavaTcToroid {
  minorDiameter: number;
  majorDiameter: number;
  height: number;
  connection: JavaTcConnection;
}

/** A sphere or spheroid centered on the axis at `height`. */
export interface JavaTcSphere {
  horizontalDiameter: number;
  verticalDiameter: number;
  height: number;
  connection: JavaTcConnection;
}

/** A zero-thickness annular disc at `height`. */
export interface JavaTcDisc {
  innerDiameter: number;
  outerDiameter: number;
  height: number;
  connection: JavaTcConnection;
}

/** A zero-thickness open cylinder between two heights. */
export interface JavaTcCylinder {
  diameter: number;
  bottomHeight: number;
  topHeight: number;
  connection: JavaTcConnection;
}

/** JavaTC 3D's "ring toroid": a cage of `ringCount` thin rings, each of tube
 *  diameter `ringDiameter`, spaced around a circle of diameter
 *  `groupMinorDiameter` whose own overall outside diameter is
 *  `groupMajorDiameter`. JavaTC expands the group into individual toroids
 *  when it loads the file (see `expandRingGroup`). */
export interface JavaTcRingGroup {
  ringDiameter: number;
  groupMajorDiameter: number;
  groupMinorDiameter: number;
  ringCount: number;
  startAngleDeg: number;
  endAngleDeg: number;
  height: number;
  connection: JavaTcConnection;
}

/** The grounded surfaces around the coil. A zero disables the surface; JavaTC
 *  additionally drops BOTH the wall and the ceiling when either of
 *  `wallRadius` / `ceilingHeight` is zero. */
export interface JavaTcSurroundings {
  /** Radius of the grounded floor disc at height zero. */
  groundPlaneRadius: number;
  /** Radius of the grounded wall, and of the ceiling disc. */
  wallRadius: number;
  /** Height of the ceiling disc, and of the wall. */
  ceilingHeight: number;
}

export interface JavaTcDocument {
  units: JavaTcLengthUnit;
  surroundings: JavaTcSurroundings;
  secondary: JavaTcSecondary;
  primary: JavaTcPrimary;
  toroids: JavaTcToroid[];
  spheres: JavaTcSphere[];
  discs: JavaTcDisc[];
  cylinders: JavaTcCylinder[];
  /** JavaTC 3D only; null when the file has no ring toroid. */
  ringGroup: JavaTcRingGroup | null;
  /** JavaTC 3D only: lumped capacitance added to the secondary, picofarads. */
  extraCapacitancePf: number;
}

const NO_WINDING: JavaTcWinding = {
  radius1: 0,
  height1: 0,
  radius2: 0,
  height2: 0,
  turns: 0,
  wire: { kind: 'diameter', diameter: 0 },
  material: 'copper',
};

/** The document of an empty file: no windings, objects or surroundings. */
export function emptyJavaTcDocument(units: JavaTcLengthUnit): JavaTcDocument {
  return {
    units,
    surroundings: { groundPlaneRadius: 0, wallRadius: 0, ceilingHeight: 0 },
    secondary: { ...NO_WINDING },
    primary: {
      ...NO_WINDING,
      conductor: 'round',
      ribbonHeight: 0,
      ribbonThickness: 0,
      tankCapacitanceUf: 0,
      leadLength: 0,
      leadDiameter: 0,
    },
    toroids: [],
    spheres: [],
    discs: [],
    cylinders: [],
    ringGroup: null,
    extraCapacitancePf: 0,
  };
}
