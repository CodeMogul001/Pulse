import { ThemeId, ThemePreset } from '../types/trading';

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'dark',
    name: 'Dark',
    description: 'Near-black terminal canvas',
    defaultAccent: '#2E5CFF',
    isLight: false,
  },
  {
    id: 'midnight',
    name: 'Midnight',
    description: 'Deep carbon obsidian',
    defaultAccent: '#3B82F6',
    isLight: false,
  },
  {
    id: 'soft-navy',
    name: 'Soft Navy',
    description: 'Calm slate-navy depth',
    defaultAccent: '#14B8A6',
    isLight: false,
  },
  {
    id: 'minimal',
    name: 'Minimal',
    description: 'Clean architectural paper',
    defaultAccent: '#2E5CFF',
    isLight: true,
  },
];

export const ACCENT_SWATCHES = [
  { label: 'Polymarket Blue', hex: '#2E5CFF' },
  { label: 'Soft Teal', hex: '#14B8A6' },
  { label: 'Cobalt', hex: '#3B82F6' },
  { label: 'Slate Indigo', hex: '#6366F1' },
  { label: 'Emerald', hex: '#16A34A' },
  { label: 'Amber', hex: '#D97706' },
];

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(46, 92, 255, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getContrastInk(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#ffffff';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.64 ? '#0a0c0f' : '#ffffff';
}

export function applyTheme(themeId: ThemeId, customAccent?: string | null) {
  const root = document.documentElement;
  root.setAttribute('data-theme', themeId);
  const preset = THEME_PRESETS.find((t) => t.id === themeId) || THEME_PRESETS[0];

  if (preset.isLight) {
    root.classList.remove('dark');
  } else {
    root.classList.add('dark');
  }

  const accent = customAccent || preset.defaultAccent;
  root.style.setProperty('--accent', accent);
  root.style.setProperty('--accent-ink', getContrastInk(accent));
  root.style.setProperty('--accent-soft', hexToRgba(accent, preset.isLight ? 0.1 : 0.14));
  root.style.setProperty('--card-glow', hexToRgba(accent, preset.isLight ? 0.08 : 0.12));
}
