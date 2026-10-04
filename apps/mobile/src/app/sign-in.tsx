import { useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { SymbolView } from "expo-symbols";
import * as Haptics from "expo-haptics";
import { useQueryClient } from "@tanstack/react-query";
import { FormField } from "../components/FormField";
import { useServer } from "../lib/ServerProvider";
import { PressScale } from "../ui/PressScale";
import { usePalette } from "../ui/theme";

export default function SignInScreen() {
  const colors = usePalette();
  const queryClient = useQueryClient();
  const { client, url, hasServer, changeServer } = useServer();
  const [serverInput, setServerInput] = useState("");
  const [editingServer, setEditingServer] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const canSubmit = hasServer && !!email.trim() && !!password;
  const saveServer = async () => {
    if (pending) return;
    setPending(true);
    try {
      await changeServer(serverInput);
      queryClient.clear();
      setEditingServer(false);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      Alert.alert("Server unavailable", error instanceof Error ? error.message : "Check the server address and try again.");
    } finally { setPending(false); }
  };
  const submit = async () => {
    if (!canSubmit || pending) return;
    setPending(true);
    try {
      const result = await client.signIn.email({ email: email.trim(), password });
      if (result.error) Alert.alert("Couldn't continue", result.error.message ?? "Please try again.");
      else void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Please try again.";
      Alert.alert("Connection error", /fetch failed|network request failed|could not connect/i.test(message)
        ? `Cannot reach ${url}. Check your connection and that the server is running.` : message);
    } finally { setPending(false); }
  };

  return <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <View style={[styles.mark, { backgroundColor: colors.accent }]}><SymbolView name="basket.fill" size={31} tintColor={colors.background} /></View>
          <Text style={[styles.eyebrow, { color: colors.accent }]}>SHOPPY</Text>
          <Text style={[styles.title, { color: colors.ink }]}>A calmer way{ "\n" }to shop.</Text>
          <Text style={[styles.subtitle, { color: colors.secondary }]}>One place for the things you need.</Text>
        </View>
        <View style={styles.form}>
          <View style={[styles.serverCard, { backgroundColor: colors.surface }]}>
            <View style={styles.serverRow}><SymbolView name="server.rack" size={18} tintColor={colors.accent} /><View style={styles.serverText}><Text style={[styles.serverLabel, { color: colors.secondary }]}>SERVER</Text><Text numberOfLines={1} style={[styles.serverURL, { color: colors.ink }]}>{hasServer ? url : "Choose your server"}</Text></View>{hasServer && <PressScale onPress={() => { setServerInput(url); setEditingServer(!editingServer); }} accessibilityLabel="Change server"><Text style={[styles.serverAction, { color: colors.accent }]}>{editingServer ? "Cancel" : "Change"}</Text></PressScale>}</View>
            {(!hasServer || editingServer) && <View style={styles.serverEditor}><FormField label="SERVER ADDRESS" placeholder="https://shoppy.example.com" value={serverInput} onChangeText={setServerInput} autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="done" onSubmitEditing={() => void saveServer()} /><PressScale onPress={() => void saveServer()} disabled={pending || !serverInput.trim()} style={[styles.serverSave, { backgroundColor: colors.accentSoft }]}><Text style={[styles.serverAction, { color: colors.accent }]}>{pending ? "Connecting…" : "Use this server"}</Text></PressScale></View>}
          </View>
          <View style={styles.fields}>
            <FormField label="EMAIL" placeholder="you@example.com" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" textContentType="emailAddress" autoComplete="email" />
            <FormField label="PASSWORD" placeholder="Password" value={password} onChangeText={setPassword} secureTextEntry textContentType="password" autoComplete="current-password" returnKeyType="go" onSubmitEditing={submit} />
          </View>
          <PressScale onPress={submit} disabled={!canSubmit || pending || editingServer} style={[styles.primary, { backgroundColor: canSubmit && !pending && !editingServer ? colors.accent : colors.accentSoft }]}>
            <Text style={[styles.primaryText, { color: canSubmit && !pending ? colors.background : colors.tertiary }]}>{pending ? "Please wait…" : "Sign in"}</Text>
          </PressScale>
          <Text style={[styles.accountHint, { color: colors.secondary }]}>Need an account? Ask your server administrator.</Text>
        </View>
        <View style={styles.footer}><SymbolView name="lock.shield" size={14} tintColor={colors.secondary} /><Text style={[styles.footerText, { color: colors.secondary }]}>Your lists stay on your server</Text></View>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, fill: { flex: 1 }, content: { flexGrow: 1, paddingHorizontal: 28, paddingTop: 68, paddingBottom: 28, justifyContent: "space-between" },
  hero: { gap: 12 }, mark: { width: 64, height: 64, borderRadius: 20, alignItems: "center", justifyContent: "center", marginBottom: 25 },
  eyebrow: { fontSize: 12, fontWeight: "800", letterSpacing: 2 }, title: { fontSize: 42, fontWeight: "700", letterSpacing: -1.8 }, subtitle: { fontSize: 17, lineHeight: 24, marginTop: 2 },
  form: { gap: 23, marginTop: 48 }, fields: { gap: 16 },
  serverCard: { borderRadius: 16, padding: 15 }, serverRow: { flexDirection: "row", alignItems: "center", gap: 11 }, serverText: { flex: 1, gap: 3 }, serverLabel: { fontSize: 11, fontWeight: "700", letterSpacing: 1 }, serverURL: { fontSize: 14 }, serverAction: { fontSize: 14, fontWeight: "700" }, serverEditor: { paddingTop: 17, gap: 12 }, serverSave: { minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  primary: { minHeight: 56, paddingVertical: 14, borderRadius: 16, overflow: "hidden", alignItems: "center", justifyContent: "center", marginTop: 3 }, primaryText: { fontSize: 17, fontWeight: "700" },
  accountHint: { fontSize: 13, textAlign: "center" },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, marginTop: 48 }, footerText: { fontSize: 13 },
});
