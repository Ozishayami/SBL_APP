import { describe, expect, it } from "vitest";
import { ask, attendeeView, moderate, newBoard, organiserView, sortQuestions, vote } from "@/lib/interact/qa";
import { answer, host, join, leaderboard, newGame, playerView, points, tick, type Quiz } from "@/lib/interact/quiz";

const A = "device-aaaaaaaaaaaaaaaa", B = "device-bbbbbbbbbbbbbbbb", C = "device-cccccccccccccccc";

describe("Q&A", () => {
  it("validates questions", () => {
    const b = newBoard();
    expect(ask(b, { sessionId: "s", text: "hi", deviceId: A })).toMatchObject({ ok: false, status: 400 });
    expect(ask(b, { sessionId: "s", text: "x".repeat(281), deviceId: A })).toMatchObject({ ok: false });
    expect(ask(b, { sessionId: "s", text: 42, deviceId: A })).toMatchObject({ ok: false });
    const r = ask(b, { sessionId: "s", text: "  What does CAMA say?  ", name: "  ", deviceId: A });
    expect(r.ok && r.question).toMatchObject({ text: "What does CAMA say?", name: null, status: "approved" }); // public immediately
  });

  it("rejects duplicates and rate limits per device", () => {
    const b = newBoard();
    expect(ask(b, { sessionId: "s", text: "Same question", deviceId: A }, 0).ok).toBe(true);
    expect(ask(b, { sessionId: "s", text: "same  question", deviceId: A }, 1)).toMatchObject({ ok: false, status: 409 });
    expect(ask(b, { sessionId: "s", text: "Same question", deviceId: B }, 1).ok).toBe(true); // others may ask it too
    for (let i = 0; i < 4; i++) expect(ask(b, { sessionId: "s", text: `Question number ${i}`, deviceId: A }, 10 + i).ok).toBe(true);
    expect(ask(b, { sessionId: "s", text: "One too many", deviceId: A }, 20)).toMatchObject({ ok: false, status: 429 });
    expect(ask(b, { sessionId: "s", text: "Later on", deviceId: A }, 5 * 60_000 + 20).ok).toBe(true);
  });

  it("closes when the organiser closes it", () => {
    const b = newBoard({ open: false });
    expect(ask(b, { sessionId: "s", text: "Anyone there?", deviceId: A }).ok).toBe(false);
  });

  it("shows new questions to everyone at once and hides removed ones", () => {
    const b = newBoard();
    const mine = ask(b, { sessionId: "s", text: "Mine", deviceId: A });
    const theirs = ask(b, { sessionId: "s", text: "Theirs", deviceId: B });
    const removed = ask(b, { sessionId: "s", text: "Spam spam spam", deviceId: B });
    if (!mine.ok || !theirs.ok || !removed.ok) throw new Error();
    expect(attendeeView(b, C).questions.map(q => q.text)).toEqual(["Mine", "Theirs", "Spam spam spam"]);
    moderate(b, removed.question.id, "hide");
    const view = attendeeView(b, A);
    expect(view.questions.map(q => q.text)).toEqual(["Mine", "Theirs"]);
    expect(view.questions[0].mine).toBe(true);
    expect(JSON.stringify(view)).not.toContain(B);
    expect(JSON.stringify(organiserView(b))).not.toContain(A);
    expect(organiserView(b).questions).toHaveLength(3);
    moderate(b, removed.question.id, "reopen"); // restore
    expect(attendeeView(b, A).questions).toHaveLength(3);
  });

  it("upvotes toggle, once per device, not on your own or removed questions; no downvote", () => {
    const b = newBoard();
    const r = ask(b, { sessionId: "s", text: "Vote on me", deviceId: A });
    if (!r.ok) throw new Error();
    expect(vote(b, r.question.id, A)).toBeNull(); // own
    expect(vote(b, r.question.id, B)!.voters).toEqual([B]);
    expect(vote(b, r.question.id, B)!.voters).toEqual([]);
    vote(b, r.question.id, B); vote(b, r.question.id, C);
    expect(r.question.voters).toHaveLength(2);
    moderate(b, r.question.id, "hide");
    expect(vote(b, r.question.id, C)).toBeNull(); // removed
    expect(r.question.voters).toHaveLength(2); // a vote can only add or take back your own upvote
  });

  it("pins one question at a time and sorts pinned, then votes, answered last", () => {
    const b = newBoard();
    const ids = ["First one", "Second one", "Third one"].map((t, i) => { const r = ask(b, { sessionId: "s", text: t, deviceId: [A, B, C][i] }, i); if (!r.ok) throw new Error(); return r.question.id; });
    vote(b, ids[1], A); vote(b, ids[1], C);
    moderate(b, ids[2], "pin");
    moderate(b, ids[0], "pin");
    expect(b.questions.filter(q => q.pinned).map(q => q.id)).toEqual([ids[0]]);
    moderate(b, ids[0], "answered");
    const sorted = sortQuestions(attendeeView(b, A).questions, "top").map(q => q.text);
    expect(sorted).toEqual(["Second one", "Third one", "First one"]);
    expect(b.questions[0].pinned).toBe(false); // answered unpins
  });
});

const quiz: Quiz = { id: "t", sessionId: "s", title: "Test", questions: [
  { text: "Q1", options: ["a", "b", "c", "d"], correct: 2, seconds: 10 },
  { text: "Q2", options: ["a", "b"], correct: 0, seconds: 10 },
] };

describe("quiz", () => {
  it("scores faster correct answers higher", () => {
    expect(points(false, 0, 10_000)).toBe(0);
    expect(points(true, 0, 10_000)).toBe(1000);
    expect(points(true, 10_000, 10_000)).toBe(500);
    expect(points(true, 2_000, 10_000)).toBeGreaterThan(points(true, 8_000, 10_000));
  });

  it("validates nicknames", () => {
    const g = newGame("t");
    expect(join(g, A, "x").ok).toBe(false);
    expect(join(g, A, "Ada").ok).toBe(true);
    expect(join(g, B, "ada")).toMatchObject({ ok: false, status: 409 });
    expect(join(g, A, "Ada Again").ok).toBe(true); // rename own
    expect(Object.keys(g.players)).toHaveLength(1);
  });

  it("runs a full game and never leaks the answer early", () => {
    const g = newGame("t");
    join(g, A, "Ada", 0); join(g, B, "Bola", 0);
    expect(answer(g, quiz, A, 0, 2, 1).ok).toBe(false); // lobby
    expect(host(g, quiz, "start", 1000).ok).toBe(true);
    const pv = playerView(g, quiz, A, 1000);
    expect(pv.question?.correct).toBeUndefined();
    expect(pv.question?.counts).toBeUndefined();
    expect(JSON.stringify(pv)).not.toContain(B);

    expect(answer(g, quiz, A, 0, 2, 2000).ok).toBe(true);
    expect(answer(g, quiz, A, 0, 1, 2100).ok).toBe(false); // one answer only
    expect(answer(g, quiz, B, 1, 0, 2100).ok).toBe(false); // wrong index
    expect(answer(g, quiz, B, 0, 7, 2100).ok).toBe(false); // bad option
    expect(answer(g, quiz, B, 0, 0, 3000).ok).toBe(true);

    tick(g, 1000 + 10_000 + 600);
    expect(g.phase).toBe("reveal");
    const after = playerView(g, quiz, A, 12_000);
    expect(after.question?.correct).toBe(2);
    expect(after.me?.answer).toMatchObject({ option: 2, correct: true });
    expect(after.me?.streak).toBe(1);
    expect(leaderboard(g)[0].nickname).toBe("Ada");

    expect(host(g, quiz, "leaderboard", 13_000).ok).toBe(true);
    expect(playerView(g, quiz, B, 13_000).top?.map(r => r.nickname)).toEqual(["Ada", "Bola"]);
    expect(host(g, quiz, "next", 14_000).ok).toBe(true);
    expect(g.index).toBe(1);
    expect(answer(g, quiz, A, 1, 1, 15_000).ok).toBe(true);
    host(g, quiz, "reveal", 16_000);
    expect(g.players[A].streak).toBe(0);
    expect(g.players[B].streak).toBe(0); // didn't answer
    host(g, quiz, "next", 17_000);
    expect(g.phase).toBe("final");
    expect(answer(g, quiz, A, 1, 0, 17_500).ok).toBe(false);
    host(g, quiz, "reset", 18_000);
    expect(g).toMatchObject({ phase: "lobby", index: -1, players: {} });
  });

  it("rejects answers after time runs out", () => {
    const g = newGame("t");
    join(g, A, "Ada", 0);
    host(g, quiz, "start", 0);
    expect(answer(g, quiz, A, 0, 2, 10_600).ok).toBe(false);
  });
});

describe("rebuildScores", () => {
  it("derives score and streak from stored answers", async () => {
    const { rebuildScores } = await import("@/lib/interact/quiz");
    const g = newGame("t");
    g.phase = "question"; g.index = 2;
    g.players = {
      [A]: { deviceId: A, nickname: "Ada", joinedAt: 0, score: 0, streak: 0, answers: { 0: { option: 0, at: 0, points: 900, correct: true }, 1: { option: 0, at: 0, points: 800, correct: true } } },
      [B]: { deviceId: B, nickname: "Bola", joinedAt: 0, score: 0, streak: 0, answers: { 0: { option: 1, at: 0, points: 0, correct: false }, 2: { option: 2, at: 0, points: 700, correct: true } } },
      [C]: { deviceId: C, nickname: "Chi", joinedAt: 0, score: 0, streak: 0, answers: { 0: { option: 0, at: 0, points: 600, correct: true } } },
    };
    rebuildScores(g);
    expect([g.players[A].score, g.players[A].streak]).toEqual([1700, 2]); // Q3 still open: streak kept
    expect([g.players[B].score, g.players[B].streak]).toEqual([700, 1]);
    expect([g.players[C].score, g.players[C].streak]).toEqual([600, 0]); // missed Q2
    g.phase = "reveal";
    rebuildScores(g);
    expect(g.players[A].streak).toBe(0); // didn't answer Q3 in time
  });
});
