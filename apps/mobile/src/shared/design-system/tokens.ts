/** Shared visual language for every mobile feature. */
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28, xxxl: 36 } as const;
export const radius = { control: 14, card: 18, sheet: 24, pill: 999 } as const;
export const typeScale = {
  caption: 13,
  body: 16,
  title: 21,
  display: 34,
} as const;
export const motion = { quick: 160, standard: 220, emphasis: 320 } as const;

export const palettes = {
  light: {
    background: "#F5F6F2", surface: "#FFFFFF", ink: "#172821",
    secondary: "#64736A", tertiary: "#829087", accent: "#216B51",
    accentSoft: "#E6F1E8", line: "#E7EBE5", field: "#F0F2EE",
    destructive: "#B13D39", shadow: "#173A2B",
  },
  dark: {
    background: "#101714", surface: "#1B2520", ink: "#F2F6F0",
    secondary: "#ADBDB1", tertiary: "#8B9E90", accent: "#A0DDB5",
    accentSoft: "#263D30", line: "#344139", field: "#26332B",
    destructive: "#FF8E86", shadow: "#000000",
  },
} as const;

export type Palette = typeof palettes.light;
