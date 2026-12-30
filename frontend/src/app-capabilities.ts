type BadgeNavigator = Navigator & {
  setAppBadge?: (contents?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
  vibrate?: (pattern: number | number[]) => boolean;
};

export async function syncPendingBadge(count: number): Promise<void> {
  if (typeof navigator === 'undefined') return;
  const browser = navigator as BadgeNavigator;
  try {
    if (count > 0 && browser.setAppBadge) await browser.setAppBadge(count);
    else if (count === 0 && browser.clearAppBadge) await browser.clearAppBadge();
  } catch {
    // Badging is progressive enhancement and may be denied by the browser.
  }
}

export function tapFeedback(): void {
  try { (navigator as BadgeNavigator).vibrate?.(8); } catch { /* Optional haptic feedback. */ }
}
