/**
 * Review step of a JavaTC import. Shown when the file cannot be imported
 * without the user's say: it reports anything that will not be imported as
 * written, and collects the decisions JavaTC's model leaves open in JSTC -
 * a thickness for each zero-thickness disc and cylinder, and the simulation
 * domain when JavaTC's surroundings have no JSTC equivalent.
 */
import { useState } from 'react';

import type { JavaTcDocument } from '../javatc/document';
import {
  domainProblem,
  importJavaTc,
  thicknessProblem,
  type JavaTcImportPlan,
  type JavaTcImportResult,
  type SurroundingsQuestion,
} from '../javatc/import';
import { formatInput, parseQuantity, unitSymbol } from '../units/units';
import { Modal } from './Modal';

interface JavaTcImportDialogProps {
  fileName: string;
  document: JavaTcDocument;
  plan: JavaTcImportPlan;
  onCancel: () => void;
  onImport: (result: JavaTcImportResult) => void;
}

/** A length typed by the user: its text, and what the text means in metres
 *  (null with a reason while it does not parse). */
interface LengthEntry {
  text: string;
  metres: number | null;
  error: string | null;
}

const EMPTY_ENTRY: LengthEntry = { text: '', metres: null, error: null };

function readLength(text: string, unit: string): LengthEntry {
  if (text.trim() === '') return { ...EMPTY_ENTRY, text };
  const parsed = parseQuantity(text, 'length', unit);
  return parsed.ok
    ? { text, metres: parsed.value, error: null }
    : { text, metres: null, error: parsed.error };
}

function LengthInput({
  label,
  entry,
  problem,
  unit,
  testId,
  autoFocus,
  onChange,
}: {
  label: string;
  entry: LengthEntry;
  /** Why the parsed value cannot be used, if it parsed. */
  problem: string | null;
  unit: string;
  testId: string;
  autoFocus?: boolean;
  onChange: (entry: LengthEntry) => void;
}) {
  const message = entry.error ?? (entry.metres === null ? null : problem);
  return (
    <label className={message ? 'field field-invalid' : 'field'}>
      <span>{label}</span>
      <div className="quantity-input">
        <input
          type="text"
          inputMode="decimal"
          value={entry.text}
          data-testid={testId}
          data-autofocus={autoFocus ? '' : undefined}
          aria-invalid={message !== null}
          onChange={(e) => onChange(readLength(e.target.value, unit))}
        />
        <span className="quantity-unit">{unitSymbol(unit)}</span>
      </div>
      {message && <span className="field-error">{message}</span>}
    </label>
  );
}

/** JavaTC's own surroundings, one line per surface. */
function SurroundingsSummary({ question, unit }: { question: SurroundingsQuestion; unit: string }) {
  const length = (metres: number) => `${formatInput(metres, unit, 'length')} ${unitSymbol(unit)}`;
  return (
    <ul className="modal-list">
      <li>
        Ground plane:{' '}
        {question.groundPlaneRadius === null
          ? 'none'
          : `a disc of radius ${length(question.groundPlaneRadius)}`}
      </li>
      <li>
        Wall: {question.wallRadius === null ? 'none' : `radius ${length(question.wallRadius)}`}
      </li>
      <li>
        Ceiling:{' '}
        {question.ceilingHeight === null ? 'none' : `height ${length(question.ceilingHeight)}`}
      </li>
    </ul>
  );
}

export function JavaTcImportDialog({
  fileName,
  document,
  plan,
  onCancel,
  onImport,
}: JavaTcImportDialogProps) {
  const unit = document.units;
  const { thicknesses, surroundings, warnings } = plan;
  const prefill = (metres: number | null) =>
    metres === null ? EMPTY_ENTRY : readLength(formatInput(metres, unit, 'length'), unit);

  const [sameForAll, setSameForAll] = useState(thicknesses.length > 1);
  const [shared, setShared] = useState<LengthEntry>(EMPTY_ENTRY);
  const [individual, setIndividual] = useState<Record<string, LengthEntry>>({});
  const [radius, setRadius] = useState<LengthEntry>(() =>
    prefill(surroundings?.wallRadius ?? null),
  );
  const [height, setHeight] = useState<LengthEntry>(() =>
    prefill(surroundings?.ceilingHeight ?? null),
  );

  const entryFor = (id: string) => (sameForAll ? shared : (individual[id] ?? EMPTY_ENTRY));
  const problems = thicknesses.map((q) => {
    const { metres } = entryFor(q.id);
    return metres === null ? null : thicknessProblem(q, metres);
  });
  const thicknessesReady = thicknesses.every(
    (q, i) => entryFor(q.id).metres !== null && problems[i] === null,
  );

  const domain =
    radius.metres !== null && height.metres !== null
      ? { radius: radius.metres, height: height.metres }
      : null;
  const domainIssue = domain ? domainProblem(domain) : null;
  const domainReady = surroundings === null || (domain !== null && domainIssue === null);

  const submit = () => {
    onImport(
      importJavaTc(document, {
        thicknesses: Object.fromEntries(thicknesses.map((q) => [q.id, entryFor(q.id).metres ?? 0])),
        domain: surroundings === null ? null : domain,
      }),
    );
  };

  const hasQuestions = thicknesses.length > 0 || surroundings !== null;
  // The first problem among the objects sharing one thickness, if any.
  const sharedProblem = problems.find((p) => p !== null) ?? null;

  return (
    <Modal
      title="Import from JavaTC"
      testId="javatc-import-dialog"
      onDismiss={onCancel}
      actions={
        <>
          <button
            type="button"
            className="modal-btn"
            data-testid="javatc-import-cancel"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className="modal-btn primary"
            data-testid="javatc-import-confirm"
            data-autofocus={hasQuestions ? undefined : ''}
            disabled={!thicknessesReady || !domainReady}
            onClick={submit}
          >
            Import
          </button>
        </>
      }
    >
      <p className="muted" data-testid="javatc-import-file">
        {fileName}
      </p>

      {warnings.length > 0 && (
        <section className="modal-section modal-warning" data-testid="javatc-import-warnings">
          <h3>Not imported as written</h3>
          <ul className="modal-list">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </section>
      )}

      {thicknesses.length > 0 && (
        <section className="modal-section" data-testid="javatc-import-thicknesses">
          <h3>Thickness of discs and cylinders</h3>
          <p>
            JavaTC treats discs and cylinders as sheets with no thickness. JSTC solves the field
            around solid conductors, so each one needs a real thickness. The solid is centered on
            JavaTC's sheet: a disc grows equally above and below its height, a cylinder equally
            inside and outside its radius.
          </p>
          {thicknesses.length > 1 && (
            <label className="modal-check">
              <input
                type="checkbox"
                checked={sameForAll}
                data-testid="javatc-import-same-thickness"
                onChange={(e) => setSameForAll(e.target.checked)}
              />
              Use one thickness for all {thicknesses.length}
            </label>
          )}
          {sameForAll && thicknesses.length > 1 && (
            <LengthInput
              label="Thickness"
              entry={shared}
              problem={sharedProblem}
              unit={unit}
              testId="javatc-import-thickness-all"
              autoFocus
              onChange={setShared}
            />
          )}
          <ul className="modal-objects">
            {thicknesses.map((q, i) => (
              <li key={q.id}>
                <span>{q.description}</span>
                {!(sameForAll && thicknesses.length > 1) && (
                  <LengthInput
                    label="Thickness"
                    entry={entryFor(q.id)}
                    problem={problems[i] ?? null}
                    unit={unit}
                    testId={`javatc-import-thickness-${q.id}`}
                    autoFocus={i === 0}
                    onChange={(entry) => setIndividual((all) => ({ ...all, [q.id]: entry }))}
                  />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {surroundings !== null && (
        <section className="modal-section" data-testid="javatc-import-surroundings">
          <h3>Simulation domain</h3>
          <p>
            JSTC simulates the coil inside one grounded cylinder: a floor, a wall and a ceiling that
            share a single radius and height. This file describes its surroundings differently, so
            they cannot be carried over as they are:
          </p>
          <SurroundingsSummary question={surroundings} unit={unit} />
          <p>
            Choose the domain JSTC should use.
            {surroundings.wallRadius === null &&
              ' JavaTC treats a missing wall and ceiling as open space; JSTC needs a finite domain, and one several times the size of the coil behaves much like open space.'}
          </p>
          <div className="field-row">
            <LengthInput
              label="Domain radius"
              entry={radius}
              problem={domainIssue}
              unit={unit}
              testId="javatc-import-domain-radius"
              autoFocus={thicknesses.length === 0}
              onChange={setRadius}
            />
            <LengthInput
              label="Domain height"
              entry={height}
              problem={domainIssue}
              unit={unit}
              testId="javatc-import-domain-height"
              onChange={setHeight}
            />
          </div>
        </section>
      )}
    </Modal>
  );
}
