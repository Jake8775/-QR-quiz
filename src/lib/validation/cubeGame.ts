import { z } from "zod";

const gridSchema = (n: number) =>
  z.array(z.array(z.number().int().min(0).max(1)).length(n)).length(n);

// One confirmed round, as produced by generateValidRound() and held in
// client state through the setup wizard until the final "방 생성"
// commit. correctAnswer travels with the draft so the wizard can send
// it to createCubeRoomAction at commit time, but it is NEVER rendered
// anywhere in the wizard UI itself (R4).
export const cubeRoundDraftSchema = z.object({
  mode: z.enum(["MAX", "MIN"]),
  frontView: z.array(z.array(z.number().int().min(0).max(1))).min(2).max(5),
  sideView: z.array(z.array(z.number().int().min(0).max(1))).min(2).max(5),
  topView: z.array(z.array(z.number().int().min(0).max(1))).min(2).max(5),
  correctAnswer: z.number().int().min(0),
});

export type CubeRoundDraft = z.infer<typeof cubeRoundDraftSchema>;

// Room setup: round_count rounds must all be confirmed before this is
// submitted (enforced client-side by the wizard, re-checked here by
// requiring rounds.length === roundCount). cubeSize is room-wide
// (shared by every round), unlike devils-plan which has no per-run
// shared dimension.
export const cubeSetupSchema = z
  .object({
    topic: z.string().trim().min(1, "주제를 입력해주세요").max(200),
    cubeSize: z.number().int().min(2, "2 이상이어야 합니다").max(5, "5 이하여야 합니다"),
    roundCount: z
      .number()
      .int()
      .min(1, "라운드는 1개 이상이어야 합니다")
      .max(10, "라운드는 10개 이하여야 합니다"),
    timeLimitSeconds: z
      .number()
      .int()
      .min(5, "5초 이상이어야 합니다")
      .max(60, "60초 이하여야 합니다"),
    correctPoints: z
      .number()
      .int()
      .min(1, "1점 이상이어야 합니다")
      .max(10000, "10000점 이하여야 합니다"),
    wrongPoints: z
      .number()
      .int()
      .min(1, "1점 이상이어야 합니다")
      .max(10000, "10000점 이하여야 합니다"),
    answerVisibleToPresenter: z.boolean(),
    // Team mode: participants join one of groupCount teams via the
    // same group+PIN flow TEAM/GROUP already use. The first-come-
    // first-served claim/attempt mechanic itself is unaffected -- any
    // team member may still claim individually -- only final scoring
    // adds a team-average alongside individual standings.
    teamMode: z.boolean(),
    groupCount: z
      .number()
      .int()
      .min(2, "조 개수는 2개 이상이어야 합니다")
      .max(20, "조 개수는 20개 이하여야 합니다")
      .optional(),
    rounds: z.array(cubeRoundDraftSchema).min(1),
  })
  .refine((v) => v.rounds.length === v.roundCount, {
    message: "모든 라운드를 확정해야 방을 생성할 수 있습니다",
    path: ["rounds"],
  })
  .refine(
    (v) => v.rounds.every((r) => r.frontView.length === v.cubeSize),
    { message: "라운드의 큐브 크기가 설정과 일치하지 않습니다", path: ["rounds"] },
  )
  .refine((v) => !v.teamMode || v.groupCount !== undefined, {
    message: "팀전에서는 조 개수를 입력해야 합니다",
    path: ["groupCount"],
  });

export type CubeSetupInput = z.infer<typeof cubeSetupSchema>;

// Participant submission: a single non-negative integer guess.
export const cubeGuessSchema = z.object({
  submittedValue: z.number().int().min(0),
});

export { gridSchema };
