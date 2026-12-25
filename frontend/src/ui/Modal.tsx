/**
 * A modal dialog: a centered panel over a dimmed backdrop that holds focus
 * until it is dismissed.
 *
 * The backdrop does not dismiss on click - dialogs here ask for a decision,
 * and a stray click should not make it for the user. Escape dismisses when
 * the dialog is given an `onDismiss`; leave it out for a dialog that must be
 * answered.
 */
import { useEffect, useId, useRef, type ReactNode } from 'react';

interface ModalProps {
  title: string;
  children: ReactNode;
  /** The dialog's actions, laid out right-aligned under the body. */
  actions: ReactNode;
  /** Called on Escape. Omit to require an answer through `actions`. */
  onDismiss?: () => void;
  testId?: string;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), ' +
  'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Modal({ title, children, actions, onDismiss, testId }: ModalProps) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement | null>(null);

  // Move focus into the dialog on open and hand it back on close.
  useEffect(() => {
    const previous = document.activeElement;
    const node = panel.current;
    // Prefer the action marked as the default; otherwise the first control,
    // or the panel itself when the dialog has none.
    const target =
      node?.querySelector<HTMLElement>('[data-autofocus]') ??
      node?.querySelector<HTMLElement>(FOCUSABLE) ??
      node;
    target?.focus();
    return () => {
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape' && onDismiss) {
      e.stopPropagation();
      onDismiss();
      return;
    }
    if (e.key !== 'Tab') return;
    // Keep Tab cycling inside the dialog.
    const focusable = Array.from(panel.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) {
      e.preventDefault();
      return;
    }
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === panel.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="modal-backdrop">
      <div
        ref={panel}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-testid={testId}
        onKeyDown={onKeyDown}
      >
        <h2 id={titleId} className="modal-title">
          {title}
        </h2>
        <div className="modal-body">{children}</div>
        <div className="modal-actions">{actions}</div>
      </div>
    </div>
  );
}
