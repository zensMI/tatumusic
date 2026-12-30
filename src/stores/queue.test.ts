import { describe, it, expect, vi, beforeEach } from "vitest";
import { useQueue } from "./queue";

vi.mock("../lib/ipc", () => ({
  api: {
    listDownloads: vi.fn().mockResolvedValue([
      { id: "1", url: "u", preset: "mp3", status: "queued", progress: 0 },
    ]),
  },
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn().mockResolvedValue(() => {}),
}));

beforeEach(() => {
  useQueue.setState({ items: [], progress: {} });
});

describe("useQueue", () => {
  it("loads downloads into items", async () => {
    await useQueue.getState().load();
    expect(useQueue.getState().items).toHaveLength(1);
    expect(useQueue.getState().items[0].id).toBe("1");
  });

  it("updates progress", () => {
    useQueue.getState().updateProgress({ id: "1", percent: 50, speed: 1048576, eta: 1, downloaded_bytes: 0, total_bytes: 0 });
    expect(useQueue.getState().progress["1"].percent).toBe(50);
  });
});
