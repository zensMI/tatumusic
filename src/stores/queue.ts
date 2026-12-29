import { create } from "zustand";
import { listen } from "@tauri-apps/api/event";
import { api, type Download, type Progress } from "../lib/ipc";

interface QueueState {
  items: Download[];
  progress: Record<string, Progress>;
  load: () => Promise<void>;
  refresh: () => Promise<void>;
  subscribe: () => Promise<() => void>;
  updateProgress: (p: Progress) => void;
  markDone: (id: string) => void;
  markError: (id: string, error: string) => void;
}

export const useQueue = create<QueueState>((set, get) => ({
  items: [],
  progress: {},
  load: async () => {
    const items = await api.listDownloads();
    set({ items });
  },
  refresh: async () => {
    await get().load();
  },
  subscribe: async () => {
    const unsubs: Array<() => void> = [];
    const u1 = await listen<Progress>("download://progress", (e) => {
      get().updateProgress(e.payload);
    });
    unsubs.push(u1);
    const u2 = await listen<{ id: string }>("download://done", (e) => {
      get().markDone(e.payload.id);
    });
    unsubs.push(u2);
    const u3 = await listen<{ id: string; error: string }>("download://error", (e) => {
      get().markError(e.payload.id, e.payload.error);
    });
    unsubs.push(u3);
    return () => unsubs.forEach((u) => u());
  },
  updateProgress: (p) => set((s) => ({ progress: { ...s.progress, [p.id]: p } })),
  markDone: (id) => {
    set((s) => {
      const items = s.items.map((it) => it.id === id ? { ...it, status: "done" } : it);
      const progress = { ...s.progress };
      delete progress[id];
      return { items, progress };
    });
    useQueue.getState().refresh().catch(() => {});
  },
  markError: (id, error) => {
    set((s) => {
      const items = s.items.map((it) => it.id === id ? { ...it, status: "error", error } : it);
      const progress = { ...s.progress };
      delete progress[id];
      return { items, progress };
    });
    useQueue.getState().refresh().catch(() => {});
  },
}));