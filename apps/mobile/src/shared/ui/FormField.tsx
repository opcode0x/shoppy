import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { usePalette } from "../design-system/theme";
import { radius, spacing, typeScale } from "../design-system/tokens";

export function FormField({
  label,
  ...props
}: { label: string } & TextInputProps) {
  const colors = usePalette();
  return (
    <View style={styles.wrap}>
      <Text style={[styles.label, { color: colors.secondary }]}>{label}</Text>
      <TextInput
        {...props}
        placeholderTextColor={colors.tertiary}
        selectionColor={colors.accent}
        style={[
          styles.input,
          {
            color: colors.ink,
            backgroundColor: colors.surface,
            borderColor: colors.line,
          },
          props.style,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  label: {
    fontSize: typeScale.caption,
    fontWeight: "600",
    paddingLeft: spacing.xs,
  },
  input: {
    minHeight: 54,
    borderRadius: radius.control,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontSize: typeScale.body + 1,
  },
});
