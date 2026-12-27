import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import {
  DISCLAIMER_STORAGE_KEY,
  DISCLAIMER_VERSION,
  acknowledgeDisclaimer,
  isDisclaimerAcknowledged,
} from '../state/aiDisclaimer';
import { AiDisclaimer } from './AiDisclaimer';

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const stored = () => window.localStorage.getItem(DISCLAIMER_STORAGE_KEY);

describe('the disclaimer acknowledgement', () => {
  it('is absent on a first visit and present once recorded', () => {
    expect(isDisclaimerAcknowledged()).toBe(false);
    acknowledgeDisclaimer();
    expect(isDisclaimerAcknowledged()).toBe(true);
    expect(stored()).toBe(String(DISCLAIMER_VERSION));
  });

  it('does not carry over to a different version of the wording', () => {
    window.localStorage.setItem(DISCLAIMER_STORAGE_KEY, String(DISCLAIMER_VERSION - 1));
    expect(isDisclaimerAcknowledged()).toBe(false);
  });

  it('reads as unacknowledged, without throwing, when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => acknowledgeDisclaimer()).not.toThrow();
    expect(isDisclaimerAcknowledged()).toBe(false);
  });
});

describe('AiDisclaimer', () => {
  it('shows the note on a first visit, with "don\'t show again" ticked', () => {
    render(<AiDisclaimer />);
    const dialog = screen.getByRole('dialog', { name: 'AI Use Disclaimer' });
    expect(dialog).toHaveTextContent("what is and isn't vibe coded in this project");
    expect(dialog).toHaveTextContent('TLDR: This app was made in part using AI');
    expect(dialog).toHaveTextContent('Happy coiling,');
    expect(screen.getByRole('link', { name: 'Collin' })).toHaveAttribute(
      'href',
      'https://partialscience.com',
    );
    expect(screen.getByTestId('ai-disclaimer-remember')).toBeChecked();
    // Nothing is remembered until the visitor closes it.
    expect(stored()).toBeNull();
  });

  it('remembers the acknowledgement when closed with the box ticked', () => {
    const { unmount } = render(<AiDisclaimer />);
    fireEvent.click(screen.getByTestId('ai-disclaimer-close'));
    expect(screen.queryByTestId('ai-disclaimer')).toBeNull();
    expect(isDisclaimerAcknowledged()).toBe(true);

    // The next visit does not show it.
    unmount();
    render(<AiDisclaimer />);
    expect(screen.queryByTestId('ai-disclaimer')).toBeNull();
  });

  it('closes without remembering when the box is unticked', () => {
    const { unmount } = render(<AiDisclaimer />);
    fireEvent.click(screen.getByTestId('ai-disclaimer-remember'));
    fireEvent.click(screen.getByTestId('ai-disclaimer-close'));
    expect(screen.queryByTestId('ai-disclaimer')).toBeNull();
    expect(stored()).toBeNull();

    // The next visit shows it again.
    unmount();
    render(<AiDisclaimer />);
    expect(screen.getByTestId('ai-disclaimer')).toBeInTheDocument();
  });

  it('closes on Escape without remembering', () => {
    render(<AiDisclaimer />);
    fireEvent.keyDown(screen.getByTestId('ai-disclaimer'), { key: 'Escape' });
    expect(screen.queryByTestId('ai-disclaimer')).toBeNull();
    expect(stored()).toBeNull();
  });

  it('still closes when the browser blocks storage', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    render(<AiDisclaimer />);
    fireEvent.click(screen.getByTestId('ai-disclaimer-close'));
    expect(screen.queryByTestId('ai-disclaimer')).toBeNull();
  });

  it('puts focus on the acknowledge button', () => {
    render(<AiDisclaimer />);
    expect(screen.getByTestId('ai-disclaimer-close')).toHaveFocus();
  });
});
