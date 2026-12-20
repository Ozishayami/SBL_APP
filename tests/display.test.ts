import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/appwrite", () => ({ appwriteEnabled: () => false, getRow: vi.fn(), upsertRow: vi.fn() }));
const { getDisplay, setDisplay } = await import("@/lib/display-store");

describe("venue screen state", () => {
  it("defaults to slide 1 of the slides view", async () => {
    expect(await getDisplay("fresh")).toMatchObject({ mode: "slides", slide: 0 });
  });
  it("clamps slides to the deck and ignores bad input", async () => {
    expect((await setDisplay("s", { slide: 9 }, 3)).slide).toBe(2);
    expect((await setDisplay("s", { slide: -4 }, 3)).slide).toBe(0);
    expect((await setDisplay("s", { slide: Number.NaN }, 3)).slide).toBe(0);
    expect((await setDisplay("s", { slide: 1.7 }, 3)).slide).toBe(1);
  });
  it("switches mode, keeps the slide, rejects unknown modes", async () => {
    await setDisplay("m", { slide: 2 }, 3);
    expect(await setDisplay("m", { mode: "qa" }, 3)).toMatchObject({ mode: "qa", slide: 2 });
    expect((await setDisplay("m", { mode: "disco" as never }, 3)).mode).toBe("qa");
    expect(await getDisplay("m")).toMatchObject({ mode: "qa", slide: 2 });
  });
});
