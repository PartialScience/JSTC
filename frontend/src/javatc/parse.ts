/**
 * Reading a JavaTC coil file into a `JavaTcDocument`.
 *
 * Two on-disk forms exist, and both carry the same fields:
 *
 *  - The load file of JavaTC 13.x and JavaTC 3D: comma-separated `key=value`
 *    entries, one per line.
 *  - The load file of older JavaTC builds: a JavaScript function that assigns
 *    each field in turn (`z = 23; {eval(z); s_height1 = z; ...}`).
 *
 * Each form is first lexed into the same flat list of entries, which one
 * interpreter then reads. The order of entries matters only for the topload
 * objects: a file lists any number of each type, each as a run of dimension
 * entries closed by a pair of connection flags.
 */
import {
  emptyJavaTcDocument,
  type JavaTcConnection,
  type JavaTcDocument,
  type JavaTcLengthUnit,
  type JavaTcWire,
} from './document';

/** Thrown when text cannot be read as a JavaTC coil file at all. */
export class JavaTcFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'JavaTcFormatError';
  }
}

// ---------------------------------------------------------------------------
// Lexing: file text -> entries
// ---------------------------------------------------------------------------

type ObjectType = 'toroid' | 'sphere' | 'disc' | 'cylinder';

/** One step of a file: a field assignment, or the point at which the object
 *  being described is complete. */
type Entry = { kind: 'set'; key: string; value: string } | { kind: 'commit'; object: ObjectType };

/** The flag that closes each object type's run of entries in a load file. */
const CLOSING_FLAG: Record<string, ObjectType> = {
  TG: 'toroid',
  SG: 'sphere',
  DG: 'disc',
  CG: 'cylinder',
};

function lexKeyValue(text: string): Entry[] {
  const entries: Entry[] = [];
  for (const part of text.replace(/\r\n|\n|\r/g, '').split(',')) {
    const [rawKey, rawValue] = part.split('=');
    if (rawKey === undefined || rawValue === undefined) continue;
    const key = rawKey.trim();
    entries.push({ kind: 'set', key, value: rawValue.trim() });
    const closes = CLOSING_FLAG[key];
    if (closes) entries.push({ kind: 'commit', object: closes });
  }
  return entries;
}

/** The older script names object fields with an underscore where the load
 *  file uses a dot. */
const SCRIPT_KEY: Record<string, string> = {
  t_inner: 't.inner',
  t_outer: 't.outer',
  t_height: 't.height',
  sp_horz: 'sp.horz',
  sp_vert: 'sp.vert',
  sp_height: 'sp.height',
  d_inner: 'd.inner',
  d_outer: 'd.outer',
  d_height: 'd.height',
  c_radius: 'c.radius',
  c_height1: 'c.height1',
  c_height2: 'c.height2',
};

const SCRIPT_COMMIT: Record<string, ObjectType> = {
  add_toroid: 'toroid',
  add_sphere: 'sphere',
  add_disc: 'disc',
  add_cylinder: 'cylinder',
};

const SCRIPT_ASSIGNMENT = /^\s*z\s*=\s*([^;]+);\s*\{eval\(z\);\s*(\w+)\s*=\s*z;/;
const SCRIPT_OPTION = /^\s*z\s*=\s*([^;]+);\s*if\(z==\d\)\{form\.(\w+)\.(?:checked|selectedIndex)/;
const SCRIPT_CONNECTION = /form\.([TSDCR][TG])\.checked\s*=\s*(true|false)/g;
const SCRIPT_CALL = /^\s*(add_\w+)\(\);/;

function isScriptForm(text: string): boolean {
  return /function\s+loadDemo\s*\(/.test(text);
}

function lexScript(text: string): Entry[] {
  const entries: Entry[] = [];
  for (const line of text.split(/\r\n|\n|\r/)) {
    const assignment = SCRIPT_ASSIGNMENT.exec(line);
    if (assignment) {
      const name = assignment[2]!;
      entries.push({
        kind: 'set',
        key: SCRIPT_KEY[name] ?? name,
        value: assignment[1]!.trim(),
      });
      continue;
    }
    const option = SCRIPT_OPTION.exec(line);
    if (option) {
      entries.push({ kind: 'set', key: option[2]!, value: option[1]!.trim() });
      continue;
    }
    const call = SCRIPT_CALL.exec(line);
    const committed = call ? SCRIPT_COMMIT[call[1]!] : undefined;
    if (committed) {
      entries.push({ kind: 'commit', object: committed });
      continue;
    }
    for (const flag of line.matchAll(SCRIPT_CONNECTION)) {
      entries.push({ kind: 'set', key: flag[1]!, value: flag[2]! });
    }
  }

  // Before the ceiling field was named `ceil_height` it was `r_height` - a
  // key JavaTC 3D later reused for the ring toroid's height. A script that
  // has no `ceil_height` is from the earlier era.
  const hasCeiling = entries.some((e) => e.kind === 'set' && e.key === 'ceil_height');
  if (!hasCeiling) {
    for (const e of entries) {
      if (e.kind === 'set' && e.key === 'r_height') e.key = 'ceil_height';
    }
  }
  return entries;
}

// ---------------------------------------------------------------------------
// Interpreting: entries -> document
// ---------------------------------------------------------------------------

/** JavaTC replaces anything that is not a number with zero. */
function toNumber(value: string): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function toUnits(value: string): JavaTcLengthUnit {
  if (value === '0') return 'in';
  if (value === '1') return 'cm';
  throw new JavaTcFormatError(
    `This file's units field is "${value}"; JavaTC writes 0 for inches or 1 for centimetres.`,
  );
}

/** The values the entries assign, keyed as in the file. Dimension fields of
 *  an object type hold the object currently being described. */
type Fields = Map<string, string>;

/** How a connection flag pair maps to a connection: each flag only acts when
 *  true, so a pair that is false/false keeps the previous object's choice. */
const CONNECTION_FLAGS: Record<string, { object: ObjectType; connection: JavaTcConnection }> = {
  TT: { object: 'toroid', connection: 'topload' },
  TG: { object: 'toroid', connection: 'ground' },
  ST: { object: 'sphere', connection: 'topload' },
  SG: { object: 'sphere', connection: 'ground' },
  DT: { object: 'disc', connection: 'topload' },
  DG: { object: 'disc', connection: 'ground' },
  CT: { object: 'cylinder', connection: 'topload' },
  CG: { object: 'cylinder', connection: 'ground' },
};

function interpret(entries: Entry[]): JavaTcDocument {
  const fields: Fields = new Map();
  const num = (key: string) => toNumber(fields.get(key) ?? '');
  const isOne = (key: string) => fields.get(key) === '1';

  const connections: Record<ObjectType, JavaTcConnection> = {
    toroid: 'topload',
    sphere: 'topload',
    disc: 'topload',
    cylinder: 'topload',
  };
  const toroids: JavaTcDocument['toroids'] = [];
  const spheres: JavaTcDocument['spheres'] = [];
  const discs: JavaTcDocument['discs'] = [];
  const cylinders: JavaTcDocument['cylinders'] = [];

  for (const entry of entries) {
    if (entry.kind === 'set') {
      fields.set(entry.key, entry.value);
      const flag = CONNECTION_FLAGS[entry.key];
      if (flag && entry.value === 'true') connections[flag.object] = flag.connection;
      continue;
    }
    const connection = connections[entry.object];
    switch (entry.object) {
      case 'toroid':
        toroids.push({
          minorDiameter: num('t.inner'),
          majorDiameter: num('t.outer'),
          height: num('t.height'),
          connection,
        });
        break;
      case 'sphere':
        spheres.push({
          horizontalDiameter: num('sp.horz'),
          verticalDiameter: num('sp.vert'),
          height: num('sp.height'),
          connection,
        });
        break;
      case 'disc':
        discs.push({
          innerDiameter: num('d.inner'),
          outerDiameter: num('d.outer'),
          height: num('d.height'),
          connection,
        });
        break;
      case 'cylinder':
        cylinders.push({
          diameter: num('c.radius'),
          bottomHeight: num('c.height1'),
          topHeight: num('c.height2'),
          connection,
        });
        break;
    }
  }

  const units = fields.get('units');
  if (units === undefined) {
    throw new JavaTcFormatError(
      'This file does not look like a JavaTC coil file: it has no units field.',
    );
  }

  const wire = (sizeKey: string, diameterFlag: string): JavaTcWire =>
    isOne(diameterFlag)
      ? { kind: 'diameter', diameter: num(sizeKey) }
      : { kind: 'awg', gauge: num(sizeKey) };

  const ringKeys = ['r_inner', 'r_outer', 'ringgroupminor', 'ringN'];
  const hasRingGroup = ringKeys.some((key) => fields.has(key));

  return {
    ...emptyJavaTcDocument(toUnits(units)),
    surroundings: {
      groundPlaneRadius: num('g_radius'),
      wallRadius: num('w_radius'),
      ceilingHeight: num('ceil_height'),
    },
    secondary: {
      radius1: num('s_radius1'),
      height1: num('s_height1'),
      radius2: num('s_radius2'),
      height2: num('s_height2'),
      turns: num('s_turn'),
      wire: wire('s_wd', 's_ws'),
      material: isOne('s_Al') ? 'aluminum' : 'copper',
    },
    primary: {
      radius1: num('p_radius1'),
      height1: num('p_height1'),
      radius2: num('p_radius2'),
      height2: num('p_height2'),
      turns: num('p_turn'),
      wire: wire('p_wd', 'p_ws'),
      material: isOne('p_Al') ? 'aluminum' : 'copper',
      conductor: isOne('p_ribbon') ? 'ribbon' : 'round',
      ribbonHeight: num('p_vwidth'),
      ribbonThickness: num('p_rthick'),
      tankCapacitanceUf: num('Cp_uF'),
      leadLength: num('Lead_Length'),
      leadDiameter: num('Lead_Diameter'),
    },
    toroids,
    spheres,
    discs,
    cylinders,
    ringGroup: hasRingGroup
      ? {
          ringDiameter: num('r_inner'),
          groupMajorDiameter: num('r_outer'),
          groupMinorDiameter: num('ringgroupminor'),
          ringCount: num('ringN'),
          // JavaTC 3D's form starts at these angles when a file leaves them out.
          startAngleDeg: fields.has('StartAngle') ? num('StartAngle') : 90,
          endAngleDeg: fields.has('EndAngle') ? num('EndAngle') : 270,
          height: num('r_height'),
          connection: fields.get('RG') === 'true' ? 'ground' : 'topload',
        }
      : null,
    extraCapacitancePf: num('Cext'),
  };
}

/**
 * Parse the text of a JavaTC coil file.
 *
 * Throws JavaTcFormatError only when the text is not a JavaTC file at all
 * (or does not say which unit it is in). A field the file omits reads as
 * zero, exactly as JavaTC's own form would.
 */
export function parseJavaTc(text: string): JavaTcDocument {
  return interpret(isScriptForm(text) ? lexScript(text) : lexKeyValue(text));
}
