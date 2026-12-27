/**
 * Confirmation shown before saving in a format that cannot hold everything
 * in the coil: it lists exactly what the file will be missing and lets the
 * user back out.
 */
import { Modal } from './Modal';

interface SaveLossDialogProps {
  /** Name of the format being saved in ("JavaTC"). */
  formatName: string;
  /** One sentence per part of the coil the file leaves out (never empty). */
  losses: string[];
  onCancel: () => void;
  onConfirm: () => void;
}

export function SaveLossDialog({ formatName, losses, onCancel, onConfirm }: SaveLossDialogProps) {
  return (
    <Modal
      title={`Export to ${formatName}`}
      testId="save-loss-dialog"
      onDismiss={onCancel}
      actions={
        <>
          <button
            type="button"
            className="modal-btn"
            data-testid="save-loss-cancel"
            onClick={onCancel}
          >
            Never mind
          </button>
          <button
            type="button"
            className="modal-btn primary"
            data-testid="save-loss-confirm"
            data-autofocus
            onClick={onConfirm}
          >
            Export anyway
          </button>
        </>
      }
    >
      <p>
        {formatName} cannot describe everything in this coil. Parts it has no exact form for are
        left out of the file rather than approximated:
      </p>
      <ul className="modal-list" data-testid="save-loss-list">
        {losses.map((loss) => (
          <li key={loss}>{loss}</li>
        ))}
      </ul>
      <p className="muted">
        Everything else is written exactly. Your coil in JSTC is not changed; save it as a JSTC file
        to keep a complete copy.
      </p>
    </Modal>
  );
}
