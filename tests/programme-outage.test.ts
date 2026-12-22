import { expect, it, vi } from "vitest";

let down = false;
vi.mock("@/lib/appwrite", async orig => ({
  ...(await orig<typeof import("@/lib/appwrite")>()),
  appwriteEnabled: () => true,
  getRow: async () => { if (down) throw new Error("Appwrite 503"); return null; }, // no bodies edited yet
  listRows: async (table: string) => { if (down) throw new Error("Appwrite 503"); return table === "events" ? [{ $id: "agm", data: JSON.stringify({ title: "AGM", days: [{ day: 1, label: "Day 1", date: "" }] }) }] : []; },
}));
const { loadProgramme } = await import("@/lib/programme-store");

it("keeps the last programme while the database is unreachable", async () => {
  expect((await loadProgramme(true)).events[0]!.slug).toBe("agm");
  down = true;
  vi.spyOn(console, "error").mockImplementation(() => {});
  const p = await loadProgramme(true);
  expect(p.sample).toBe(false);
  expect(p.events[0]!.slug).toBe("agm");
});
