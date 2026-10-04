import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SymbolView } from "expo-symbols";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { usePalette } from "../ui/theme";

export function PageHeader({ title, backLabel = "Lists", actions }: { title: string; backLabel?: string; actions?: ReactNode }) {
  const colors = usePalette();
  return <View style={styles.header}>
    <Pressable accessibilityRole="button" accessibilityLabel={`Back to ${backLabel}`} onPress={() => { void Haptics.selectionAsync(); router.back(); }} style={({ pressed }) => [styles.backButton, { backgroundColor: pressed ? colors.accentSoft : colors.surface, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
      <SymbolView name="chevron.left" size={17} weight="semibold" tintColor={colors.ink} /><Text numberOfLines={1} style={[styles.backLabel, { color: colors.ink }]}>{backLabel}</Text>
    </Pressable>
    <Text numberOfLines={1} style={[styles.title, { color: colors.ink }]}>{title}</Text>
    <View style={styles.actions}>{actions}</View>
  </View>;
}

const styles = StyleSheet.create({
  header: { height: 56, paddingHorizontal: 20, flexDirection: "row", alignItems: "center", gap: 8 },
  backButton: { width: 96, height: 44, borderRadius: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 8 },
  backLabel: { fontSize: 16, fontWeight: "600", flexShrink: 1 },
  title: { flex: 1, fontSize: 17, fontWeight: "600", textAlign: "center" },
  actions: { width: 96, height: 44, alignItems: "flex-end", justifyContent: "center" },
});
