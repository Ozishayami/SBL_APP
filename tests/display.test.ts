import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/appwrite", async orig => ({ ...(await orig<typeof import("@/lib/appwrite")>()), appwriteEnabled: () => false }));
const { displayKey, getDisplay, setDisplay } = await import("@/lib/display-store");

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
  it("gives sessions with long, similar ids their own row", () => {
    const a = displayKey("corporate-governance-panel-ab12"), b = displayKey("corporate-governance-panel-ab99");
    expect(a).not.toBe(b);
    expect(a.length).toBeLessThanOrEqual(36);
    expect(displayKey("innovation")).toBe("display_innovation"); // short ids keep their existing row
  });
  it("switches mode, keeps the slide, rejects unknown modes", async () => {
    await setDisplay("m", { slide: 2 }, 3);
    expect(await setDisplay("m", { mode: "qa" }, 3)).toMatchObject({ mode: "qa", slide: 2 });
    expect((await setDisplay("m", { mode: "disco" as never }, 3)).mode).toBe("qa");
    expect(await getDisplay("m")).toMatchObject({ mode: "qa", slide: 2 });
  });
});
