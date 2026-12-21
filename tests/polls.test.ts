import { describe, expect, it } from "vitest";
import { cleanPoll, createPoll, currentPoll, deletePoll, forVoter, tally, updatePoll, vote, withTally } from "@/lib/poll-store";
import { sessionFromPassthrough, UPLOAD_TAG } from "@/lib/mux";

describe("polls", () => {
  it("validates questions and options", () => {
    expect(cleanPoll({ question: " Q? ", options: ["Yes", "No"] })).toEqual({ ok: true, question: "Q?", options: ["Yes", "No"] });
    expect(cleanPoll({ question: "", options: ["a", "b"] }).ok).toBe(false);
    expect(cleanPoll({ question: "Q", options: ["a"] }).ok).toBe(false);
    expect(cleanPoll({ question: "Q", options: ["a", ""] }).ok).toBe(false);
    expect(cleanPoll({ question: "Q", options: ["a", "A"] }).ok).toBe(false);
    expect(cleanPoll({ question: "Q", options: ["1", "2", "3", "4", "5", "6", "7"] }).ok).toBe(false);
  });

  it("tallies and hides results until a member has voted", () => {
    expect(tally(3, [{ option: 0 }, { option: 2 }, { option: 2 }, { option: 9 }])).toEqual({ counts: [1, 0, 2], total: 3 });
    const v = { id: "p0123456789", sessionId: "s", question: "Q", options: ["a", "b"], state: "open" as const, showResults: true, updatedMs: 0, counts: [3, 1], total: 4, myVote: null };
    expect(forVoter(v).total).toBe(0);
    expect(forVoter({ ...v, myVote: 1 }).counts).toEqual([3, 1]);
    expect(forVoter({ ...v, state: "closed" }).total).toBe(4);
    expect(forVoter({ ...v, myVote: 1, showResults: false }).total).toBe(0);
  });

  it("runs a poll: draft, open (one at a time), vote, change vote, close", async () => {
    const a = await createPoll("sess-1", { question: "First?", options: ["Yes", "No"] });
    const b = await createPoll("sess-1", { question: "Second?", options: ["X", "Y", "Z"] });
    if (!a.ok || !b.ok) throw new Error("create failed");
    expect(await currentPoll("sess-1")).toBeNull(); // drafts aren't shown
    expect((await vote("sess-1", a.poll.id, "m1", 0)).ok).toBe(false); // not open

    await updatePoll(a.poll.id, { state: "open" });
    expect((await currentPoll("sess-1"))?.id).toBe(a.poll.id);
    expect((await vote("sess-1", a.poll.id, "m1", 0)).ok).toBe(true);
    expect((await vote("sess-1", a.poll.id, "m2", 0)).ok).toBe(true);
    const changed = await vote("sess-1", a.poll.id, "m1", 1);
    expect(changed.ok && [changed.view.counts, changed.view.myVote]).toEqual([[1, 1], 1]);
    expect((await vote("sess-1", a.poll.id, "m3", 5)).ok).toBe(false);
    expect((await vote("other", a.poll.id, "m3", 0)).ok).toBe(false);
    expect((await updatePoll(a.poll.id, { question: "Edited" })).ok).toBe(false); // not a draft any more
    expect((await updatePoll(a.poll.id, { state: "draft" })).ok).toBe(false); // has votes

    await new Promise(r => setTimeout(r, 5));
    await updatePoll(b.poll.id, { state: "open" }); // closes the first
    const first = await withTally({ ...a.poll }, null, true);
    expect(first.total).toBe(2);
    expect((await currentPoll("sess-1"))?.id).toBe(b.poll.id);
    await new Promise(r => setTimeout(r, 5));
    await updatePoll(b.poll.id, { state: "closed" });
    expect((await currentPoll("sess-1"))?.id).toBe(b.poll.id); // last closed one

    expect(await deletePoll(b.poll.id)).toBe(true);
    expect((await currentPoll("sess-1"))?.id).toBe(a.poll.id);
  });
});

describe("uploaded recordings", () => {
  it("reads the session from the upload passthrough", () => {
    expect(sessionFromPassthrough(UPLOAD_TAG + "agm-1a2b")).toBe("agm-1a2b");
    expect(sessionFromPassthrough("nba-sbl-conference")).toBeNull();
    expect(sessionFromPassthrough(undefined)).toBeNull();
  });
});
