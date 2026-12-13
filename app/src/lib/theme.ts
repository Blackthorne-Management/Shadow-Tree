// Shadow Tree wears the member's Shadow Routine theme. The ten themes, their colours
// and header scenes are copied from Shadow (src/styles.css, src/lib/themes.ts there);
// keep them in step. The member's choice is read from Shadow (tree.my_shadow_theme())
// and kept on the device for the next launch. Washi is the default, as in Shadow.
import { createContext, useContext } from 'react';
import type { ImageSourcePropType } from 'react-native';

export type ThemeId = 'washi' | 'sakura' | 'aizome' | 'mountain' | 'sky' | 'forest' | 'ocean' | 'night' | 'swamp' | 'ember';

export interface Theme {
  id: ThemeId;
  name: string;
  mode: 'light' | 'dark';
  outer: string; paper: string; paper2: string; field: string;   // page
  ink: string; inkMuted: string; inkLine: string;                  // text on the page
  panel: string; panel2: string; panelLine: string;                // cards
  onPanel: string; onPanelMuted: string;                           // text on cards
  accent: string; accentInk: string;                               // used sparingly
  jade: string; stone: string; coral: string; amber: string; gold: string;
  radius: { lg: number; md: number; sm: number; pill: number };
  scene: ImageSourcePropType;
}

// Shadow's two bases: Torii (dark) and Washi (light)
const DARK = {
  mode: 'dark' as const,
  outer: '#000', paper: '#000', paper2: '#151515', field: '#0c0c0c',
  ink: '#f5f3ee', inkMuted: '#858280', inkLine: 'rgba(245, 243, 238, 0.16)',
  panel: '#0b0b0b', panel2: '#1c1c1c', panelLine: 'rgba(245, 243, 238, 0.13)',
  onPanel: '#f5f3ee', onPanelMuted: '#858280',
  accent: '#c3342b', accentInk: '#fff',
  jade: '#7fae8b', stone: '#6b6966', coral: '#e0493d', amber: '#d9a441', gold: '#e8b923',
  radius: { lg: 6, md: 4, sm: 3, pill: 2 },
};
const LIGHT = {
  ...DARK,
  mode: 'light' as const,
  outer: '#d9d2c3', paper: '#ebe5d8', paper2: '#ddd6c7', field: '#f6f2ea',
  ink: '#121212', inkMuted: '#6e695f', inkLine: 'rgba(18, 18, 18, 0.2)',
  panel: '#111113', panel2: '#26262a', panelLine: 'rgba(239, 233, 221, 0.14)',
  onPanel: '#efe9dd', onPanelMuted: '#9a958c',
  stone: '#8a877f',
  radius: { lg: 18, md: 14, sm: 12, pill: 999 },
};

type Skin = Partial<Theme> & { name: string; scene: ImageSourcePropType };
const SKINS: Record<ThemeId, [typeof DARK | typeof LIGHT, Skin]> = {
  washi: [LIGHT, { name: 'Washi', scene: require('../../assets/themes/scene-washi.webp') }],
  sakura: [LIGHT, { name: 'Sakura', outer: '#e9dadd', paper: '#f6eef0', paper2: '#ecdfe2', field: '#fbf6f7', panel: '#1c1418', panel2: '#2d2127', accent: '#c9477c', accentInk: '#fff', scene: require('../../assets/themes/scene-sakura.webp') }],
  aizome: [LIGHT, { name: 'Aizome', outer: '#dfe3eb', paper: '#eef0f4', paper2: '#e1e5ed', field: '#f7f8fb', panel: '#0f1526', panel2: '#1f2940', accent: '#2f4b8f', accentInk: '#fff', scene: require('../../assets/themes/scene-aizome.webp') }],
  mountain: [LIGHT, { name: 'Mountain', outer: '#dde3e8', paper: '#eef1f3', paper2: '#e1e6ea', field: '#f8fafb', panel: '#111a22', panel2: '#223140', accent: '#2f79ad', accentInk: '#fff', scene: require('../../assets/themes/scene-mountain.webp') }],
  sky: [LIGHT, { name: 'Sky', outer: '#d9e6f1', paper: '#eaf2f8', paper2: '#dce7f1', field: '#f6fafd', panel: '#0f1a26', panel2: '#1f3044', accent: '#c08415', accentInk: '#1b1300', scene: require('../../assets/themes/scene-sky.webp') }],
  forest: [LIGHT, { name: 'Forest', outer: '#dde3d6', paper: '#eef1e8', paper2: '#e0e6d8', field: '#f8faf4', panel: '#121a14', panel2: '#223027', accent: '#3c7f52', accentInk: '#fff', scene: require('../../assets/themes/scene-forest.webp') }],
  ocean: [DARK, { name: 'Ocean', outer: '#040b12', paper: '#07131f', paper2: '#0f2132', field: '#0a1826', panel: '#0b1a29', panel2: '#15293c', accent: '#3fcfb6', accentInk: '#03211b', scene: require('../../assets/themes/scene-ocean.webp') }],
  night: [DARK, { name: 'Night', outer: '#04050f', paper: '#07081a', paper2: '#12142c', field: '#0b0c22', panel: '#0d0f24', panel2: '#1a1d3a', accent: '#a58cf5', accentInk: '#140a33', scene: require('../../assets/themes/scene-night.webp') }],
  swamp: [DARK, { name: 'Swamp', outer: '#070b08', paper: '#0c130e', paper2: '#16211a', field: '#0f1812', panel: '#111b14', panel2: '#1c2a21', accent: '#b6dc4a', accentInk: '#182300', scene: require('../../assets/themes/scene-swamp.webp') }],
  ember: [DARK, { name: 'Ember', outer: '#0b0706', paper: '#120c0a', paper2: '#221714', field: '#170f0d', panel: '#1a1210', panel2: '#2a1d19', accent: '#ff7a2f', accentInk: '#2a0e00', scene: require('../../assets/themes/scene-ember.webp') }],
};

export const THEME_IDS = Object.keys(SKINS) as ThemeId[];
export const isThemeId = (v: unknown): v is ThemeId => typeof v === 'string' && v in SKINS;

export function themeFor(id: string | null | undefined): Theme {
  const key: ThemeId = isThemeId(id) ? id : 'washi';
  const [base, skin] = SKINS[key];
  return { ...base, ...skin, id: key } as Theme;
}

// Inter Tight, the font Shadow uses. Loaded in the root layout.
export const font = {
  light: 'InterTight_300Light',
  regular: 'InterTight_400Regular',
  medium: 'InterTight_500Medium',
  semibold: 'InterTight_600SemiBold',
};

export const space = (n: number) => n * 4;

// ---------------------------------------------------------------------------
// Context: the theme, and which surface we're drawing on (the page or a card),
// so text and lines pick the right colour on light themes (dark cards on paper).
// ---------------------------------------------------------------------------
export const ThemeContext = createContext<Theme>(themeFor('washi'));
export const SurfaceContext = createContext<'page' | 'panel'>('page');

export const useTheme = () => useContext(ThemeContext);

/** Colours for whatever surface this component sits on. */
export function useInk() {
  const t = useTheme();
  const surface = useContext(SurfaceContext);
  const panel = surface === 'panel';
  return {
    t,
    panel,
    text: panel ? t.onPanel : t.ink,
    dim: panel ? t.onPanelMuted : t.inkMuted,
    line: panel ? t.panelLine : t.inkLine,
    fill: panel ? t.panel2 : t.field,
    status: statusColors(t, panel),
  };
}

/** Skill states, drawn from the theme's own band colours. Passed is solid ink; the
 *  accent stays for actions, as in Shadow. */
export function statusColors(t: Theme, onPanel = true): Record<string, string> {
  return {
    passed: onPanel ? t.onPanel : t.ink,
    claimed: t.gold,
    available: t.jade,
    dimmed: t.amber,
    locked: t.stone,
  };
}
