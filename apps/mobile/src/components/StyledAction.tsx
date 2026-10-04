import { Pressable, StyleSheet } from "react-native";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import * as Haptics from "expo-haptics";
import { usePalette } from "../ui/theme";

export function StyledAction({ symbol, label, onPress }: { symbol: SymbolViewProps["name"]; label: string; onPress: () => void }) {
  const colors = usePalette();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={8} onPress={() => { void Haptics.selectionAsync(); onPress(); }} style={({ pressed }) => [styles.button, { backgroundColor: pressed ? colors.accent : colors.accentSoft, transform: [{ scale: pressed ? 0.94 : 1 }] }]}>
    {({ pressed }) => <SymbolView name={symbol} size={20} weight="semibold" tintColor={pressed ? colors.background : colors.accent} />}
  </Pressable>;
}

const styles = StyleSheet.create({ button: { width: 44, height: 44, borderRadius: 16, alignItems: "center", justifyContent: "center" } });
