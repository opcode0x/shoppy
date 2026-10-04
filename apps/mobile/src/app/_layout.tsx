import { Stack, ThemeProvider, DefaultTheme, DarkTheme } from "expo-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useColorScheme } from "react-native";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { ServerProvider, useServer } from "../lib/ServerProvider";
import { useLiveChanges } from "../lib/useLiveChanges";
import { usePalette } from "../ui/theme";

const queryClient = new QueryClient();

function ConfiguredNavigation() {
  const { client, url } = useServer();
  const { data: session, isPending } = client.useSession();
  useLiveChanges(client, url, session?.user.id);
  const colors = usePalette();
  return <Stack key={url} screenOptions={{ headerLargeTitle: false, headerBackTitle: "Lists", headerTintColor: colors.accent, headerShadowVisible: false, headerStyle: { backgroundColor: colors.background }, contentStyle: { backgroundColor: colors.background } }}>
    <Stack.Protected guard={!!session && !isPending}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="account" options={{ headerShown: false }} />
      <Stack.Screen name="list/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="list/[id]/sharing" options={{ headerShown: false }} />
      <Stack.Screen name="list/[id]/archived" options={{ headerShown: false }} />
    </Stack.Protected>
    <Stack.Protected guard={!session}>
      <Stack.Screen name="sign-in" options={{ headerShown: false }} />
    </Stack.Protected>
  </Stack>;
}

function AppNavigation() {
  const { hasServer } = useServer();
  const mode = useColorScheme();
  return <GestureHandlerRootView style={{ flex: 1 }}><QueryClientProvider client={queryClient}>
    <ThemeProvider value={mode === "dark" ? DarkTheme : DefaultTheme}>
      <StatusBar style="auto" />
      {hasServer ? <ConfiguredNavigation /> : <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={false}>
          <Stack.Screen name="index" />
          <Stack.Screen name="account" />
          <Stack.Screen name="list/[id]" />
          <Stack.Screen name="list/[id]/sharing" />
          <Stack.Screen name="list/[id]/archived" />
        </Stack.Protected>
        <Stack.Screen name="sign-in" />
      </Stack>}
    </ThemeProvider>
  </QueryClientProvider></GestureHandlerRootView>;
}

function ServerNavigation() {
  const { url, hasServer } = useServer();
  return <AppNavigation key={`${url}:${hasServer}`} />;
}

export default function RootLayout() { return <ServerProvider><ServerNavigation /></ServerProvider>; }
