// The device key lives in the iPhone Keychain (expo-secure-store). The web build (for testing only) uses localStorage.
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
const web = Platform.OS === "web";
export const store = {
  get: async (k: string) => (web ? globalThis.localStorage?.getItem(k) ?? null : SecureStore.getItemAsync(k)),
  set: async (k: string, v: string) => (web ? globalThis.localStorage?.setItem(k, v) : SecureStore.setItemAsync(k, v)),
  del: async (k: string) => (web ? globalThis.localStorage?.removeItem(k) : SecureStore.deleteItemAsync(k)),
};
