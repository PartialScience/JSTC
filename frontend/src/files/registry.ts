/**
 * The coil file formats the app can open and save, in menu order. JSTC's
 * own format comes first: it is the one that keeps everything.
 */
import { javaTcFormat } from '../javatc/format';
import type { CoilFormat } from './coilFormat';
import { jstcFormat } from './jstcFormat';

export const COIL_FORMATS: readonly CoilFormat[] = [jstcFormat, javaTcFormat];
