import * as SecureStore from "expo-secure-store";

const KEY = "dani.dash.gemini-key";
const OPTIONS = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export const loadDashKey = () => SecureStore.getItemAsync(KEY, OPTIONS);
export const saveDashKey = (value: string) => SecureStore.setItemAsync(KEY, value, OPTIONS);
export const removeDashKey = () => SecureStore.deleteItemAsync(KEY, OPTIONS);
