import { readFileSync } from 'node:fs';
import path from 'node:path';

import { theme } from '@actual-app/components/theme';
import {
  darkThemeCss,
  deriveAccentCss,
  lightThemeCss,
  midnightThemeCss,
} from '@actual-app/components/themes';

// Vitest does not load CSS, so read fiwell.css from disk.
const fiwellCss = readFileSync(path.join(__dirname, 'fiwell.css'), 'utf8');
const derivedCss = deriveAccentCss('light', fiwellCss) ?? '';

function declaredTokens(css: string) {
  return new Set(
    Array.from(css.matchAll(/(--color-[A-Za-z0-9]+)\s*:/g), match => match[1]),
  );
}

function referencedTokens(values: string[]) {
  return values.flatMap(value =>
    Array.from(value.matchAll(/var\((--color-[A-Za-z0-9]+)/g), m => m[1]),
  );
}

describe('Fiwell theme', () => {
  it('sets every color token an Actual theme has', () => {
    const fiwellTokens = declaredTokens(`${fiwellCss}\n${derivedCss}`);
    const actualTokens = new Set([
      ...declaredTokens(lightThemeCss),
      ...declaredTokens(darkThemeCss),
      ...declaredTokens(midnightThemeCss),
      ...referencedTokens(Object.values(theme)),
    ]);

    const missing = [...actualTokens].filter(token => !fiwellTokens.has(token));

    expect(actualTokens.size).toBeGreaterThan(200);
    expect(missing).toEqual([]);
  });

  it('uses no purple from the Actual palette', () => {
    expect(fiwellCss).toContain('--color-pageBackground:');
    expect(fiwellCss).not.toMatch(/--palette-purple/);
  });
});
