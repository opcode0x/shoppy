import { designTokens } from "@shoppy/shared/design";
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
  xxxl: 36,
} as const;
export const radius = designTokens.radius;
export const typeScale = designTokens.typography;
export const motion = designTokens.motion;
export const palettes = { light: designTokens.light, dark: designTokens.dark };
export type Palette = typeof palettes.light;
