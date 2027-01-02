export type MapTheme = 'light' | 'dark';

export function parseMapTheme(raw: string | null | undefined): MapTheme {
  return raw === 'light' ? 'light' : 'dark';
}

export function mapThemeTokens(theme: MapTheme) {
  const dark = theme === 'dark';
  return {
    countryOutline: dark ? 'rgba(232, 163, 23, 0.92)' : 'rgba(180, 120, 20, 0.92)',
    regionOutline: dark ? 'rgba(210, 210, 210, 0.75)' : 'rgba(80, 80, 80, 0.75)',
    markerFill: '#e8a317',
    markerStroke: dark ? '#f5f5f5' : '#1a1a1a',
    popupBg: dark ? 'rgba(28, 28, 30, 0.95)' : 'rgba(255, 255, 255, 0.97)',
    popupText: dark ? '#f2f0eb' : '#1a1a1a',
  };
}

export function applyMapThemeToDocument(theme: MapTheme) {
  document.documentElement.dataset.mapTheme = theme;
}
