/**
 * Remembering that the visitor has read the AI-use disclaimer.
 *
 * The acknowledgement lives in localStorage, so it is per browser: a new
 * device, a private window or cleared site data shows the disclaimer again.
 * What is stored is the VERSION of the text that was acknowledged. Bump
 * DISCLAIMER_VERSION when the wording changes in a way worth re-reading and
 * every visitor sees it once more.
 */

export const DISCLAIMER_STORAGE_KEY = 'jstc.aiDisclaimer.acknowledged';

/** Version of the disclaimer's wording. */
export const DISCLAIMER_VERSION = 1;

/** Has this browser acknowledged the current wording? A browser that blocks
 *  storage reads as "no", so the disclaimer simply shows on each visit. */
export function isDisclaimerAcknowledged(): boolean {
  try {
    return window.localStorage.getItem(DISCLAIMER_STORAGE_KEY) === String(DISCLAIMER_VERSION);
  } catch {
    return false;
  }
}

/** Record that the current wording was acknowledged. A browser that blocks
 *  storage cannot remember, which only means the disclaimer shows again. */
export function acknowledgeDisclaimer(): void {
  try {
    window.localStorage.setItem(DISCLAIMER_STORAGE_KEY, String(DISCLAIMER_VERSION));
  } catch {
    // Nothing to do: there is nowhere to remember it.
  }
}
