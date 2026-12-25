/**
 * A button that opens a short menu of actions beneath it. Choosing an action
 * runs it and closes the menu; clicking elsewhere or pressing Escape closes
 * it without acting.
 */
import { useState } from 'react';

export interface MenuAction {
  id: string;
  label: string;
  onSelect: () => void;
}

interface MenuButtonProps {
  label: string;
  actions: MenuAction[];
  /** Class of the trigger button, so it matches the bar it sits in. */
  className: string;
  /** Test id of the trigger; each action gets `${testId}-${action.id}`. */
  testId: string;
}

export function MenuButton({ label, actions, className, testId }: MenuButtonProps) {
  const [open, setOpen] = useState(false);

  return (
    <div
      className="menu-button"
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false);
      }}
    >
      <button
        type="button"
        className={className}
        data-testid={testId}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {label} ▾
      </button>
      {open && (
        <>
          <div className="dropdown-backdrop" onClick={() => setOpen(false)} />
          <div className="dropdown-menu" role="menu" data-testid={`${testId}-menu`}>
            {actions.map((action) => (
              <button
                key={action.id}
                type="button"
                role="menuitem"
                className="dropdown-item"
                data-testid={`${testId}-${action.id}`}
                onClick={() => {
                  setOpen(false);
                  action.onSelect();
                }}
              >
                {action.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
