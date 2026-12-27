import { Stack, ThemeProvider, DefaultTheme, DarkTheme } from "expo-router";
import { useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useColorScheme } from "react-native";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { ServerProvider, useServer } from "../lib/ServerProvider";
import { MobileSessionProvider, useMobileSession } from "../lib/MobileSessionProvider";
import { OfflineDataProvider } from "../lib/OfflineDataProvider";
import { useLiveChanges } from "../lib/useLiveChanges";
import { usePushNotifications } from "../lib/usePushNotifications";
import { usePalette } from "../shared/design-system/theme";
import { loadAnalyticsConsent } from "../lib/analytics";
import "../i18n";

const queryClient = new QueryClient();

function SignedInNavigation({ client, url, userId }: { client: ReturnType<typeof useServer>["client"]; url: string; userId: string }) {
  const { authenticated } = useMobileSession();
  useLiveChanges(client, url, authenticated ? userId : undefined);
  usePushNotifications(client, url, authenticated ? userId : undefined);
  const colors = usePalette();
  return <Stack key={url} screenOptions={{ headerLargeTitle: false, headerBackTitle: "Lists", headerTintColor: colors.accent, headerShadowVisible: false, headerStyle: { backgroundColor: colors.background }, contentStyle: { backgroundColor: colors.background } }}>
    <Stack.Screen name="index" options={{ headerShown: false }} />
    <Stack.Screen name="account" options={{ headerShown: false }} />
    <Stack.Screen name="list/[id]" options={{ headerShown: false }} />
    <Stack.Screen name="list/[id]/sharing" options={{ headerShown: false }} />
    <Stack.Screen name="list/[id]/archived" options={{ headerShown: false }} />
    <Stack.Screen name="invite/[token]" options={{ headerShown: false }} />
    <Stack.Screen name="sign-in" options={{ presentation: "modal", headerShown: false }} />
  </Stack>;
}

function ConfiguredNavigation() {
  const { client, url } = useServer();
  const { identity } = useMobileSession();
  if (identity) return <OfflineDataProvider key={`${url}:${identity.id}`} server={url} userId={identity.id}>
    <SignedInNavigation client={client} url={url} userId={identity.id} />
  </OfflineDataProvider>;
  return <Stack screenOptions={{ headerShown: false }}>
    <Stack.Screen name="sign-in" />
    <Stack.Screen name="invite/[token]" />
    <Stack.Protected guard={false}>
      <Stack.Screen name="index" /><Stack.Screen name="account" /><Stack.Screen name="list/[id]" /><Stack.Screen name="list/[id]/sharing" /><Stack.Screen name="list/[id]/archived" />
    </Stack.Protected>
  </Stack>;
}

function AppNavigation() {
  const { hasServer } = useServer();
  const mode = useColorScheme();
  useEffect(() => { void loadAnalyticsConsent().catch(() => {}); }, []);
  return <GestureHandlerRootView style={{ flex: 1 }}><QueryClientProvider client={queryClient}>
    <ThemeProvider value={mode === "dark" ? DarkTheme : DefaultTheme}>
      <StatusBar style="auto" />
      {hasServer ? <ConfiguredNavigation /> : <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="invite/[token]" />
        <Stack.Protected guard={false}>
          <Stack.Screen name="index" />
          <Stack.Screen name="account" />
          <Stack.Screen name="list/[id]" />
          <Stack.Screen name="list/[id]/sharing" />
          <Stack.Screen name="list/[id]/archived" />
        </Stack.Protected>
      </Stack>}
    </ThemeProvider>
  </QueryClientProvider></GestureHandlerRootView>;
}

function ServerNavigation() {
  const { url, hasServer } = useServer();
  return <MobileSessionProvider key={`${url}:${hasServer}`}><AppNavigation key={url} /></MobileSessionProvider>;
}

export default function RootLayout() { return <ServerProvider><ServerNavigation /></ServerProvider>; }
