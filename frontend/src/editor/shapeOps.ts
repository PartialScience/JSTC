/**
 * Pure operations on conductor shapes: per-vertex edits and type
 * conversions, honoring the schema invariants (a rectangle has exactly 4
 * vertices; a polygon has >= 3). Adding a vertex to a rectangle promotes it
 * to a polygon; deleting one does too. Framework-free and unit-tested.
 *
 * Shapes come in two families: CENTERED shapes (circle, ellipse), defined by
 * a center and semi-axes, and VERTEX shapes (rectangle, polygon), defined by
 * their corners. Code that branches on a shape branches on the family.
 */
import type { GeometrySchema } from '../api/client';
import type { Point } from '../domain/coil';

export type ShapeKind = GeometrySchema['kind'];
type CircleShape = Extract<GeometrySchema, { kind: 'circle' }>;
type EllipseShape = Extract<GeometrySchema, { kind: 'ellipse' }>;
type RectShape = Extract<GeometrySchema, { kind: 'rectangle' }>;
type PolyShape = Extract<GeometrySchema, { kind: 'polygon' }>;
export type CenteredShape = CircleShape | EllipseShape;
export type VertexShape = RectShape | PolyShape;

/** Every shape kind, in the order menus list them. */
export const SHAPE_KINDS: readonly ShapeKind[] = ['circle', 'ellipse', 'rectangle', 'polygon'];

/** Smallest semi-axis a conversion or handle drag may produce (metres). */
export const MIN_SEMI_AXIS = 1e-6;

export function isCenteredShape(shape: GeometrySchema): shape is CenteredShape {
  return shape.kind === 'circle' || shape.kind === 'ellipse';
}

/** A centered shape's [radial, axial] semi-axes (equal for a circle). */
export function semiAxes(shape: CenteredShape): [number, number] {
  return shape.kind === 'circle'
    ? [shape.radius, shape.radius]
    : [shape.radius_r, shape.radius_z];
}

function bbox(verts: Point[]) {
  const xs = verts.map((v) => v[0]);
  const zs = verts.map((v) => v[1]);
  return {
    xMin: Math.min(...xs),
    xMax: Math.max(...xs),
    zMin: Math.min(...zs),
    zMax: Math.max(...zs),
  };
}

function centroid(verts: Point[]): Point {
  const n = verts.length || 1;
  return [
    verts.reduce((a, v) => a + v[0], 0) / n,
    verts.reduce((a, v) => a + v[1], 0) / n,
  ];
}

/** The editable vertices of a shape (empty for a centered shape, which
 *  uses center and radius handles instead). */
export function shapeVertices(shape: GeometrySchema): Point[] {
  return isCenteredShape(shape) ? [] : shape.vertices.map((v) => [v[0], v[1]]);
}

/** Smallest semi-axis a radius-handle drag may produce (metres), so a shape
 *  cannot be dragged shut. */
const MIN_DRAGGED_SEMI_AXIS = 1e-4;

/** A draggable handle that resizes a centered shape. */
export interface RadiusHandle {
  /** Stable identifier, unique within the shape. */
  id: 'radius' | 'radius-r' | 'radius-z';
  /** Where the handle sits (world coordinates). */
  world: Point;
  /** The shape after dragging this handle to `p`. */
  resize: (p: Point) => GeometrySchema;
}

/** The resize handles of a shape: one for a circle (its radius), one per
 *  semi-axis for an ellipse, none for a vertex shape. */
export function radiusHandles(shape: GeometrySchema): RadiusHandle[] {
  if (shape.kind === 'circle') {
    const [cr, cz] = shape.center;
    return [
      {
        id: 'radius',
        world: [cr + shape.radius, cz],
        resize: (p) => ({
          ...shape,
          radius: Math.max(Math.hypot(p[0] - cr, p[1] - cz), MIN_DRAGGED_SEMI_AXIS),
        }),
      },
    ];
  }
  if (shape.kind === 'ellipse') {
    const [cr, cz] = shape.center;
    return [
      {
        id: 'radius-r',
        world: [cr + shape.radius_r, cz],
        resize: (p) => ({
          ...shape,
          radius_r: Math.max(Math.abs(p[0] - cr), MIN_DRAGGED_SEMI_AXIS),
        }),
      },
      {
        id: 'radius-z',
        world: [cr, cz + shape.radius_z],
        resize: (p) => ({
          ...shape,
          radius_z: Math.max(Math.abs(p[1] - cz), MIN_DRAGGED_SEMI_AXIS),
        }),
      },
    ];
  }
  return [];
}

/** Replace vertex `index`. Kind is preserved (rectangle stays a rectangle). */
export function moveVertex(
  shape: GeometrySchema,
  index: number,
  p: Point,
): GeometrySchema {
  if (isCenteredShape(shape)) return shape;
  const vertices = shape.vertices.map((v, i) => (i === index ? p : ([v[0], v[1]] as Point)));
  return { ...shape, vertices };
}

/** Insert a vertex at the nearest edge to `p`. A rectangle becomes a polygon
 *  (it would otherwise exceed 4 vertices). */
export function insertVertex(shape: GeometrySchema, p: Point): GeometrySchema {
  if (isCenteredShape(shape)) return shape;
  const verts = shape.vertices.map((v) => [v[0], v[1]] as Point);
  const n = verts.length;

  // Nearest edge by point-to-segment distance.
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < n; i++) {
    const a = verts[i]!;
    const b = verts[(i + 1) % n]!;
    const d = segmentDistance(p, a, b);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  const vertices = [...verts.slice(0, best + 1), p, ...verts.slice(best + 1)];
  return { kind: 'polygon', vertices };
}

/** Delete vertex `index`. Returns null if the shape would drop below 3
 *  vertices. A rectangle becomes a polygon. */
export function deleteVertex(shape: GeometrySchema, index: number): GeometrySchema | null {
  if (isCenteredShape(shape)) return null;
  if (shape.vertices.length <= 3) return null;
  const vertices = shape.vertices
    .filter((_, i) => i !== index)
    .map((v) => [v[0], v[1]] as Point);
  return { kind: 'polygon', vertices };
}

/** Translate a shape by (dx, dz), keeping its kind. Used to offset a pasted
 *  copy so it doesn't land exactly on top of the original. */
export function translateShape(shape: GeometrySchema, dx: number, dz: number): GeometrySchema {
  if (isCenteredShape(shape)) {
    return { ...shape, center: [shape.center[0] + dx, shape.center[1] + dz] };
  }
  return {
    ...shape,
    vertices: shape.vertices.map((v) => [v[0] + dx, v[1] + dz] as Point),
  };
}

/** Vertices of the regular-angle polygon inscribed in a centered shape. */
function inscribedPolygon(shape: CenteredShape, segments: number): Point[] {
  const [cr, cz] = shape.center;
  const [rr, rz] = semiAxes(shape);
  return Array.from({ length: segments }, (_, i) => {
    const a = (2 * Math.PI * i) / segments;
    return [cr + rr * Math.cos(a), cz + rz * Math.sin(a)] as Point;
  });
}

/** The corners of an axis-aligned box, counter-clockwise from bottom-left. */
function boxCorners(xMin: number, xMax: number, zMin: number, zMax: number): Point[] {
  return [
    [xMin, zMin],
    [xMax, zMin],
    [xMax, zMax],
    [xMin, zMax],
  ];
}

/** The center and [radial, axial] half-extents of a shape's bounding box. */
function boundingExtents(shape: GeometrySchema): { center: Point; half: [number, number] } {
  if (isCenteredShape(shape)) {
    return { center: [shape.center[0], shape.center[1]], half: semiAxes(shape) };
  }
  const verts = shape.vertices.map((v) => [v[0], v[1]] as Point);
  const b = bbox(verts);
  return {
    center: centroid(verts),
    half: [(b.xMax - b.xMin) / 2, (b.zMax - b.zMin) / 2],
  };
}

/** Convert a shape to another kind, choosing a sensible geometry: centered
 *  targets take the source's bounding half-extents (a circle the larger of
 *  the two), a rectangle its bounding box, and a polygon its outline. */
export function convertShape(shape: GeometrySchema, kind: ShapeKind): GeometrySchema {
  if (shape.kind === kind) return shape;

  switch (kind) {
    case 'circle': {
      const { center, half } = boundingExtents(shape);
      const radius = Math.max(half[0], half[1], MIN_SEMI_AXIS);
      return { kind: 'circle', center, radius } satisfies CircleShape;
    }
    case 'ellipse': {
      const { center, half } = boundingExtents(shape);
      return {
        kind: 'ellipse',
        center,
        radius_r: Math.max(half[0], MIN_SEMI_AXIS),
        radius_z: Math.max(half[1], MIN_SEMI_AXIS),
      } satisfies EllipseShape;
    }
    case 'rectangle': {
      if (isCenteredShape(shape)) {
        const [cr, cz] = shape.center;
        const [rr, rz] = semiAxes(shape);
        return {
          kind: 'rectangle',
          vertices: boxCorners(cr - rr, cr + rr, cz - rz, cz + rz),
        } satisfies RectShape;
      }
      const b = bbox(shape.vertices.map((v) => [v[0], v[1]] as Point));
      return {
        kind: 'rectangle',
        vertices: boxCorners(b.xMin, b.xMax, b.zMin, b.zMax),
      } satisfies RectShape;
    }
    case 'polygon':
      return {
        kind: 'polygon',
        vertices: isCenteredShape(shape)
          ? inscribedPolygon(shape, 16)
          : shape.vertices.map((v) => [v[0], v[1]] as Point),
      } satisfies PolyShape;
  }
}

function segmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const lenSq = dx * dx + dz * dz;
  if (lenSq === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dz));
}
