/**
 * The AI-use disclaimer: a personal note from the author, shown when the
 * page loads until the visitor asks not to see it again.
 *
 * "Don't show this again" is ticked by default; closing with it ticked
 * records the acknowledgement (see state/aiDisclaimer.ts). Closing with it
 * unticked, or with Escape, only hides the note until the next visit.
 */
import { useState } from 'react';

import { acknowledgeDisclaimer, isDisclaimerAcknowledged } from '../state/aiDisclaimer';
import { Modal } from './Modal';

export function AiDisclaimer() {
  const [open, setOpen] = useState(() => !isDisclaimerAcknowledged());
  const [dontShowAgain, setDontShowAgain] = useState(true);

  if (!open) return null;

  const close = () => {
    if (dontShowAgain) acknowledgeDisclaimer();
    setOpen(false);
  };

  return (
    <Modal
      title="AI Use Disclaimer"
      testId="ai-disclaimer"
      onDismiss={() => setOpen(false)}
      actions={
        <>
          <label className="modal-check disclaimer-remember">
            <input
              type="checkbox"
              checked={dontShowAgain}
              data-testid="ai-disclaimer-remember"
              onChange={(e) => setDontShowAgain(e.target.checked)}
            />
            Don't show this again
          </label>
          <button
            type="button"
            className="modal-btn primary"
            data-testid="ai-disclaimer-close"
            data-autofocus
            onClick={close}
          >
            I understand
          </button>
        </>
      }
    >
      <div className="disclaimer-note">
        <p>
          Hey, just wanted to give a quick explanation about what is and isn't vibe coded in this
          project. As you can probably tell, the UI is pretty much entirely vibe coded. But this
          entire app certainly wasn't a careless "Hey Claude, make me a Tesla coil calculator". It
          is the result of many, <em>many</em> hours of work, math, and careful review. I also wrote
          the core foundation of the Python backend (i.e. the important part which actually does the
          math) mostly by hand to ensure AI had a good codebase foundation to work on, and so it
          would continue writing well-structured code to minimize bugs. Additionally, all of the
          results are directly checked against the legacy JavaTC application with unit tests in the
          codebase, and all new features are given warnings when they have less community validation
          behind them.
        </p>
        <p className="disclaimer-summary">
          <span className="disclaimer-summary-label">TLDR:</span> This app was made in part using
          AI, but a <strong>ton</strong> of work was put into it to make sure it isn't slop and that
          it can be a useful tool for the community.
        </p>
        <p className="disclaimer-signature">
          Happy coiling,
          <br />~
          <a href="https://partialscience.com" target="_blank" rel="noreferrer noopener">
            Collin
          </a>
        </p>
      </div>
    </Modal>
  );
}
