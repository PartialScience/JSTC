import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import type { GeometrySchema } from '../api/client';
import { blankCoil, defaultCoil } from '../domain/coil';
import { DEMO_FILE, EVERYTHING_FILE } from '../javatc/__fixtures__/javatcReference';
import { parseJavaTc } from '../javatc/parse';
import { serializeSession } from '../state/coilFile';
import { useEditorStore } from '../state/store';
import { defaultUnitPrefs } from '../units/units';
import { TopBar } from './TopBar';

const INCH = 0.0254;

/** Text of every file the bar handed to the browser as a download. */
let downloads: { name: string; text: string }[];

beforeEach(() => {
  useEditorStore.setState({
    coil: defaultCoil(),
    analysis: null,
    unitPrefs: defaultUnitPrefs(),
    revision: 0,
    past: [],
    future: [],
  });
  downloads = [];
  const blobs = new Map<string, Blob>();
  vi.stubGlobal('URL', {
    ...URL,
    createObjectURL: (blob: Blob) => {
      const url = `blob:test-${blobs.size}`;
      blobs.set(url, blob);
      return url;
    },
    revokeObjectURL: () => {},
  });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    const blob = blobs.get(this.href);
    if (!blob) return;
    void blob.text().then((text) => downloads.push({ name: this.download, text }));
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const coil = () => useEditorStore.getState().coil;

function choose(menu: 'import' | 'export', item: 'jstc' | 'javatc') {
  fireEvent.click(screen.getByTestId(`topbar-${menu}`));
  fireEvent.click(screen.getByTestId(`topbar-${menu}-${item}`));
}

function pickFile(testId: string, name: string, text: string) {
  fireEvent.change(screen.getByTestId(testId), {
    target: { files: [new File([text], name, { type: 'text/plain' })] },
  });
}

const pickJavaTc = (text: string, name = 'SavedCoil') =>
  pickFile('topbar-javatc-file-input', name, text);

const type = (testId: string, text: string) =>
  fireEvent.change(screen.getByTestId(testId), { target: { value: text } });

/** A JavaTC file needing no review: a secondary inside a plain room. */
const SIMPLE_FILE = [
  'units=0',
  's_radius1=2',
  's_radius2=2',
  's_height1=10',
  's_height2=30',
  's_turn=500',
  's_wd=24',
  'g_radius=100',
  'w_radius=100',
  'ceil_height=150',
].join(',\n');

describe('TopBar menus', () => {
  it('offers both formats under Import and under Export', () => {
    render(<TopBar dirty={false} />);
    fireEvent.click(screen.getByTestId('topbar-import'));
    expect(screen.getByTestId('topbar-import-jstc')).toHaveTextContent('Import JSTC File');
    expect(screen.getByTestId('topbar-import-javatc')).toHaveTextContent('Import From JavaTC');
    fireEvent.click(screen.getByTestId('topbar-import'));
    expect(screen.queryByTestId('topbar-import-menu')).toBeNull();

    fireEvent.click(screen.getByTestId('topbar-export'));
    expect(screen.getByTestId('topbar-export-jstc')).toHaveTextContent('Export to JSTC Format');
    expect(screen.getByTestId('topbar-export-javatc')).toHaveTextContent(
      'Export to JavaTC (may lose information)',
    );
  });

  it('opens the matching file picker for each import format', () => {
    render(<TopBar dirty={false} />);
    const jstc = vi.spyOn(screen.getByTestId('topbar-file-input'), 'click');
    const javaTc = vi.spyOn(screen.getByTestId('topbar-javatc-file-input'), 'click');
    choose('import', 'jstc');
    expect(jstc).toHaveBeenCalledTimes(1);
    expect(javaTc).not.toHaveBeenCalled();
    choose('import', 'javatc');
    expect(javaTc).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('topbar-import-menu')).toBeNull();
  });
});

describe('JSTC format', () => {
  it('exports the session file', async () => {
    render(<TopBar dirty={false} />);
    choose('export', 'jstc');
    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(downloads[0]!.name).toBe('coil.jstc');
    expect(JSON.parse(downloads[0]!.text).format).toBe('jstc-coil');
  });

  it('imports a session file', async () => {
    render(<TopBar dirty={false} />);
    const text = serializeSession({
      coil: blankCoil(),
      analysis: null,
      stale: false,
      unitPrefs: defaultUnitPrefs(),
    });
    pickFile('topbar-file-input', 'coil.jstc', text);
    await waitFor(() => expect(coil().primary).toBeNull());
  });

  it('points a JavaTC file picked here at the JavaTC import', async () => {
    render(<TopBar dirty={false} />);
    pickFile('topbar-file-input', 'SavedCoil', DEMO_FILE);
    expect(await screen.findByTestId('topbar-notice')).toHaveTextContent(
      'This is a JavaTC file. To open it, use Import From JavaTC.',
    );
    expect(coil()).toEqual(defaultCoil());
  });
});

describe('importing from JavaTC', () => {
  it('loads a file that needs no review straight away, as one undo step', async () => {
    render(<TopBar dirty={false} />);
    pickJavaTc(SIMPLE_FILE);
    await waitFor(() => expect(coil().primary).toBeNull());
    expect(screen.queryByTestId('javatc-import-dialog')).toBeNull();
    expect(coil().secondary.path).toEqual({
      kind: 'line',
      start: [2 * INCH, 10 * INCH],
      end: [2 * INCH, 30 * INCH],
    });
    expect(useEditorStore.getState().unitPrefs.system).toBe('imperial');
    expect(useEditorStore.getState().past).toHaveLength(1);
  });

  it('asks for the disc thickness before loading the demo file', async () => {
    render(<TopBar dirty={false} />);
    pickJavaTc(DEMO_FILE, 'demo-coil');
    const dialog = await screen.findByTestId('javatc-import-dialog');
    expect(within(dialog).getByTestId('javatc-import-file')).toHaveTextContent('demo-coil');
    expect(dialog).toHaveTextContent('Disc 1: inner diameter 0 in, outer diameter 8.25 in');
    expect(within(dialog).queryByTestId('javatc-import-warnings')).toBeNull();
    expect(within(dialog).queryByTestId('javatc-import-surroundings')).toBeNull();

    const confirm = screen.getByTestId('javatc-import-confirm');
    expect(confirm).toBeDisabled();
    // Nothing loads until the user confirms.
    expect(coil()).toEqual(defaultCoil());

    // A bare number is in the file's unit.
    type('javatc-import-thickness-disc-1', '0.0625');
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);

    expect(screen.queryByTestId('javatc-import-dialog')).toBeNull();
    const disc = coil().toploads[1]!.shape;
    expect(disc.kind).toBe('rectangle');
    if (disc.kind !== 'rectangle') return;
    const zs = disc.vertices.map((v) => v[1]);
    expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(0.0625 * INCH, 12);
    expect((Math.max(...zs) + Math.min(...zs)) / 2).toBeCloseTo(48.8085 * INCH, 12);
  });

  it('accepts a thickness typed with its own unit', async () => {
    render(<TopBar dirty={false} />);
    pickJavaTc(DEMO_FILE);
    await screen.findByTestId('javatc-import-dialog');
    type('javatc-import-thickness-disc-1', '2 mm');
    fireEvent.click(screen.getByTestId('javatc-import-confirm'));
    const disc = coil().toploads[1]!.shape;
    if (disc.kind !== 'rectangle') throw new Error('expected a rectangle');
    const zs = disc.vertices.map((v) => v[1]);
    expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(0.002, 12);
  });

  it.each([
    ['zero', '0', /greater than zero/],
    ['a negative value', '-1', /greater than zero/],
    ['more than the disc has room for', '200', /below the floor/],
    ['text that is not a length', '3 volts', /expected a length/],
  ])('refuses %s as a thickness', async (_label, text, message) => {
    render(<TopBar dirty={false} />);
    pickJavaTc(DEMO_FILE);
    const dialog = await screen.findByTestId('javatc-import-dialog');
    type('javatc-import-thickness-disc-1', text);
    expect(dialog).toHaveTextContent(message);
    expect(screen.getByTestId('javatc-import-confirm')).toBeDisabled();
  });

  it('leaves the coil alone when the review is cancelled', async () => {
    render(<TopBar dirty={false} />);
    pickJavaTc(DEMO_FILE);
    await screen.findByTestId('javatc-import-dialog');
    fireEvent.click(screen.getByTestId('javatc-import-cancel'));
    expect(screen.queryByTestId('javatc-import-dialog')).toBeNull();
    expect(coil()).toEqual(defaultCoil());
    expect(useEditorStore.getState().past).toHaveLength(0);
  });

  it('dismisses the review on Escape', async () => {
    render(<TopBar dirty={false} />);
    pickJavaTc(DEMO_FILE);
    const dialog = await screen.findByTestId('javatc-import-dialog');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByTestId('javatc-import-dialog')).toBeNull();
    expect(coil()).toEqual(defaultCoil());
  });

  it('asks for the domain, explaining the surroundings, and shares one thickness', async () => {
    render(<TopBar dirty={false} />);
    pickJavaTc(EVERYTHING_FILE);
    const dialog = await screen.findByTestId('javatc-import-dialog');

    const surroundings = within(dialog).getByTestId('javatc-import-surroundings');
    expect(surroundings).toHaveTextContent('Ground plane: a disc of radius 300 cm');
    expect(surroundings).toHaveTextContent('Wall: radius 250 cm');
    expect(surroundings).toHaveTextContent('Ceiling: height 400 cm');
    // Pre-filled with JavaTC's own wall and ceiling, for the user to confirm.
    expect(screen.getByTestId('javatc-import-domain-radius')).toHaveValue('250');
    expect(screen.getByTestId('javatc-import-domain-height')).toHaveValue('400');

    // Three zero-thickness objects share one input by default.
    expect(screen.getByTestId('javatc-import-same-thickness')).toBeChecked();
    expect(screen.queryByTestId('javatc-import-thickness-disc-1')).toBeNull();
    const confirm = screen.getByTestId('javatc-import-confirm');
    expect(confirm).toBeDisabled();
    type('javatc-import-thickness-all', '0.3');
    expect(confirm).toBeEnabled();

    type('javatc-import-domain-radius', '0');
    expect(screen.getByTestId('javatc-import-domain-radius-error')).toHaveTextContent(
      'greater than zero',
    );
    expect(confirm).toBeDisabled();
    // A value with its own unit converts, like every other length field.
    type('javatc-import-domain-radius', '3.5 m');
    fireEvent.click(confirm);

    expect(coil().r_max).toBeCloseTo(3.5, 12);
    expect(coil().z_max).toBeCloseTo(4, 12);
    expect(coil().toploads).toHaveLength(4);
    expect(coil().grounds).toHaveLength(3);
    expect(useEditorStore.getState().unitPrefs.system).toBe('SI');
  });

  it('uses the unit-aware length field of the parameter sidebar', async () => {
    render(<TopBar dirty={false} />);
    pickJavaTc(EVERYTHING_FILE);
    await screen.findByTestId('javatc-import-dialog');
    const radius = screen.getByTestId('javatc-import-domain-radius');
    // At rest: the number, in the file's unit.
    expect(radius).toHaveValue('250');
    // While editing: the unit rides along, and can be replaced.
    fireEvent.focus(radius);
    expect(radius).toHaveValue('250 cm');
    type('javatc-import-domain-radius', '100 in');
    fireEvent.blur(radius);
    expect(radius).toHaveValue('100');
    fireEvent.focus(radius);
    expect(radius).toHaveValue('100 in');
    // The dialog's unit choices stay out of the session's unit preferences.
    expect(useEditorStore.getState().unitPrefs.inputs).toEqual({});
  });

  it('lets each object have its own thickness', async () => {
    render(<TopBar dirty={false} />);
    pickJavaTc(EVERYTHING_FILE);
    await screen.findByTestId('javatc-import-dialog');
    fireEvent.click(screen.getByTestId('javatc-import-same-thickness'));
    expect(screen.queryByTestId('javatc-import-thickness-all')).toBeNull();
    const confirm = screen.getByTestId('javatc-import-confirm');
    type('javatc-import-thickness-disc-1', '0.2');
    type('javatc-import-thickness-disc-2', '0.4');
    expect(confirm).toBeDisabled();
    type('javatc-import-thickness-cylinder-1', '0.6');
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);

    const height = (shape: GeometrySchema) => {
      if (shape.kind !== 'rectangle') throw new Error('expected a rectangle');
      const zs = shape.vertices.map((v) => v[1]);
      return Math.max(...zs) - Math.min(...zs);
    };
    // Disc 1 is a topload (after two spheres and a toroid); disc 2 is grounded.
    expect(height(coil().toploads[3]!.shape)).toBeCloseTo(0.002, 12);
    expect(height(coil().grounds[1]!.shape)).toBeCloseTo(0.004, 12);
  });

  it('shows the warning and adds the default secondary when the file has none', async () => {
    render(<TopBar dirty={false} />);
    pickJavaTc(
      [
        'units=0',
        'g_radius=100',
        'w_radius=100',
        'ceil_height=150',
        't.inner=4',
        't.outer=20',
        't.height=30',
        'TT=true',
        'TG=false',
      ].join(',\n'),
    );
    const dialog = await screen.findByTestId('javatc-import-dialog');
    expect(within(dialog).getByTestId('javatc-import-warnings')).toHaveTextContent(
      'This JavaTC file has no secondary coil.',
    );
    expect(dialog).toHaveTextContent('its default secondary was added in its place');
    // A warning needs acknowledging but no input.
    const confirm = screen.getByTestId('javatc-import-confirm');
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    expect(coil().secondary).toEqual(blankCoil().secondary);
    expect(coil().toploads).toHaveLength(1);
  });

  it('rejects a file that is not a JavaTC file, pointing at the JSTC import', async () => {
    render(<TopBar dirty={false} />);
    pickJavaTc('{"format":"jstc-coil"}', 'coil.jstc');
    expect(await screen.findByTestId('topbar-notice')).toHaveTextContent(
      'This file does not look like a JavaTC coil file: it has no units field. To open a JSTC file, use Import JSTC File.',
    );
    expect(coil()).toEqual(defaultCoil());
  });
});

describe('exporting to JavaTC', () => {
  it('downloads at once, saying nothing was left out, when the coil maps exactly', async () => {
    render(<TopBar dirty={false} />);
    choose('export', 'javatc');
    expect(screen.queryByTestId('javatc-export-dialog')).toBeNull();
    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(downloads[0]!.name).toBe('coil-javatc.txt');
    expect(screen.getByTestId('topbar-notice')).toHaveTextContent(
      'Exported to JavaTC with nothing left out.',
    );

    // SI display units export in centimetres; the file reads back as the coil.
    const doc = parseJavaTc(downloads[0]!.text);
    expect(doc.units).toBe('cm');
    expect(doc.secondary.radius1).toBeCloseTo(5.7658, 9);
    expect(doc.toroids).toHaveLength(1);
  });

  it('exports in inches when the display units are imperial', async () => {
    useEditorStore.setState({ unitPrefs: { ...defaultUnitPrefs(), system: 'imperial' } });
    render(<TopBar dirty={false} />);
    choose('export', 'javatc');
    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(parseJavaTc(downloads[0]!.text).units).toBe('in');
    expect(downloads[0]!.text).toContain('s_radius1=2.27,');
  });

  const withLossyCoil = () => {
    const lossy = defaultCoil();
    lossy.secondary = {
      ...lossy.secondary,
      path: { kind: 'arc', start: [0.05, 0.5], mid: [0.08, 0.8], end: [0.05, 1.1] },
    };
    lossy.toploads = [
      ...lossy.toploads,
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
    ];
    useEditorStore.setState({ coil: lossy });
  };

  it('lists what will be lost and waits for confirmation', async () => {
    withLossyCoil();
    render(<TopBar dirty={false} />);
    choose('export', 'javatc');
    const losses = within(await screen.findByTestId('javatc-export-dialog')).getByTestId(
      'javatc-export-losses',
    );
    expect(within(losses).getAllByRole('listitem')).toHaveLength(2);
    expect(losses).toHaveTextContent('The secondary follows a curved path');
    expect(losses).toHaveTextContent('Topload #2 has a shape JavaTC cannot represent exactly');
    expect(downloads).toHaveLength(0);

    fireEvent.click(screen.getByTestId('javatc-export-confirm'));
    expect(screen.queryByTestId('javatc-export-dialog')).toBeNull();
    await waitFor(() => expect(downloads).toHaveLength(1));
    const doc = parseJavaTc(downloads[0]!.text);
    // The curved secondary is absent, not straightened.
    expect(doc.secondary).toMatchObject({
      radius1: 0,
      radius2: 0,
      height1: 0,
      height2: 0,
      turns: 0,
    });
    expect(doc.toroids).toHaveLength(1);
    expect(doc.primary.turns).toBeCloseTo(8.438, 12);
  });

  it('exports nothing when the user backs out', async () => {
    withLossyCoil();
    render(<TopBar dirty={false} />);
    choose('export', 'javatc');
    await screen.findByTestId('javatc-export-dialog');
    fireEvent.click(screen.getByTestId('javatc-export-cancel'));
    expect(screen.queryByTestId('javatc-export-dialog')).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(downloads).toHaveLength(0);
    expect(screen.queryByTestId('topbar-notice')).toBeNull();
  });
});
