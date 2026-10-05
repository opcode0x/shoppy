import { useColorScheme } from "react-native";
import { palettes } from "./tokens";

export function usePalette() { return useColorScheme() === "dark" ? palettes.dark : palettes.light; }
