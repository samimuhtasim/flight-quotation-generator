/**
 * Light or dark. index.html sets `data-theme` on the page before it is drawn, from
 * the saved choice or the computer's setting. This keeps the header button in step.
 */
import { useEffect, useState } from 'react';

export type Theme = 'light' | 'dark';

const THEME_KEY = 'fqg.theme';

export const currentTheme = (): Theme => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

export function chooseTheme(theme: Theme) {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // The choice still applies until the page is closed.
  }
  document.documentElement.dataset.theme = theme;
}

/** The theme on screen, and a way to switch to the other one. */
export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState(currentTheme);
  useEffect(() => {
    // The computer can switch on its own, for example at sunset.
    const observer = new MutationObserver(() => setTheme(currentTheme()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);
  return [theme, () => chooseTheme(theme === 'dark' ? 'light' : 'dark')];
}
