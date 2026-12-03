import { deriveAccentCss, lightThemeCss } from '@actual-app/components/themes';

import fiwellCss from './fiwell.css?inline';

/**
 * The Fiwell theme. fiwell.css sets every color token itself, apart from
 * the ones Actual derives from the accent color, which are worked out here
 * from the Fiwell navy accent. The light theme goes first only as a
 * fallback for tokens Actual adds before fiwell.css catches up
 * (fiwell.test.ts flags those).
 */
export const fiwellThemeCss = [
  lightThemeCss,
  fiwellCss,
  deriveAccentCss('light', fiwellCss),
]
  .filter(Boolean)
  .join('\n');
