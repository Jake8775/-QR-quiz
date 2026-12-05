import { z } from "zod";

// A valid baseball answer: exactly `digitCount` digits, all distinct
// (no repeated digit) -- same rule applies to both the presenter's
// pre-entered round answers and every participant's submitted guess.
export function isValidBaseballNumber(value: string, digitCount: number): boolean {
  if (!/^[0-9]+$/.test(value)) return false;
  if (value.length !== digitCount) return false;
  return new Set(value).size === value.length;
}

// Each round's answer is either typed in by the presenter ("manual",
// carrying the actual digits -- validated below) or left for the
// server to roll randomly ("random", carrying no digits at all -- the
// presenter must never see a value they didn't type, so the random
// branch of this schema structurally cannot hold an answer string; the
// actual number is generated server-side in baseball-actions.ts and
// never returned to the client in any form).
export const baseballRoundAnswerSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("manual"), answer: z.string() }),
  z.object({ mode: z.literal("random") }),
]);
export type BaseballRoundAnswerInput = z.infer<typeof baseballRoundAnswerSchema>;

// Room setup: presenter picks a shared digit count (2~5) and enters the
// answer for every round up front (R6 -- confirmed with the user), plus
// how many seconds each turn gets once "정답시도?" is pressed. Per round,
// the presenter can instead ask the server to roll a random answer
// (kept hidden from the presenter too).
export const baseballSetupSchema = z
  .object({
    topic: z.string().trim().min(1, "주제를 입력해주세요").max(200),
    digitCount: z
      .number()
      .int()
      .min(2, "자리수는 2자리 이상이어야 합니다")
      .max(5, "자리수는 5자리 이하여야 합니다"),
    timeLimitSeconds: z
      .number()
      .int()
      .min(5, "5초 이상이어야 합니다")
      .max(60, "60초 이하여야 합니다"),
    roundAnswers: z
      .array(baseballRoundAnswerSchema)
      .min(1, "라운드는 1개 이상이어야 합니다")
      .max(10, "라운드는 10개 이하여야 합니다"),
    // Team mode: participants join one of groupCount teams via the
    // same group+PIN flow TEAM/GROUP already use, and take turns one
    // seat per team in round-robin order instead of plain join order
    // (see startBaseballRun's teamMode branch).
    teamMode: z.boolean(),
    groupCount: z
      .number()
      .int()
      .min(2, "조 개수는 2개 이상이어야 합니다")
      .max(20, "조 개수는 20개 이하여야 합니다")
      .optional(),
  })
  .refine(
    (v) =>
      v.roundAnswers.every(
        (a) => a.mode === "random" || isValidBaseballNumber(a.answer, v.digitCount),
      ),
    {
      message: "정답은 지정한 자리수만큼, 서로 다른 숫자로만 구성되어야 합니다",
      path: ["roundAnswers"],
    },
  )
  .refine((v) => !v.teamMode || v.groupCount !== undefined, {
    message: "팀전에서는 조 개수를 입력해야 합니다",
    path: ["groupCount"],
  });

export type BaseballSetupInput = z.infer<typeof baseballSetupSchema>;

// Server-only random-answer generator: digitCount distinct digits (no
// leading-zero restriction -- a guess like "012" is just as valid a
// 3-distinct-digit answer as "123" in this game, same as every
// presenter-typed answer). Rejection sampling is simplest here since
// digitCount tops out at 5 and the collision rate against distinctness
// is low.
export function randomBaseballAnswer(digitCount: number): string {
  const digits = "0123456789".split("");
  for (let i = digits.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [digits[i], digits[j]] = [digits[j], digits[i]];
  }
  return digits.slice(0, digitCount).join("");
}

// Participant guess submission -- same distinctness/length rule as the
// presenter's round answers, parameterized by the run's digitCount.
export function guessSchema(digitCount: number) {
  return z
    .object({ guess: z.string() })
    .refine((v) => isValidBaseballNumber(v.guess, digitCount), {
      message: `${digitCount}자리의 서로 다른 숫자를 입력해주세요`,
      path: ["guess"],
    });
}
