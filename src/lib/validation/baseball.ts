import { z } from "zod";

// A valid baseball answer: exactly `digitCount` digits, all distinct
// (no repeated digit) -- same rule applies to both the presenter's
// pre-entered round answers and every participant's submitted guess.
export function isValidBaseballNumber(value: string, digitCount: number): boolean {
  if (!/^[0-9]+$/.test(value)) return false;
  if (value.length !== digitCount) return false;
  return new Set(value).size === value.length;
}

// Room setup: presenter picks a shared digit count (2~5) and enters the
// answer for every round up front (R6 -- confirmed with the user), plus
// how many seconds each turn gets once "정답시도?" is pressed.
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
      .array(z.string())
      .min(1, "라운드는 1개 이상이어야 합니다")
      .max(10, "라운드는 10개 이하여야 합니다"),
  })
  .refine(
    (v) => v.roundAnswers.every((a) => isValidBaseballNumber(a, v.digitCount)),
    {
      message: "정답은 지정한 자리수만큼, 서로 다른 숫자로만 구성되어야 합니다",
      path: ["roundAnswers"],
    },
  );

export type BaseballSetupInput = z.infer<typeof baseballSetupSchema>;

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
