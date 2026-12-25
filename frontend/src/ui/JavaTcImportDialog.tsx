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
import { formatInput, unitSymbol } from '../units/units';
import { QuantityInput } from './fields';
import { Modal } from './Modal';

interface JavaTcImportDialogProps {
  fileName: string;
  document: JavaTcDocument;
  plan: JavaTcImportPlan;
  onCancel: () => void;
  onImport: (result: JavaTcImportResult) => void;
}

/** A length the user has yet to enter. */
const UNSET = Number.NaN;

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
  const fileUnit = document.units;
  const { thicknesses, surroundings, warnings } = plan;

  // Every length starts in the file's unit; typing another unit into a field
  // switches that field, as in the parameter sidebar.
  const [units, setUnits] = useState<Record<string, string>>({});
  const unitOf = (field: string) => units[field] ?? fileUnit;
  const unitSetter = (field: string) => (unit: string) =>
    setUnits((all) => ({ ...all, [field]: unit }));

  const [sameForAll, setSameForAll] = useState(thicknesses.length > 1);
  const [shared, setShared] = useState(UNSET);
  const [individual, setIndividual] = useState<Record<string, number>>({});
  const [radius, setRadius] = useState(surroundings?.wallRadius ?? UNSET);
  const [height, setHeight] = useState(surroundings?.ceilingHeight ?? UNSET);

  const oneThickness = sameForAll && thicknesses.length > 1;
  const thicknessOf = (id: string) => (oneThickness ? shared : (individual[id] ?? UNSET));
  const problems = thicknesses.map((q) => {
    const thickness = thicknessOf(q.id);
    return Number.isNaN(thickness) ? null : thicknessProblem(q, thickness);
  });
  const thicknessesReady = thicknesses.every(
    (q, i) => !Number.isNaN(thicknessOf(q.id)) && problems[i] === null,
  );

  const domain = { radius, height };
  const domainEntered = !Number.isNaN(radius) && !Number.isNaN(height);
  const domainIssue = domainEntered ? domainProblem(domain) : null;
  const domainReady = surroundings === null || (domainEntered && domainIssue === null);

  const submit = () => {
    onImport(
      importJavaTc(document, {
        thicknesses: Object.fromEntries(thicknesses.map((q) => [q.id, thicknessOf(q.id)])),
        domain: surroundings === null ? null : domain,
      }),
    );
  };

  const hasQuestions = thicknesses.length > 0 || surroundings !== null;
  // The first problem among the objects sharing one thickness, if any.
  const sharedProblem = problems.find((p) => p !== null) ?? null;
  const thicknessField = (
    field: string,
    value: number,
    problem: string | null,
    onCommit: (v: number) => void,
  ) => (
    <QuantityInput
      label="Thickness"
      kind="length"
      value={value}
      onCommit={onCommit}
      unit={unitOf(field)}
      onUnitChange={unitSetter(field)}
      problem={problem}
      testId={`javatc-import-thickness-${field}`}
    />
  );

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
          {oneThickness && thicknessField('all', shared, sharedProblem, setShared)}
          <ul className="modal-objects">
            {thicknesses.map((q, i) => (
              <li key={q.id}>
                <span>{q.description}</span>
                {!oneThickness &&
                  thicknessField(q.id, thicknessOf(q.id), problems[i] ?? null, (thickness) =>
                    setIndividual((all) => ({ ...all, [q.id]: thickness })),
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
          <SurroundingsSummary question={surroundings} unit={fileUnit} />
          <p>
            Choose the domain JSTC should use.
            {surroundings.wallRadius === null &&
              ' JavaTC treats a missing wall and ceiling as open space; JSTC needs a finite domain, and one several times the size of the coil behaves much like open space.'}
          </p>
          <div className="field-row">
            <QuantityInput
              label="Domain radius"
              kind="length"
              value={radius}
              onCommit={setRadius}
              unit={unitOf('domain-radius')}
              onUnitChange={unitSetter('domain-radius')}
              problem={domainIssue}
              testId="javatc-import-domain-radius"
            />
            <QuantityInput
              label="Domain height"
              kind="length"
              value={height}
              onCommit={setHeight}
              unit={unitOf('domain-height')}
              onUnitChange={unitSetter('domain-height')}
              problem={domainIssue}
              testId="javatc-import-domain-height"
            />
          </div>
        </section>
      )}
    </Modal>
  );
}
