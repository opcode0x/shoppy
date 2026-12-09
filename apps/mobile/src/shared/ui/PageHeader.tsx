import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SymbolView } from "expo-symbols";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { usePalette } from "../design-system/theme";
import { radius, spacing } from "../design-system/tokens";
import { useTranslation } from "react-i18next";

export function PageHeader({
  title,
  backLabel = "Lists",
  actions,
  titleContent,
}: {
  title: string;
  backLabel?: string;
  actions?: ReactNode;
  titleContent?: ReactNode;
}) {
  const colors = usePalette();
  const { t } = useTranslation();
  const translatedBackLabel =
    backLabel === "Lists"
      ? t("lists.title")
      : backLabel === "List"
        ? t("list.backLabel")
        : backLabel;
  return (
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("header.back", { label: translatedBackLabel })}
        onPress={() => {
          void Haptics.selectionAsync();
          router.back();
        }}
        style={({ pressed }) => [
          styles.backButton,
          {
            backgroundColor: pressed ? colors.accentSoft : colors.surface,
            transform: [{ scale: pressed ? 0.97 : 1 }],
          },
        ]}
      >
        <SymbolView
          name="chevron.left"
          size={17}
          weight="semibold"
          tintColor={colors.ink}
        />
        <Text
          numberOfLines={1}
          style={[styles.backLabel, { color: colors.ink }]}
        >
          {translatedBackLabel}
        </Text>
      </Pressable>
      {titleContent ?? (
        <Text numberOfLines={1} style={[styles.title, { color: colors.ink }]}>
          {title}
        </Text>
      )}
      <View style={styles.actions}>{actions}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    height: 56,
    paddingHorizontal: spacing.xl,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  backButton: {
    width: 96,
    height: 44,
    borderRadius: radius.control,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  backLabel: { fontSize: 16, fontWeight: "600", flexShrink: 1 },
  title: { flex: 1, fontSize: 17, fontWeight: "600", textAlign: "center" },
  actions: {
    width: 96,
    height: 44,
    alignItems: "flex-end",
    justifyContent: "center",
  },
});
