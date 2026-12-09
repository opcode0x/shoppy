import type { ConfigContext, ExpoConfig } from "expo/config";

/** Operator identifiers are supplied at build/update time, not committed. */
export default function appConfig({ config }: ConfigContext): ExpoConfig {
  const projectId = process.env.EXPO_EAS_PROJECT_ID?.trim();
  const owner = process.env.EXPO_OWNER?.trim();
  const bundleIdentifier = process.env.EXPO_IOS_BUNDLE_IDENTIFIER?.trim();
  return {
    ...config,
    name: config.name ?? "Shoppy",
    slug: config.slug ?? "shoppy",
    ...(owner ? { owner } : {}),
    ios: { ...config.ios, ...(bundleIdentifier ? { bundleIdentifier } : {}) },
    extra: {
      ...config.extra,
      ...(projectId ? { eas: { ...config.extra?.eas, projectId } } : {}),
    },
    ...(projectId
      ? {
          updates: {
            ...config.updates,
            url: `https://u.expo.dev/${projectId}`,
          },
        }
      : {}),
  };
}
