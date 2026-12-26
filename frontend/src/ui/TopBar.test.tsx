import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { fileOpen, fileSave } from 'browser-fs-access';

import type { GeometrySchema } from '../api/client';
import { blankCoil, defaultCoil } from '../domain/coil';
import { forgetFile } from '../files/fileAccess';
import { DEMO_FILE, EVERYTHING_FILE } from '../javatc/__fixtures__/javatcReference';
import { parseJavaTc } from '../javatc/parse';
import { serializeSession } from '../state/coilFile';
import { useEditorStore } from '../state/store';
import { defaultUnitPrefs } from '../units/units';
import { TopBar } from './TopBar';

// The browser's file dialogs, replaced by a queue of files to "pick" and a
// record of what was "saved".
vi.mock('browser-fs-access', () => ({ fileOpen: vi.fn(), fileSave: vi.fn() }));

const INCH = 0.0254;

type FormatId = 'jstc' | 'javatc';

/** Every file the bar saved: the name it was offered as, and its text. */
let saved: { name: string; text: string }[];

beforeEach(() => {
  useEditorStore.setState({
    coil: defaultCoil(),
    analysis: null,
    unitPrefs: defaultUnitPrefs(),
    revision: 0,
    past: [],
    future: [],
  });
  window.sessionStorage.clear();
  forgetFile();
  saved = [];
  // Saving succeeds as a download would: under the offered name, no handle.
  vi.mocked(fileSave).mockImplementation(async (blob, options) => {
    const name = (Array.isArray(options) ? options[0] : options)?.fileName ?? '';
    saved.push({ name, text: await (blob as Blob).text() });
    return null;
  });
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const coil = () => useEditorStore.getState().coil;

const cancelled = () => new DOMException('The user aborted a request.', 'AbortError');

function choose(menu: 'open' | 'save', format: FormatId) {
  fireEvent.click(screen.getByTestId(`topbar-${menu}`));
  fireEvent.click(screen.getByTestId(`topbar-${menu}-${format}`));
}

/** Open `text` as a file through a format's Open action, and wait for the
 *  bar to have read it. */
async function openFile(format: FormatId, name: string, text: string) {
  const file = new File([text], name, { type: 'text/plain' });
  const read = vi.spyOn(file, 'text');
  vi.mocked(fileOpen).mockResolvedValueOnce(file);
  choose('open', format);
  await waitFor(() => expect(read).toHaveBeenCalled());
  await read.mock.results[0]!.value;
}

const pickJavaTc = (text: string, name = 'SavedCoil') => openFile('javatc', name, text);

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
  it('offers every format under Open and under Save', () => {
    render(<TopBar dirty={false} />);
    fireEvent.click(screen.getByTestId('topbar-open'));
    expect(screen.getByTestId('topbar-open-jstc')).toHaveTextContent('Open JSTC File');
    expect(screen.getByTestId('topbar-open-javatc')).toHaveTextContent('Import From JavaTC');
    fireEvent.click(screen.getByTestId('topbar-open'));
    expect(screen.queryByTestId('topbar-open-menu')).toBeNull();

    fireEvent.click(screen.getByTestId('topbar-save'));
    expect(screen.getByTestId('topbar-save-jstc')).toHaveTextContent('Save as JSTC File');
    expect(screen.getByTestId('topbar-save-javatc')).toHaveTextContent(
      'Export to JavaTC (may lose information)',
    );
  });

  it('asks the browser for a file of the chosen format', async () => {
    vi.mocked(fileOpen).mockRejectedValue(cancelled());
    render(<TopBar dirty={false} />);
    choose('open', 'jstc');
    await waitFor(() => expect(fileOpen).toHaveBeenCalledTimes(1));
    expect(vi.mocked(fileOpen).mock.calls[0]![0]).toMatchObject({
      description: 'JSTC coil',
      extensions: ['.jstc', '.json'],
    });
    // JavaTC saves its files without an extension, so its dialog filters nothing.
    choose('open', 'javatc');
    await waitFor(() => expect(fileOpen).toHaveBeenCalledTimes(2));
    expect(vi.mocked(fileOpen).mock.calls[1]![0]).not.toHaveProperty('extensions');
    expect(screen.queryByTestId('topbar-open-menu')).toBeNull();
  });

  it('does nothing when the user cancels the open dialog', async () => {
    vi.mocked(fileOpen).mockRejectedValue(cancelled());
    render(<TopBar dirty={false} />);
    choose('open', 'jstc');
    await waitFor(() => expect(fileOpen).toHaveBeenCalled());
    expect(screen.queryByTestId('topbar-notice')).toBeNull();
    expect(coil()).toEqual(defaultCoil());
  });

  it('reports a file the browser could not open', async () => {
    vi.mocked(fileOpen).mockRejectedValue(new Error('Permission denied.'));
    render(<TopBar dirty={false} />);
    choose('open', 'jstc');
    expect(await screen.findByTestId('topbar-notice')).toHaveTextContent(
      'Could not open the file. Permission denied.',
    );
  });
});

describe('JSTC format', () => {
  it('saves the session, offered as coil.jstc', async () => {
    render(<TopBar dirty={false} />);
    choose('save', 'jstc');
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]!.name).toBe('coil.jstc');
    expect(JSON.parse(saved[0]!.text).format).toBe('jstc-coil');
    // A format that keeps everything has nothing to report.
    expect(screen.queryByTestId('topbar-notice')).toBeNull();
  });

  it("opens a session file, then offers saves under that file's name", async () => {
    render(<TopBar dirty={false} />);
    const text = serializeSession({
      coil: blankCoil(),
      analysis: null,
      stale: false,
      unitPrefs: defaultUnitPrefs(),
    });
    await openFile('jstc', 'my big coil.jstc', text);
    expect(coil().primary).toBeNull();

    choose('save', 'jstc');
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]!.name).toBe('my big coil.jstc');
    // The same name carries to another format, with that format's extension.
    choose('save', 'javatc');
    await waitFor(() => expect(saved).toHaveLength(2));
    expect(saved[1]!.name).toBe('my big coil.txt');
  });

  it('forgets the file name when a new or demo coil is loaded', async () => {
    render(<TopBar dirty={false} />);
    await openFile(
      'jstc',
      'my big coil.jstc',
      serializeSession({
        coil: blankCoil(),
        analysis: null,
        stale: false,
        unitPrefs: defaultUnitPrefs(),
      }),
    );
    fireEvent.click(screen.getByTestId('topbar-new'));
    choose('save', 'jstc');
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]!.name).toBe('coil.jstc');
  });

  it('keeps quiet when the user cancels the save dialog', async () => {
    vi.mocked(fileSave).mockRejectedValue(cancelled());
    render(<TopBar dirty={false} />);
    choose('save', 'jstc');
    await waitFor(() => expect(fileSave).toHaveBeenCalled());
    expect(screen.queryByTestId('topbar-notice')).toBeNull();
  });

  it('reports a save the browser could not complete', async () => {
    vi.mocked(fileSave).mockRejectedValue(new Error('Disk full.'));
    render(<TopBar dirty={false} />);
    choose('save', 'jstc');
    expect(await screen.findByTestId('topbar-notice')).toHaveTextContent(
      'Could not save the file. Disk full.',
    );
  });

  it('points a JavaTC file opened here at the JavaTC import', async () => {
    render(<TopBar dirty={false} />);
    await openFile('jstc', 'SavedCoil', DEMO_FILE);
    expect(await screen.findByTestId('topbar-notice')).toHaveTextContent(
      'This is a JavaTC file. To open it, use Import From JavaTC.',
    );
    expect(coil()).toEqual(defaultCoil());
  });

  it('reports a file that is no format at all', async () => {
    render(<TopBar dirty={false} />);
    await openFile('jstc', 'notes.txt', 'this is not a coil');
    expect(await screen.findByTestId('topbar-notice')).toHaveTextContent('not valid JSON');
    expect(coil()).toEqual(defaultCoil());
  });
});

describe('importing from JavaTC', () => {
  it('loads a file that needs no review straight away, as one undo step', async () => {
    render(<TopBar dirty={false} />);
    await pickJavaTc(SIMPLE_FILE);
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
    await pickJavaTc(DEMO_FILE, 'demo-coil');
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
    await pickJavaTc(DEMO_FILE);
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
    await pickJavaTc(DEMO_FILE);
    const dialog = await screen.findByTestId('javatc-import-dialog');
    type('javatc-import-thickness-disc-1', text);
    expect(dialog).toHaveTextContent(message);
    expect(screen.getByTestId('javatc-import-confirm')).toBeDisabled();
  });

  it('leaves the coil alone when the review is cancelled', async () => {
    render(<TopBar dirty={false} />);
    await pickJavaTc(DEMO_FILE);
    await screen.findByTestId('javatc-import-dialog');
    fireEvent.click(screen.getByTestId('javatc-import-cancel'));
    expect(screen.queryByTestId('javatc-import-dialog')).toBeNull();
    expect(coil()).toEqual(defaultCoil());
    expect(useEditorStore.getState().past).toHaveLength(0);
  });

  it('dismisses the review on Escape', async () => {
    render(<TopBar dirty={false} />);
    await pickJavaTc(DEMO_FILE);
    const dialog = await screen.findByTestId('javatc-import-dialog');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByTestId('javatc-import-dialog')).toBeNull();
    expect(coil()).toEqual(defaultCoil());
  });

  it('asks for the domain, explaining the surroundings, and shares one thickness', async () => {
    render(<TopBar dirty={false} />);
    await pickJavaTc(EVERYTHING_FILE);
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
    await pickJavaTc(EVERYTHING_FILE);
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
    await pickJavaTc(EVERYTHING_FILE);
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
    await pickJavaTc(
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

  it('points a JSTC file opened here at the JSTC open action', async () => {
    render(<TopBar dirty={false} />);
    await pickJavaTc('{"format":"jstc-coil","coil":{}}', 'coil.jstc');
    expect(await screen.findByTestId('topbar-notice')).toHaveTextContent(
      'This is a JSTC file. To open it, use Open JSTC File.',
    );
    expect(coil()).toEqual(defaultCoil());
  });

  it('rejects a file that is no format at all', async () => {
    render(<TopBar dirty={false} />);
    await pickJavaTc('just some notes', 'notes.txt');
    expect(await screen.findByTestId('topbar-notice')).toHaveTextContent(
      'This file does not look like a JavaTC coil file: it has no units field.',
    );
    expect(coil()).toEqual(defaultCoil());
  });
});

describe('exporting to JavaTC', () => {
  it('saved at once, saying nothing was left out, when the coil maps exactly', async () => {
    render(<TopBar dirty={false} />);
    choose('save', 'javatc');
    expect(screen.queryByTestId('save-loss-dialog')).toBeNull();
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]!.name).toBe('coil.txt');
    expect(screen.getByTestId('topbar-notice')).toHaveTextContent(
      'Saved "coil.txt" with nothing left out.',
    );

    // SI display units export in centimetres; the file reads back as the coil.
    const doc = parseJavaTc(saved[0]!.text);
    expect(doc.units).toBe('cm');
    expect(doc.secondary.radius1).toBeCloseTo(5.7658, 9);
    expect(doc.toroids).toHaveLength(1);
  });

  it('exports in inches when the display units are imperial', async () => {
    useEditorStore.setState({ unitPrefs: { ...defaultUnitPrefs(), system: 'imperial' } });
    render(<TopBar dirty={false} />);
    choose('save', 'javatc');
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(parseJavaTc(saved[0]!.text).units).toBe('in');
    expect(saved[0]!.text).toContain('s_radius1=2.27,');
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
    choose('save', 'javatc');
    const losses = within(await screen.findByTestId('save-loss-dialog')).getByTestId(
      'save-loss-list',
    );
    expect(within(losses).getAllByRole('listitem')).toHaveLength(2);
    expect(losses).toHaveTextContent('The secondary follows a curved path');
    expect(losses).toHaveTextContent('Topload #2 has a shape JavaTC cannot represent exactly');
    expect(saved).toHaveLength(0);

    fireEvent.click(screen.getByTestId('save-loss-confirm'));
    expect(screen.queryByTestId('save-loss-dialog')).toBeNull();
    await waitFor(() => expect(saved).toHaveLength(1));
    const doc = parseJavaTc(saved[0]!.text);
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
    choose('save', 'javatc');
    await screen.findByTestId('save-loss-dialog');
    fireEvent.click(screen.getByTestId('save-loss-cancel'));
    expect(screen.queryByTestId('save-loss-dialog')).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(saved).toHaveLength(0);
    expect(screen.queryByTestId('topbar-notice')).toBeNull();
  });
});
