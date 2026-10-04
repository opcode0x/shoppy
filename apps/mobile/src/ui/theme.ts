import { useColorScheme } from "react-native";

const light = {
  background: "#F5F6F2", surface: "#FFFFFF", ink: "#172821",
  secondary: "#64736A", tertiary: "#829087", accent: "#216B51",
  accentSoft: "#E6F1E8", line: "#E7EBE5", field: "#F0F2EE",
  destructive: "#B13D39", shadow: "#173A2B",
};
const dark = {
  background: "#101714", surface: "#1B2520", ink: "#F2F6F0",
  secondary: "#ADBDB1", tertiary: "#8B9E90", accent: "#A0DDB5",
  accentSoft: "#263D30", line: "#344139", field: "#26332B",
  destructive: "#FF8E86", shadow: "#000000",
};

export function usePalette() { return useColorScheme() === "dark" ? dark : light; }
