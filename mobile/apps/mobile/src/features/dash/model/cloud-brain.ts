import * as SecureStore from "expo-secure-store";
import type { CloudBrain } from "../agent/cloud-executor";

const KEY = "dani.dash.cloud-brain";
const OPTIONS = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export async function loadCloudBrain(): Promise<CloudBrain | null> {
  const saved = await SecureStore.getItemAsync(KEY, OPTIONS);
  return saved ? (JSON.parse(saved) as CloudBrain) : null;
}

export const saveCloudBrain = (brain: CloudBrain) => SecureStore.setItemAsync(KEY, JSON.stringify(brain), OPTIONS);
export const removeCloudBrain = () => SecureStore.deleteItemAsync(KEY, OPTIONS);
