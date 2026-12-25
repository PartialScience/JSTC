/**
 * Confirmation shown before exporting a coil JavaTC cannot fully represent:
 * it lists exactly what the JavaTC file will be missing and lets the user
 * back out.
 */
import { Modal } from './Modal';

interface JavaTcExportDialogProps {
  /** One sentence per part of the coil the file leaves out (never empty). */
  losses: string[];
  onCancel: () => void;
  onConfirm: () => void;
}

export function JavaTcExportDialog({ losses, onCancel, onConfirm }: JavaTcExportDialogProps) {
  return (
    <Modal
      title="Export to JavaTC"
      testId="javatc-export-dialog"
      onDismiss={onCancel}
      actions={
        <>
          <button
            type="button"
            className="modal-btn"
            data-testid="javatc-export-cancel"
            onClick={onCancel}
          >
            Never mind
          </button>
          <button
            type="button"
            className="modal-btn primary"
            data-testid="javatc-export-confirm"
            data-autofocus
            onClick={onConfirm}
          >
            Export anyway
          </button>
        </>
      }
    >
      <p>
        JavaTC cannot describe everything in this coil. Parts it has no exact form for are left out
        of the file rather than approximated:
      </p>
      <ul className="modal-list" data-testid="javatc-export-losses">
        {losses.map((loss) => (
          <li key={loss}>{loss}</li>
        ))}
      </ul>
      <p className="muted">
        Everything else is written exactly. Your coil in JSTC is not changed; use Export to JSTC
        Format to keep a complete copy.
      </p>
    </Modal>
  );
}
