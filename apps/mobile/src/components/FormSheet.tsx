import { type ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { usePalette } from "../ui/theme";

export function FormSheet({ visible, title, action = "Save", canSave = true, saving = false, onClose, onSave, children }: {
  visible: boolean; title: string; action?: string; canSave?: boolean; saving?: boolean;
  onClose: () => void; onSave: () => void; children: ReactNode;
}) {
  const colors = usePalette();
  return <Modal visible={visible} presentationStyle="pageSheet" animationType="slide" onRequestClose={onClose}>
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={["top", "bottom"]}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={[styles.header, { borderBottomColor: colors.line }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Cancel" onPress={onClose} style={({ pressed }) => [styles.headerButton, { backgroundColor: pressed ? colors.accentSoft : "transparent", transform: [{ scale: pressed ? 0.94 : 1 }] }]}><Text style={[styles.link, { color: colors.accent }]}>Cancel</Text></Pressable>
          <Text style={[styles.title, { color: colors.ink }]}>{title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={action} disabled={!canSave || saving} onPressIn={() => void Haptics.selectionAsync()} onPress={onSave} style={({ pressed }) => [styles.headerButton, { backgroundColor: pressed && canSave && !saving ? colors.accentSoft : "transparent", transform: [{ scale: pressed && canSave && !saving ? 0.94 : 1 }] }]}>
            <Text style={[styles.link, styles.save, { color: canSave && !saving ? colors.accent : colors.tertiary }]}>{saving ? "Saving" : action}</Text>
          </Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>{children}</ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, fill: { flex: 1 },
  header: { height: 58, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth }, headerButton: { minWidth: 70, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 17, fontWeight: "600", letterSpacing: -0.3 },
  link: { fontSize: 17 }, save: { fontWeight: "600" }, content: { padding: 22, gap: 20 },
});
