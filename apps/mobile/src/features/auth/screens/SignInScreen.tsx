import { BrandMark } from "../../../shared/ui/BrandMark";
import { ScreenTransition } from "../../../shared/ui/ScreenTransition";
import { useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { SymbolView } from "expo-symbols";
import * as Haptics from "expo-haptics";
import { useTranslation } from "react-i18next";
import { router, useLocalSearchParams } from "expo-router";
import { FormField } from "../../../shared/ui/FormField";
import { useMobileSession } from "../../../lib/MobileSessionProvider";
import { useServer } from "../../../lib/ServerProvider";
import { PressScale } from "../../../shared/ui/PressScale";
import { usePalette } from "../../../shared/design-system/theme";

export default function SignInScreen() {
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  const colors = usePalette();
  const { t } = useTranslation();
  const { url, hasServer, changeServer } = useServer();
  const { identity, signIn, authBusy } = useMobileSession();
  const [serverInput, setServerInput] = useState("");
  const [editingServer, setEditingServer] = useState(false);
  const [email, setEmail] = useState(identity?.email ?? "");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const canSubmit = hasServer && !authBusy && !!email.trim() && !!password;
  const saveServer = async () => {
    if (pending || authBusy) return;
    setPending(true);
    try {
      await changeServer(serverInput);
      setEditingServer(false);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      Alert.alert(
        t("signin.serverUnavailable"),
        error instanceof Error ? error.message : t("signin.serverHelp"),
      );
    } finally {
      setPending(false);
    }
  };
  const submit = async () => {
    if (!canSubmit || pending) return;
    setPending(true);
    try {
      await signIn(email.trim(), password);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (typeof returnTo === "string" && /^\/invite\/[0-9a-f]{64}\?server=/.test(returnTo))
        router.replace(returnTo as `/invite/${string}`);
      else router.replace("/");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : t("common.retry");
      Alert.alert(
        t("signin.connectionError"),
        /fetch failed|network request failed|could not connect/i.test(message)
          ? t("signin.connectionHelp", { url })
          : message,
      );
    } finally {
      setPending(false);
    }
  };

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <ScreenTransition>
        <KeyboardAvoidingView
          style={styles.fill}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.content}
          >
            <View style={styles.hero}>
              <BrandMark />
              <Text style={[styles.title, { color: colors.ink }]}>
                {t("signin.title")}
              </Text>
              <Text style={[styles.subtitle, { color: colors.secondary }]}>
                {t(identity ? "signin.resumeHint" : "signin.subtitle")}
              </Text>
            </View>
            <View style={styles.form}>
              <View
                style={[styles.serverCard, { backgroundColor: colors.surface }]}
              >
                <View style={styles.serverRow}>
                  <SymbolView
                    name="server.rack"
                    size={18}
                    tintColor={colors.accent}
                  />
                  <View style={styles.serverText}>
                    <Text
                      style={[styles.serverLabel, { color: colors.secondary }]}
                    >
                      {t("signin.server")}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.serverURL, { color: colors.ink }]}
                    >
                      {hasServer ? url : t("signin.chooseServer")}
                    </Text>
                  </View>
                  {hasServer && (
                    <PressScale
                      onPress={() => {
                        setServerInput(url);
                        setEditingServer(!editingServer);
                      }}
                      accessibilityLabel={t(
                        editingServer ? "common.cancel" : "signin.change",
                      )}
                    >
                      <Text
                        style={[styles.serverAction, { color: colors.accent }]}
                      >
                        {editingServer
                          ? t("common.cancel")
                          : t("signin.change")}
                      </Text>
                    </PressScale>
                  )}
                </View>
                {(!hasServer || editingServer) && (
                  <View style={styles.serverEditor}>
                    <FormField
                      label={t("signin.serverAddress")}
                      placeholder={t("signin.serverPlaceholder")}
                      value={serverInput}
                      onChangeText={setServerInput}
                      autoCapitalize="none"
                      autoCorrect={false}
                      keyboardType="url"
                      returnKeyType="done"
                      onSubmitEditing={() => void saveServer()}
                    />
                    <PressScale
                      onPress={() => void saveServer()}
                      disabled={pending || authBusy || !serverInput.trim()}
                      style={[
                        styles.serverSave,
                        { backgroundColor: colors.accentSoft },
                      ]}
                    >
                      <Text
                        style={[styles.serverAction, { color: colors.accent }]}
                      >
                        {pending
                          ? t("signin.connecting")
                          : t("signin.useServer")}
                      </Text>
                    </PressScale>
                  </View>
                )}
              </View>
              <View style={styles.fields}>
                <FormField
                  label={t("signin.email")}
                  placeholder={t("signin.emailPlaceholder")}
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  textContentType="emailAddress"
                  autoComplete="email"
                />
                <FormField
                  label={t("signin.password")}
                  placeholder={t("signin.password")}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  textContentType="password"
                  autoComplete="current-password"
                  returnKeyType="go"
                  onSubmitEditing={submit}
                />
              </View>
              <PressScale
                onPress={submit}
                disabled={!canSubmit || pending || editingServer}
                style={[
                  styles.primary,
                  {
                    backgroundColor:
                      canSubmit && !pending && !editingServer
                        ? colors.accent
                        : colors.accentSoft,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.primaryText,
                    {
                      color:
                        canSubmit && !pending
                          ? colors.background
                          : colors.tertiary,
                    },
                  ]}
                >
                  {pending ? t("common.pleaseWait") : t("signin.signIn")}
                </Text>
              </PressScale>
              {identity && <PressScale accessibilityLabel={t("signin.continueOffline")} onPress={() => router.replace("/")} disabled={pending || authBusy} style={styles.serverSave}>
                <Text style={[styles.serverAction, { color: colors.accent }]}>{t("signin.continueOffline")}</Text>
              </PressScale>}
              <Text style={[styles.accountHint, { color: colors.secondary }]}>
                {t("signin.accountHint")}
              </Text>
            </View>
            <View style={styles.footer}>
              <SymbolView
                name="lock.shield"
                size={14}
                tintColor={colors.secondary}
              />
              <Text style={[styles.footerText, { color: colors.secondary }]}>
                {t("signin.privacy")}
              </Text>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </ScreenTransition>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  fill: { flex: 1 },
  content: {
    flexGrow: 1,
    paddingHorizontal: 28,
    paddingTop: 48,
    paddingBottom: 28,
    justifyContent: "center",
  },
  hero: { gap: 12 },
  mark: {
    width: 64,
    height: 64,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 25,
  },
  eyebrow: { fontSize: 12, fontWeight: "600" },
  title: { fontSize: 28, fontWeight: "600" },
  subtitle: { fontSize: 17, lineHeight: 24, marginTop: 2 },
  form: { gap: 20, marginTop: 28 },
  fields: { gap: 16 },
  serverCard: { borderRadius: 12, padding: 15 },
  serverRow: { flexDirection: "row", alignItems: "center", gap: 11 },
  serverText: { flex: 1, gap: 3 },
  serverLabel: { fontSize: 11, fontWeight: "600" },
  serverURL: { fontSize: 14 },
  serverAction: { fontSize: 14, fontWeight: "600" },
  serverEditor: { paddingTop: 17, gap: 12 },
  serverSave: {
    minHeight: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  primary: {
    minHeight: 48,
    paddingVertical: 14,
    borderRadius: 12,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 3,
  },
  primaryText: { fontSize: 17, fontWeight: "600" },
  accountHint: { fontSize: 13, textAlign: "center" },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    marginTop: 48,
  },
  footerText: { fontSize: 13 },
});
