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
  minimapMask: string;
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
  minimapMask: 'rgba(18, 18, 18, 0.85)',
};

const LIGHT: TreeThemeTokens = {
  canvasBg: '#f7f6f3',
  canvasBorder: 'rgba(55, 48, 40, 0.22)',
  canvasInsetShadow: 'inset 0 0 60px rgba(0, 0, 0, 0.05)',
  dotGrid: 'rgba(55, 48, 40, 0.1)',
  ink: '#1a1a1c',
  /** Warm charcoal — readable on cream, not pale gold */
  edge: '#4a4236',
  edgeSpine: '#2a2318',
  handleBorder: 'rgba(42, 35, 24, 0.65)',
  handleFill: '#f0eeea',
  avatarBg: '#ffffff',
  badgeBg: '#f0eeea',
  minimapMask: 'rgba(247, 246, 243, 0.88)',
};

export function treeThemeTokens(theme: TreeTheme): TreeThemeTokens {
  return theme === 'light' ? LIGHT : DARK;
}

export function parseTreeTheme(raw: string | null | undefined): TreeTheme {
  return raw === 'light' ? 'light' : 'dark';
}

export function treeThemeFromDom(): TreeTheme {
  if (typeof document === 'undefined') return 'dark';
  const fromDataset = document.documentElement.dataset.treeTheme;
  if (fromDataset === 'light' || fromDataset === 'dark') return fromDataset;
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}
