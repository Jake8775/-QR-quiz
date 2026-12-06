import { z } from "zod";

const operatorSchema = z.enum(["+", "-", "*", "/"]);

const termSchema = z.object({
  operator: operatorSchema,
  number: z.number().int().min(1).max(15),
});

const answerComboSchema = z.object({
  displayExpression: z.string().min(1),
  cellIndexOptions: z
    .array(z.array(z.number().int().min(0).max(8)).length(3))
    .min(1),
});

// One confirmed round, as produced by generateValidRound() and held in
// client state through the setup wizard until the final "방 생성" commit.
export const devilsPlanRoundDraftSchema = z.object({
  terms: z.array(termSchema).length(9),
  targetNumber: z.number().int(),
  answerCombinations: z.array(answerComboSchema).min(1),
});

export type DevilsPlanRoundDraft = z.infer<typeof devilsPlanRoundDraftSchema>;

// Room setup: round_count rounds must all be confirmed before this is
// submitted (enforced client-side by the wizard, re-checked here by
// requiring rounds.length === roundCount).
export const devilsPlanSetupSchema = z
  .object({
    topic: z.string().trim().min(1, "주제를 입력해주세요").max(200),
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
    // answerVisibleToPresenter (진행자 화면에 정답 표시) used to gate the
    // LIVE in-game dashboard's unsolved-combo visibility, but that's now
    // unconditionally hidden until ROUND_FINISHED (R: 라운드 진행 중엔 항상
    // 숨김, 라운드 끝나면 공개) -- same posture as math-tower, which never
    // had this toggle at all. The checkbox with this same label now
    // instead controls whether DevilsPlanRoomSetupForm's own "새로고침"
    // preview shows its answer list, which is a pure client-side render
    // decision (nothing to persist -- the presenter already has the
    // round's full data in their own browser state at that point), so it
    // is intentionally NOT part of this server-validated schema.
    // Team mode: participants join one of groupCount teams via the
    // same group+PIN flow TEAM/GROUP already use. The first-come-
    // first-served claim/attempt mechanic itself is unaffected -- only
    // final scoring adds a team-average alongside individual standings.
    teamMode: z.boolean(),
    groupCount: z
      .number()
      .int()
      .min(2, "조 개수는 2개 이상이어야 합니다")
      .max(20, "조 개수는 20개 이하여야 합니다")
      .optional(),
    rounds: z.array(devilsPlanRoundDraftSchema).min(1),
  })
  .refine((v) => v.rounds.length === v.roundCount, {
    message: "모든 라운드를 확정해야 방을 생성할 수 있습니다",
    path: ["rounds"],
  })
  .refine((v) => !v.teamMode || v.groupCount !== undefined, {
    message: "팀전에서는 조 개수를 입력해야 합니다",
    path: ["groupCount"],
  });

export type DevilsPlanSetupInput = z.infer<typeof devilsPlanSetupSchema>;

// Participant submission: 3 distinct cell indices in 0..8, order
// preserved (the first cell's own operator is discarded, so order
// changes which expression is built).
export const cellSelectionSchema = z
  .object({
    cellIndices: z.array(z.number().int().min(0).max(8)).length(3),
  })
  .refine((v) => new Set(v.cellIndices).size === 3, {
    message: "서로 다른 3개의 칸을 선택해주세요",
    path: ["cellIndices"],
  });
