import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/appwrite", async orig => ({ ...(await orig<typeof import("@/lib/appwrite")>()), appwriteEnabled: () => false }));
const store = await import("@/lib/quiz-store");
const programme = await import("@/lib/programme-store");
const data = await import("@/lib/data");

const q = (o: Partial<{ text: string; options: string[]; correct: number; seconds: number }> = {}) => ({ text: "Which body registers companies?", options: ["CAC", "SEC"], correct: 0, seconds: 20, ...o });
const S = new Set(["innovation"]);

describe("quiz authoring", () => {
  it("validates questions", () => {
    expect(store.cleanQuiz({ title: "", questions: [q()] }, S).ok).toBe(false);
    expect(store.cleanQuiz({ title: "T", questions: [] }, S).ok).toBe(false);
    expect(store.cleanQuiz({ title: "T", questions: [q({ options: ["Only one"] })] }, S)).toMatchObject({ ok: false, error: expect.stringContaining("two answers") });
    expect(store.cleanQuiz({ title: "T", questions: [q({ options: ["A", "", "B"] })] }, S)).toMatchObject({ ok: false, error: expect.stringContaining("empty answer") });
    expect(store.cleanQuiz({ title: "T", questions: [q({ correct: 5 })] }, S)).toMatchObject({ ok: false, error: expect.stringContaining("correct answer") });
    const ok = store.cleanQuiz({ title: " Warm-up ", sessionId: "ghost", questions: [q({ seconds: 7 })] }, S);
    expect(ok).toMatchObject({ ok: true, value: { title: "Warm-up", sessionId: "", questions: [{ seconds: 20 }] } });
  });

  it("phones get summaries only; the server keeps the answers", async () => {
    const r = await store.saveQuiz(null, { title: "Company law", sessionId: "innovation", questions: [q(), q({ correct: 1 })] }, S);
    expect(r.ok).toBe(true);
    const id = r.ok ? r.quiz.id : "";
    const p = await programme.loadProgramme(true);
    expect(p.quizzes.find(x => x.id === id)).toEqual({ id, sessionId: "innovation", title: "Company law", count: 2 });
    expect(JSON.stringify(p)).not.toContain("\"correct\"");
    expect(data.quizForSession("innovation")?.id).toBe(id); // newest quiz for the session
    expect((await store.getQuizFull(id))?.questions[1].correct).toBe(1);
    expect(programme.publicProgramme(p).quizzes).toEqual([]);

    expect((await store.saveQuiz(id, { title: "Company law II", questions: [q()] }, S)).ok).toBe(true);
    expect((await store.getQuizFull(id))?.title).toBe("Company law II");
    await store.deleteQuiz(id);
    expect(await store.getQuizFull(id)).toBeNull();
    expect((await store.getQuizFull("warmup"))?.questions.length).toBe(5); // sample quiz while the sample programme shows
  });
});
