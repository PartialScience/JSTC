# JSTC Frontend

Interactive Tesla-coil designer: a geometry editor over the JSTC simulation
API. Built with Vite + React + TypeScript, Konva (canvas editor), Zustand
(state), TanStack Query (API orchestration), and Recharts (results).

## Layout

- **Top (100vh)** — the editor. A left parameter column (every coil
  parameter, editable, synced live) and a right interactive canvas showing
  the coil as a mirrored (r, z) cross-section. A toolbar places new
  components (secondary, primary, topload, ground). Drag handles to move
  endpoints; right-click for a context menu (exact point entry, delete).
- **Below (scroll)** — results: secondary/primary/coupling/coupled output
  cards, the primary input-impedance sweep chart, and SPICE export.

## Architecture notes

- **Types are generated** from the backend's OpenAPI (`npm run gen:api` →
  `src/api/schema.ts`), so the coil the UI edits is exactly the schema the
  backend validates.
- **The Viewport** (`src/editor/viewport.ts`) is the single world↔screen
  transform every layer shares. The future field-solve overlay slots in as
  a background layer behind the Konva geometry, using this same transform.
- **Caching contract**: `useAnalysis` holds the geometric matrix bundle and
  reuses it for every fast call; a 409 (stale bundle) transparently
  refetches `/simulation/matrices`. Cheap edits (materials, tank cap,
  unit scale) reuse the bundle in milliseconds.

## Opening and saving coils

The top bar's Open and Save menus list every coil file format. The bar knows
the open and save flows, not the formats:

- **`src/files/coilFormat.ts`** is the contract a format implements: how to
  read a file's text into a session, how to write a session as text, and how
  it labels itself. Reading may return a review to show first (JavaTC asks for
  disc thicknesses); writing returns what it had to leave out, which the bar
  confirms with the user before saving.
- **`src/files/registry.ts`** lists the formats. Adding one means
  implementing `CoilFormat` and adding it here; `coilFormat.test.ts` then
  checks it against the contract automatically.
- **`src/files/fileAccess.ts`** talks to the browser. Opening is the
  ordinary file chooser everywhere. Saving goes through
  [`browser-fs-access`](https://github.com/GoogleChromeLabs/browser-fs-access):
  Chrome and Edge get a real save dialog, pre-filled with the name of the file
  last opened or saved and opened on the folder of the last save, so saving
  over a file while editing is one confirm. Firefox and Safari give web pages
  no save dialog, so there a save is a download under that same name.

### Surviving a refresh

`src/state/autosave.ts` saves the session (coil, results, display units) in
the same envelope as a `.jstc` file. Each tab keeps its own copy in
`sessionStorage`, so a refresh restores it and two tabs never overwrite each
other; the most recently edited session is also kept in `localStorage`, which
is what a new tab or a later visit starts from. Tabs do not sync live, and
undo history is not kept.

## JavaTC import and export

The JavaTC format (`src/javatc/format.tsx`) is built from these pieces:

| File | Role |
| --- | --- |
| `document.ts` | A JavaTC file's contents, in its own units, with the meaning JavaTC gives each field. |
| `parse.ts` / `serialize.ts` | File text to document and back (JavaTC 13.x and JavaTC 3D load files, and the older load script). |
| `rules.ts` | JavaTC's own constants and acceptance tests (AWG sizes, object limits, what it refuses to run). |
| `import.ts` | Document to JSTC coil. |
| `export.ts` | JSTC coil to document. |
| `format.tsx` | The `CoilFormat` that plugs the above into the top bar. |

Two rules govern the translation:

- **Import reproduces JavaTC's geometry.** Every winding, toroid and sphere
  lands where JavaTC's documentation places it. What JavaTC leaves open in
  JSTC is asked of the user, never guessed: a thickness for each
  zero-thickness disc and cylinder, and the simulation domain when JavaTC's
  surroundings are not one grounded cylinder. The only value ever invented
  is JSTC's default secondary, for a file that has none, and the import
  review says so.
- **Export never approximates.** A part of the coil is written only when
  JavaTC can represent it exactly; otherwise it is left out and named in a
  confirmation dialog before anything is saved.

Several JavaTC file keys do not mean what their names suggest (`t.inner` is
a toroid's tube diameter, `c.radius` a cylinder's diameter, a ribbon
primary's heights its bottom edge). The reference data in
`src/javatc/__fixtures__/` was produced by JavaTC's own code, and the tests
check the importer against it; `api/tests/api/test_javatc_import.py` then
solves the imported JavaTC demo coil and compares it with JavaTC's results.

## Scripts

```bash
npm run dev        # dev server (proxies /simulation to the backend :8420)
npm run build      # typecheck + production build
npm run typecheck  # tsc --noEmit
npm run lint       # eslint
npm run test       # vitest unit tests
npm run test:e2e   # playwright (run under xvfb in headless containers)
npm run gen:api    # regenerate API types from ./openapi.json
```

E2E tests mock the backend via route interception, so they never wait on
the real FEM solve. In a headless container, run them under a virtual
display: `xvfb-run -a npm run test:e2e`.
