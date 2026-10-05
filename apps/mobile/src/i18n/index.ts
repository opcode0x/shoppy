import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { getLocales } from "expo-localization";
import * as SecureStore from "expo-secure-store";
import { resources } from "./resources";

export type AppLanguage = "en" | "ru";
const languageKey = "shoppy-language";
const deviceLanguage = (getLocales()[0]?.languageCode ?? "en").split("-")[0];

export const i18n = i18next;
void i18n.use(initReactI18next).init({
  resources,
  lng: deviceLanguage,
  fallbackLng: "en",
  supportedLngs: ["en", "ru"],
  load: "languageOnly",
  interpolation: { escapeValue: false },
  returnNull: false,
});

void SecureStore.getItemAsync(languageKey).then((saved) => {
  if (saved === "en" || saved === "ru") return i18n.changeLanguage(saved);
});

export async function setAppLanguage(language: AppLanguage) {
  await i18n.changeLanguage(language);
  await SecureStore.setItemAsync(languageKey, language);
}
