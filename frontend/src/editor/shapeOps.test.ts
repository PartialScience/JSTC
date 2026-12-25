import { describe, expect, it } from 'vitest';

import type { GeometrySchema } from '../api/client';
import {
  convertShape,
  deleteVertex,
  insertVertex,
  isCenteredShape,
  moveVertex,
  radiusHandles,
  semiAxes,
  shapeVertices,
  translateShape,
} from './shapeOps';

const rect: GeometrySchema = {
  kind: 'rectangle',
  vertices: [
    [0, 0],
    [4, 0],
    [4, 2],
    [0, 2],
  ],
};
const circle: GeometrySchema = { kind: 'circle', center: [5, 5], radius: 3 };
const ellipse: GeometrySchema = { kind: 'ellipse', center: [5, 5], radius_r: 3, radius_z: 1 };

describe('shapeVertices', () => {
  it('is empty for a circle, the vertices otherwise', () => {
    expect(shapeVertices(circle)).toEqual([]);
    expect(shapeVertices(ellipse)).toEqual([]);
    expect(shapeVertices(rect)).toHaveLength(4);
  });
});

describe('moveVertex', () => {
  it('replaces one vertex, keeping the kind', () => {
    const out = moveVertex(rect, 2, [9, 9]);
    expect(out.kind).toBe('rectangle');
    if (!isCenteredShape(out)) expect(out.vertices[2]).toEqual([9, 9]);
  });
});

describe('insertVertex', () => {
  it('promotes a rectangle to a polygon with the new vertex on the nearest edge', () => {
    // A point just outside the bottom edge -> inserted between v0 and v1.
    const out = insertVertex(rect, [2, -0.1]);
    expect(out.kind).toBe('polygon');
    if (!isCenteredShape(out)) {
      expect(out.vertices).toHaveLength(5);
      expect(out.vertices[1]).toEqual([2, -0.1]);
    }
  });
});

describe('deleteVertex', () => {
  it('drops a vertex and demotes a rectangle to a triangle polygon', () => {
    const out = deleteVertex(rect, 0);
    expect(out?.kind).toBe('polygon');
    if (out && !isCenteredShape(out)) expect(out.vertices).toHaveLength(3);
  });

  it('refuses to go below 3 vertices', () => {
    const tri: GeometrySchema = { kind: 'polygon', vertices: [[0, 0], [1, 0], [0, 1]] };
    expect(deleteVertex(tri, 0)).toBeNull();
  });

  it('returns null for a circle', () => {
    expect(deleteVertex(circle, 0)).toBeNull();
  });
});

describe('translateShape', () => {
  it('offsets a circle center, keeping the kind and radius', () => {
    const out = translateShape(circle, 2, -3);
    expect(out.kind).toBe('circle');
    if (out.kind === 'circle') {
      expect(out.center).toEqual([7, 2]);
      expect(out.radius).toBe(3);
    }
  });

  it('offsets an ellipse center, keeping its semi-axes', () => {
    expect(translateShape(ellipse, 1, -2)).toEqual({ ...ellipse, center: [6, 3] });
  });

  it('offsets every vertex of a rectangle/polygon', () => {
    const out = translateShape(rect, 1, 1);
    expect(out.kind).toBe('rectangle');
    if (!isCenteredShape(out)) {
      expect(out.vertices).toEqual([
        [1, 1],
        [5, 1],
        [5, 3],
        [1, 3],
      ]);
    }
  });
});

describe('convertShape', () => {
  it('circle -> rectangle is the bounding square', () => {
    const out = convertShape(circle, 'rectangle');
    expect(out.kind).toBe('rectangle');
    if (!isCenteredShape(out)) {
      expect(out.vertices).toHaveLength(4);
      expect(out.vertices).toContainEqual([2, 2]); // center 5,5 minus radius 3
      expect(out.vertices).toContainEqual([8, 8]);
    }
  });

  it('circle -> polygon samples the circle', () => {
    const out = convertShape(circle, 'polygon');
    expect(out.kind).toBe('polygon');
    if (!isCenteredShape(out)) {
      for (const v of out.vertices) {
        expect(Math.hypot(v[0] - 5, v[1] - 5)).toBeCloseTo(3, 6);
      }
    }
  });

  it('rectangle -> circle centers on the centroid', () => {
    const out = convertShape(rect, 'circle');
    expect(out.kind).toBe('circle');
    if (out.kind === 'circle') {
      expect(out.center).toEqual([2, 1]);
      expect(out.radius).toBeCloseTo(2, 6); // half the 4-wide bbox
    }
  });

  it('polygon -> rectangle collapses to the bounding box (4 vertices)', () => {
    const poly: GeometrySchema = {
      kind: 'polygon',
      vertices: [[0, 0], [3, 1], [2, 4], [-1, 2]],
    };
    const out = convertShape(poly, 'rectangle');
    expect(out.kind).toBe('rectangle');
    if (!isCenteredShape(out)) expect(out.vertices).toHaveLength(4);
  });

  it('is a no-op when the kind is unchanged', () => {
    expect(convertShape(rect, 'rectangle')).toBe(rect);
    expect(convertShape(ellipse, 'ellipse')).toBe(ellipse);
  });

  it('circle -> ellipse keeps the center with both semi-axes at the radius', () => {
    expect(convertShape(circle, 'ellipse')).toEqual({
      kind: 'ellipse',
      center: [5, 5],
      radius_r: 3,
      radius_z: 3,
    });
  });

  it('ellipse -> circle takes the larger semi-axis', () => {
    expect(convertShape(ellipse, 'circle')).toEqual({ kind: 'circle', center: [5, 5], radius: 3 });
  });

  it('ellipse -> rectangle is the bounding box', () => {
    const out = convertShape(ellipse, 'rectangle');
    expect(out).toEqual({
      kind: 'rectangle',
      vertices: [
        [2, 4],
        [8, 4],
        [8, 6],
        [2, 6],
      ],
    });
  });

  it('ellipse -> polygon samples the ellipse', () => {
    const out = convertShape(ellipse, 'polygon');
    expect(out.kind).toBe('polygon');
    if (!isCenteredShape(out)) {
      expect(out.vertices).toHaveLength(16);
      for (const v of out.vertices) {
        expect(((v[0] - 5) / 3) ** 2 + (v[1] - 5) ** 2).toBeCloseTo(1, 9);
      }
    }
  });

  it('rectangle -> ellipse is inscribed in the rectangle', () => {
    expect(convertShape(rect, 'ellipse')).toEqual({
      kind: 'ellipse',
      center: [2, 1],
      radius_r: 2,
      radius_z: 1,
    });
  });
});

describe('semiAxes', () => {
  it('repeats the radius for a circle and reads both for an ellipse', () => {
    expect(isCenteredShape(circle) && semiAxes(circle)).toEqual([3, 3]);
    expect(isCenteredShape(ellipse) && semiAxes(ellipse)).toEqual([3, 1]);
  });
});

describe('radiusHandles', () => {
  it('gives a circle one handle that sets the radius to the drag distance', () => {
    const [handle, ...rest] = radiusHandles(circle);
    expect(rest).toHaveLength(0);
    expect(handle!.id).toBe('radius');
    expect(handle!.world).toEqual([8, 5]);
    expect(handle!.resize([5, 9])).toEqual({ kind: 'circle', center: [5, 5], radius: 4 });
  });

  it('gives an ellipse one handle per semi-axis, each ignoring the other axis', () => {
    const [radial, axial] = radiusHandles(ellipse);
    expect(radial!.id).toBe('radius-r');
    expect(radial!.world).toEqual([8, 5]);
    expect(radial!.resize([9, 40])).toEqual({ ...ellipse, radius_r: 4 });
    expect(axial!.id).toBe('radius-z');
    expect(axial!.world).toEqual([5, 6]);
    expect(axial!.resize([40, 3])).toEqual({ ...ellipse, radius_z: 2 });
  });

  it('never lets a drag collapse a semi-axis to zero', () => {
    const [radial] = radiusHandles(ellipse);
    const out = radial!.resize([5, 5]);
    expect(out.kind === 'ellipse' && out.radius_r).toBeGreaterThan(0);
  });

  it('is empty for vertex shapes', () => {
    expect(radiusHandles(rect)).toEqual([]);
  });
});
