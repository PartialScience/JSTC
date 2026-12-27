/**
 * Writing a `JavaTcDocument` as a JavaTC 13.x load file - the `key=value`
 * form, in the order JavaTC itself writes it.
 * JavaTC 13.x has no ring toroid or external
 * capacitance, so those two JavaTC 3D fields of a document are not written.
 *
 * The file also has fields for JavaTC features JSTC does not model (the
 * supply transformer, the spark gaps, the one-shot desired coupling). They
 * are written as zero, which JavaTC reads as "not entered". Ambient
 * temperature is the one exception: JSTC's material model is fixed at the
 * temperature written here.
 */
import type { JavaTcConnection, JavaTcDocument, JavaTcWire } from './document';
import { AMBIENT_TEMPERATURE, OBJECT_PRECISION, roundTo } from './rules';

/** Fields of JavaTC features with no JSTC counterpart, in file order. */
const UNMODELED_FIELDS = [
  'x_Vin',
  'x_Vout',
  'x_Iout',
  'x_Hz',
  'x_Vadjust',
  'x_ballast',
  'rsg_ELS',
  'rsg_ELR',
  'rsg_rpm',
  'rsg_disc_D',
  'rsg_ELR_D',
  'rsg_ELS_D',
  'stat_EL',
  'stat_EL_D',
  'stat_gap',
] as const;

/** A number as file text: enough digits to round-trip, without the binary
 *  noise a unit conversion leaves behind (2.2700000000000005 -> 2.27). */
function scalar(value: number): string {
  return String(Number(value.toPrecision(12)));
}

/** An object dimension, at the precision JavaTC keeps object dimensions. */
function objectDimension(value: number): string {
  return String(roundTo(value, OBJECT_PRECISION));
}

const flag = (on: boolean) => (on ? '1' : '0');
const wireSize = (wire: JavaTcWire) => (wire.kind === 'awg' ? wire.gauge : wire.diameter);

function connectionFlags(prefix: string, connection: JavaTcConnection): [string, string][] {
  const grounded = connection === 'ground';
  return [
    [`${prefix}T`, String(!grounded)],
    [`${prefix}G`, String(grounded)],
  ];
}

/** Serialize a document as JavaTC load-file text. */
export function serializeJavaTc(doc: JavaTcDocument): string {
  const { surroundings, secondary, primary } = doc;
  const inches = doc.units === 'in';

  const entries: [string, string][] = [
    ['units', inches ? '0' : '1'],
    ['ambient', inches ? '0' : '1'],
    ['s_ws', flag(secondary.wire.kind === 'diameter')],
    ['s_Al', flag(secondary.material === 'aluminum')],
    ['p_ws', flag(primary.wire.kind === 'diameter')],
    ['p_Al', flag(primary.material === 'aluminum')],
    ['p_ribbon', flag(primary.conductor === 'ribbon')],
    ['temp', String(inches ? AMBIENT_TEMPERATURE.fahrenheit : AMBIENT_TEMPERATURE.celsius)],
    ['g_radius', scalar(surroundings.groundPlaneRadius)],
    ['w_radius', scalar(surroundings.wallRadius)],
    ['ceil_height', scalar(surroundings.ceilingHeight)],
    ['s_radius1', scalar(secondary.radius1)],
    ['s_radius2', scalar(secondary.radius2)],
    ['s_height1', scalar(secondary.height1)],
    ['s_height2', scalar(secondary.height2)],
    ['s_turn', scalar(secondary.turns)],
    ['s_wd', scalar(wireSize(secondary.wire))],
    ['p_radius1', scalar(primary.radius1)],
    ['p_radius2', scalar(primary.radius2)],
    ['p_height1', scalar(primary.height1)],
    ['p_height2', scalar(primary.height2)],
    ['p_turn', scalar(primary.turns)],
    ['p_wd', scalar(wireSize(primary.wire))],
    ['p_vwidth', scalar(primary.ribbonHeight)],
    ['p_rthick', scalar(primary.ribbonThickness)],
    ['Cp_uF', scalar(primary.tankCapacitanceUf)],
    ['Lead_Length', scalar(primary.leadLength)],
    ['Lead_Diameter', scalar(primary.leadDiameter)],
    ['desired_k', '0'],
  ];

  for (const t of doc.toroids) {
    entries.push(
      ['t.inner', objectDimension(t.minorDiameter)],
      ['t.outer', objectDimension(t.majorDiameter)],
      ['t.height', objectDimension(t.height)],
      ...connectionFlags('T', t.connection),
    );
  }
  for (const s of doc.spheres) {
    entries.push(
      ['sp.horz', objectDimension(s.horizontalDiameter)],
      ['sp.vert', objectDimension(s.verticalDiameter)],
      ['sp.height', objectDimension(s.height)],
      ...connectionFlags('S', s.connection),
    );
  }
  for (const d of doc.discs) {
    entries.push(
      ['d.inner', objectDimension(d.innerDiameter)],
      ['d.outer', objectDimension(d.outerDiameter)],
      ['d.height', objectDimension(d.height)],
      ...connectionFlags('D', d.connection),
    );
  }
  for (const c of doc.cylinders) {
    entries.push(
      ['c.radius', objectDimension(c.diameter)],
      ['c.height1', objectDimension(c.bottomHeight)],
      ['c.height2', objectDimension(c.topHeight)],
      ...connectionFlags('C', c.connection),
    );
  }

  for (const key of UNMODELED_FIELDS) entries.push([key, '0']);
  // The spark-gap electrode style is a checkbox pair; this is its default.
  entries.push(['SPE', 'true'], ['RGE', 'false']);

  return `${entries.map(([key, value]) => `${key}=${value}`).join(',\n')}\n`;
}
