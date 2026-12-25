/**
 * JavaTC's own rules: the constants and acceptance tests its program applies
 * to the contents of a file. Import uses them to reproduce what JavaTC would
 * build from a file; export uses them to decide what JavaTC could load back.
 *
 * Each rule is transcribed from the JavaTC 13.6 / JavaTC 3D 1.8 sources and
 * names the routine it comes from.
 */
import type {
  JavaTcCylinder,
  JavaTcDisc,
  JavaTcLengthUnit,
  JavaTcPrimary,
  JavaTcRingGroup,
  JavaTcSphere,
  JavaTcToroid,
  JavaTcWinding,
  JavaTcWire,
} from './document';

/** Metres per file length unit (`ToMeters`). */
export const METRES_PER_UNIT: Record<JavaTcLengthUnit, number> = {
  in: 0.0254,
  cm: 0.01,
};

/** Objects of each type the program holds; its loader ignores the rest. */
export const MAX_OBJECTS_PER_TYPE = 20;

/** The ambient temperature JSTC's material model is fixed at, in the two
 *  scales a file can state it in (68 F = 20 C). */
export const AMBIENT_TEMPERATURE = { fahrenheit: 68, celsius: 20 };

/** Decimal places (as a multiplier) JavaTC rounds object dimensions to when
 *  it loads them. */
export const OBJECT_PRECISION = 10000;

/** Decimal places (as a multiplier) JavaTC rounds each ring of a ring toroid
 *  to when it expands the group. */
const RING_PRECISION = 1000;

/** JavaTC's rounding (`format`): to the nearest 1/precision. */
export function roundTo(value: number, precision: number): number {
  return Math.round(value * precision) / precision;
}

/** Bare conductor diameter of an AWG gauge, in metres (`wd_awg`). */
export function awgDiameterMetres(gauge: number): number {
  return 0.007348 / 1.122932 ** (gauge - 1);
}

/** A wire's bare diameter in metres. */
export function wireDiameterMetres(wire: JavaTcWire, units: JavaTcLengthUnit): number {
  return wire.kind === 'awg'
    ? awgDiameterMetres(wire.gauge)
    : wire.diameter * METRES_PER_UNIT[units];
}

/** JavaTC treats a winding whose four dimensions are all zero as absent
 *  (`Val_1`). */
export function windingIsAbsent(w: JavaTcWinding): boolean {
  return w.radius1 === 0 && w.radius2 === 0 && w.height1 === 0 && w.height2 === 0;
}

/** The geometry and turn-count tests JavaTC applies to either winding
 *  (`Val_2` / `Val_3`): it must have extent, sit off the axis at one end at
 *  least, and have a whole turn or more. */
function windingShapeIsAccepted(w: JavaTcWinding): boolean {
  const values = [w.radius1, w.radius2, w.height1, w.height2, w.turns];
  if (!values.every(Number.isFinite)) return false;
  const hasExtent = w.radius1 !== w.radius2 || w.height1 !== w.height2;
  const offAxis = w.radius1 !== 0 || w.radius2 !== 0;
  return hasExtent && offAxis && w.turns >= 1;
}

function wireIsAccepted(wire: JavaTcWire): boolean {
  const size = wire.kind === 'awg' ? wire.gauge : wire.diameter;
  return Number.isFinite(size) && size > 0;
}

/** Would JavaTC run with this secondary (`Val_2`)? */
export function secondaryIsAccepted(s: JavaTcWinding): boolean {
  return !windingIsAbsent(s) && windingShapeIsAccepted(s) && wireIsAccepted(s.wire);
}

/** Would JavaTC run with this primary (`Val_3`)? */
export function primaryIsAccepted(p: JavaTcPrimary): boolean {
  if (windingIsAbsent(p) || !windingShapeIsAccepted(p)) return false;
  return p.conductor === 'ribbon'
    ? p.ribbonHeight > 0 && p.ribbonThickness > 0
    : wireIsAccepted(p.wire);
}

/** `add_toroid` refuses a toroid whose tube would close its own hole. */
export function toroidIsAccepted(t: JavaTcToroid): boolean {
  return (
    t.height >= 0 &&
    t.minorDiameter !== 0 &&
    t.majorDiameter > 0 &&
    t.minorDiameter * 2 < t.majorDiameter
  );
}

/** The inputs `install_sphere` does not flag as physically impossible. */
export function sphereIsAccepted(s: JavaTcSphere): boolean {
  return s.horizontalDiameter > 0 && s.verticalDiameter > 0 && s.height >= 0;
}

/** The inputs `install_disc` does not flag as physically impossible. */
export function discIsAccepted(d: JavaTcDisc): boolean {
  return (
    d.height >= 0 &&
    d.innerDiameter >= 0 &&
    d.outerDiameter > 0 &&
    d.outerDiameter > d.innerDiameter
  );
}

/** The inputs `install_cylinder` does not flag as physically impossible. */
export function cylinderIsAccepted(c: JavaTcCylinder): boolean {
  return c.diameter > 0 && c.bottomHeight >= 0 && c.topHeight > c.bottomHeight;
}

/** JavaTC 3D's loader only builds a ring toroid when all five of these are
 *  positive. */
export function ringGroupIsBuilt(g: JavaTcRingGroup): boolean {
  return (
    g.ringDiameter > 0 &&
    g.groupMajorDiameter > 0 &&
    g.groupMinorDiameter > 0 &&
    g.ringCount > 0 &&
    g.height > 0
  );
}

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * The toroids JavaTC 3D builds from a ring group (`RingToroid`), one per
 * ring, before its usual toroid acceptance test.
 *
 * The rings are spaced by equal angle steps strictly between the start and
 * end angles. Two properties of the program's arithmetic are reproduced as
 * they are, because they decide where it places each ring:
 *
 *  - The point it computes on the group circle is used as the ring's OUTSIDE
 *    diameter, while the height it computes is the ring's center height.
 *  - The diameter is evaluated at an angle counted back from the end angle
 *    and the height at an angle counted forward from the start angle. The
 *    two coincide only when the angles are symmetric about 180 degrees (as
 *    its 90-to-270 default is).
 *
 * Each diameter and height is rounded to three decimals, as the program does.
 */
export function expandRingGroup(g: JavaTcRingGroup): JavaTcToroid[] {
  const step = (g.endAngleDeg - g.startAngleDeg) / (g.ringCount + 1);
  const lastAngle = step * Math.trunc(g.ringCount + 1) + g.startAngleDeg;
  const groupRadius = g.groupMinorDiameter / 2;
  const groupCenterRadius = g.groupMajorDiameter / 2 - groupRadius;

  const rings: JavaTcToroid[] = [];
  for (let n = 0; n < g.ringCount; n++) {
    const fromEnd = lastAngle - (n + 1) * step;
    const fromStart = g.startAngleDeg + (n + 1) * step;
    rings.push({
      minorDiameter: g.ringDiameter,
      majorDiameter: roundTo(
        (groupRadius * Math.cos(radians(180 - fromEnd)) + groupCenterRadius) * 2,
        RING_PRECISION,
      ),
      height: roundTo(groupRadius * Math.sin(radians(180 - fromStart)) + g.height, RING_PRECISION),
      connection: g.connection,
    });
  }
  return rings;
}
