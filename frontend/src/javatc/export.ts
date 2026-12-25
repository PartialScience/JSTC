/**
 * Describing a JSTC coil as a JavaTC document.
 *
 * JSTC models more than JavaTC can express, so export follows one rule with
 * no exceptions: a part of the coil is written only when JavaTC can represent
 * it EXACTLY; otherwise it is left out (a winding or the surroundings as
 * zeros, which JavaTC reads as "not entered"; an object by omission) and
 * named in the returned list of losses. Nothing is ever approximated.
 * ("Exactly" is to JavaTC's own precision: it keeps object dimensions to
 * four decimals of the file's unit.)
 *
 * What maps exactly:
 *   - a winding on a straight path with a uniform turn density;
 *   - a round or rectangular (ribbon) primary conductor;
 *   - a circle off the axis whose tube leaves a hole (a toroid);
 *   - a circle or ellipse centered on the axis (a sphere or spheroid);
 *   - a domain whose three walls are all grounded.
 */
import type { BoundaryConditionSchema, GeometrySchema } from '../api/client';
import type { Coil } from '../domain/coil';
import {
  emptyJavaTcDocument,
  type JavaTcConnection,
  type JavaTcDocument,
  type JavaTcLengthUnit,
  type JavaTcWinding,
} from './document';
import {
  MAX_OBJECTS_PER_TYPE,
  METRES_PER_UNIT,
  primaryIsAccepted,
  secondaryIsAccepted,
  toroidIsAccepted,
} from './rules';

export interface JavaTcExport {
  document: JavaTcDocument;
  /** One sentence per part of the coil the document does not carry. Empty
   *  when the export is exact. */
  losses: string[];
}

type Winding = Coil['secondary'] | NonNullable<Coil['primary']>;

/** Why JavaTC cannot represent a winding's layout, or null if it can. */
function windingObstacle(winding: Winding): string | null {
  if (winding.path.kind !== 'line') return 'follows a curved path';
  if (winding.turn_fxn.kind !== 'uniform') return 'has a graded turn density';
  if (winding.turn_fxn.total_turns < 1) return 'has less than one turn';
  return null;
}

/** JSTC's default boundary is a grounded wall; a wall is grounded when it is
 *  that default or an explicit zero-volt Dirichlet condition. */
function isGrounded(bc: BoundaryConditionSchema | null | undefined): boolean {
  if (bc == null) return true;
  return (bc.bc_type ?? 'dirichlet') === 'dirichlet' && (bc.value ?? 0) === 0;
}

/** Sentence fragments for a list of 1-based positions: "#2", "#1 and #3". */
function listPositions(positions: number[]): string {
  const labels = positions.map((p) => `#${p}`);
  if (labels.length <= 1) return labels.join('');
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}

const REPRESENTABLE_SHAPES =
  'JavaTC only has toroids with an open center and spheres or spheroids centered on the axis.';

/** Describe a coil as a JavaTC document in the given length unit. */
export function exportToJavaTc(coil: Coil, units: JavaTcLengthUnit): JavaTcExport {
  const scale = METRES_PER_UNIT[units];
  const u = (metres: number) => metres / scale;
  const document = emptyJavaTcDocument(units);
  const losses: string[] = [];

  // --- secondary ------------------------------------------------------------
  const sec = coil.secondary;
  const secObstacle = windingObstacle(sec);
  if (sec.path.kind === 'line' && sec.turn_fxn.kind === 'uniform' && secObstacle === null) {
    const candidate: JavaTcWinding = {
      radius1: u(sec.path.start[0]),
      height1: u(sec.path.start[1]),
      radius2: u(sec.path.end[0]),
      height2: u(sec.path.end[1]),
      turns: sec.turn_fxn.total_turns,
      wire: { kind: 'diameter', diameter: u(sec.wire_dia) },
      material: sec.material ?? 'copper',
    };
    if (secondaryIsAccepted(candidate)) document.secondary = candidate;
    else losses.push('The secondary has a geometry JavaTC refuses to run, so it is left out.');
  } else {
    losses.push(`The secondary ${secObstacle}, which JavaTC cannot represent, so it is left out.`);
  }

  // --- primary ----------------------------------------------------------------
  const prim = coil.primary;
  if (prim) {
    const obstacle = windingObstacle(prim);
    if (prim.path.kind === 'line' && prim.turn_fxn.kind === 'uniform' && obstacle === null) {
      const section = prim.cross_section;
      // JavaTC locates a ribbon by its bottom edge; JSTC by its center.
      const drop = section.kind === 'rectangular' ? section.height / 2 : 0;
      const candidate: JavaTcDocument['primary'] = {
        radius1: u(prim.path.start[0]),
        height1: u(prim.path.start[1] - drop),
        radius2: u(prim.path.end[0]),
        height2: u(prim.path.end[1] - drop),
        turns: prim.turn_fxn.total_turns,
        wire: {
          kind: 'diameter',
          diameter: section.kind === 'circular' ? u(section.diameter) : 0,
        },
        material: prim.material ?? 'copper',
        conductor: section.kind === 'rectangular' ? 'ribbon' : 'round',
        ribbonHeight: section.kind === 'rectangular' ? u(section.height) : 0,
        ribbonThickness: section.kind === 'rectangular' ? u(section.width) : 0,
        tankCapacitanceUf: (prim.tank_capacitance ?? 0) * 1e6,
        leadLength: u(prim.lead_length ?? 0),
        leadDiameter: u(prim.lead_dia ?? 0),
      };
      if (primaryIsAccepted(candidate)) document.primary = candidate;
      else losses.push('The primary has a geometry JavaTC refuses to run, so it is left out.');
    } else {
      losses.push(`The primary ${obstacle}, which JavaTC cannot represent, so it is left out.`);
    }
  }

  // --- toploads and grounds -------------------------------------------------
  let shapesExplained = false;
  const exportConductors = (
    conductors: { shape: GeometrySchema }[],
    connection: JavaTcConnection,
    role: string,
  ) => {
    const unrepresentable: number[] = [];
    const overLimit: number[] = [];
    conductors.forEach(({ shape }, i) => {
      const position = i + 1;
      if (shape.kind === 'circle' && shape.center[0] > 0) {
        const toroid = {
          minorDiameter: u(2 * shape.radius),
          majorDiameter: u(2 * (shape.center[0] + shape.radius)),
          height: u(shape.center[1]),
          connection,
        };
        if (!toroidIsAccepted(toroid)) unrepresentable.push(position);
        else if (document.toroids.length >= MAX_OBJECTS_PER_TYPE) overLimit.push(position);
        else document.toroids.push(toroid);
        return;
      }
      const onAxis = (shape.kind === 'circle' || shape.kind === 'ellipse') && shape.center[0] === 0;
      if (onAxis && shape.center[1] >= 0) {
        const [radiusR, radiusZ] =
          shape.kind === 'circle' ? [shape.radius, shape.radius] : [shape.radius_r, shape.radius_z];
        if (document.spheres.length >= MAX_OBJECTS_PER_TYPE) overLimit.push(position);
        else {
          document.spheres.push({
            horizontalDiameter: u(2 * radiusR),
            verticalDiameter: u(2 * radiusZ),
            height: u(shape.center[1]),
            connection,
          });
        }
        return;
      }
      unrepresentable.push(position);
    });
    if (unrepresentable.length > 0) {
      const many = unrepresentable.length > 1;
      const loss =
        `${role}${many ? 's' : ''} ${listPositions(unrepresentable)} ` +
        `${many ? 'have shapes' : 'has a shape'} JavaTC cannot represent exactly, so ` +
        `${many ? 'they are' : 'it is'} left out.`;
      // Say what JavaTC does have once, on the first such loss.
      losses.push(shapesExplained ? loss : `${loss} ${REPRESENTABLE_SHAPES}`);
      shapesExplained = true;
    }
    if (overLimit.length > 0) {
      const many = overLimit.length > 1;
      losses.push(
        `${role}${many ? 's' : ''} ${listPositions(overLimit)} ${many ? 'are' : 'is'} left out: ` +
          `JavaTC holds at most ${MAX_OBJECTS_PER_TYPE} objects of each kind.`,
      );
    }
  };
  exportConductors(coil.toploads, 'topload', 'Topload');
  exportConductors(coil.grounds, 'ground', 'Ground');

  // --- surroundings -----------------------------------------------------------
  if ([coil.bc_bottom, coil.bc_right, coil.bc_top].every(isGrounded)) {
    document.surroundings = {
      groundPlaneRadius: u(coil.r_max),
      wallRadius: u(coil.r_max),
      ceilingHeight: u(coil.z_max),
    };
  } else {
    losses.push(
      'The domain has a wall that is not grounded. JavaTC only has grounded surroundings, so ' +
        'the ground plane, wall and ceiling are left out.',
    );
  }

  return { document, losses };
}
