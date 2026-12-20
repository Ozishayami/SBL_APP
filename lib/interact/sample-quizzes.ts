import type { Quiz } from "./quiz";

/**
 * SAMPLE quiz for design and testing. Organisers will write their own quizzes in
 * the organiser dashboard (WP16). Check facts before using any of these live.
 */
export const quizzes: Quiz[] = [
  {
    id: "warmup",
    sessionId: "innovation",
    title: "Business law warm-up",
    questions: [
      { text: "Which body registers companies in Nigeria?", options: ["Corporate Affairs Commission", "Securities and Exchange Commission", "Central Bank of Nigeria", "Federal Inland Revenue Service"], correct: 0, seconds: 20 },
      { text: "Which Act did the Companies and Allied Matters Act 2020 repeal?", options: ["Investments and Securities Act 2007", "Companies and Allied Matters Act 1990", "Banks and Other Financial Institutions Act 1991", "Arbitration and Conciliation Act 1988"], correct: 1, seconds: 20 },
      { text: "Under CAMA 2020, what is the minimum number of members for a private company?", options: ["One", "Two", "Seven", "Fifty"], correct: 0, seconds: 15 },
      { text: "In what year was the Nigeria Data Protection Act enacted?", options: ["2019", "2021", "2023", "2024"], correct: 2, seconds: 15 },
      { text: "Which law established the Federal Competition and Consumer Protection Commission?", options: ["FCCPA 2018", "CAMA 2020", "ISA 2007", "NDPA 2023"], correct: 0, seconds: 20 },
    ],
  },
];

export const getQuiz = (id: string) => quizzes.find(q => q.id === id);
export const quizForSession = (sessionId: string) => quizzes.find(q => q.sessionId === sessionId);
