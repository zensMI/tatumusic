import { create } from "zustand";
import { api, type Settings } from "../lib/ipc";

interface SettingsState {
  settings: Settings | null;
  load: () => Promise<void>;
  update: (key: string, value: string) => Promise<void>;
}

export const useSettings = create<SettingsState>((set) => ({
  settings: null,
  load: async () => {
    const s = await api.getSettings();
    set({ settings: s });
  },
  update: async (key, value) => {
    await api.setSetting(key, value);
    set((s) => s.settings ? { settings: { ...s.settings, [key]: value } } : s);
  },
}));