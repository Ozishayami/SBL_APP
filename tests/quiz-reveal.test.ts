import { expect, it, vi } from "vitest";

const updateRow = vi.fn(async () => ({}));
vi.mock("@/lib/appwrite", async orig => ({
  ...(await orig<typeof import("@/lib/appwrite")>()),
  appwriteEnabled: () => true, updateRow, listRows: async () => [],
  getRow: async () => ({ $id: "q", phase: "question", idx: 0, started_ms: Date.now() - 30_000, ends_ms: Date.now() - 10_000 }),
}));
const { readGame } = await import("@/lib/interact/store");

it("shows the answer once time is up without writing the (possibly stale) game back", async () => {
  expect((await readGame("q")).phase).toBe("reveal");
  expect(updateRow).not.toHaveBeenCalled();
});
