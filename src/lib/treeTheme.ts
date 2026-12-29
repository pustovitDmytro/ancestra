export type TreeTheme = 'light' | 'dark';

export type TreeThemeTokens = {
  canvasBg: string;
  canvasBorder: string;
  canvasInsetShadow: string;
  dotGrid: string;
  ink: string;
  edge: string;
  edgeSpine: string;
  handleBorder: string;
  handleFill: string;
  avatarBg: string;
  badgeBg: string;
};

const DARK: TreeThemeTokens = {
  canvasBg: '#121212',
  canvasBorder: 'rgba(197, 160, 89, 0.25)',
  canvasInsetShadow: 'inset 0 0 80px rgba(0, 0, 0, 0.45)',
  dotGrid: 'rgba(197, 160, 89, 0.11)',
  ink: '#ffffff',
  edge: '#C5A059',
  edgeSpine: '#E8C878',
  handleBorder: 'rgba(197, 160, 89, 0.8)',
  handleFill: '#121212',
  avatarBg: '#1a1a1a',
  badgeBg: '#121212',
};

const LIGHT: TreeThemeTokens = {
  canvasBg: '#f7f6f3',
  canvasBorder: 'rgba(154, 123, 60, 0.35)',
  canvasInsetShadow: 'inset 0 0 60px rgba(0, 0, 0, 0.06)',
  dotGrid: 'rgba(120, 100, 60, 0.12)',
  ink: '#1c1c1e',
  edge: '#9a7b3c',
  edgeSpine: '#7a5f1e',
  handleBorder: 'rgba(122, 95, 30, 0.75)',
  handleFill: '#f7f6f3',
  avatarBg: '#ffffff',
  badgeBg: '#ffffff',
};

export function treeThemeTokens(theme: TreeTheme): TreeThemeTokens {
  return theme === 'light' ? LIGHT : DARK;
}

export function parseTreeTheme(raw: string | null | undefined): TreeTheme {
  return raw === 'light' ? 'light' : 'dark';
}

export function treeThemeFromDom(): TreeTheme {
  if (typeof document === 'undefined') return 'dark';
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}
