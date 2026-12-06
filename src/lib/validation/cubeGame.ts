import { z } from "zod";

const gridSchema = (n: number) =>
  z.array(z.array(z.number().int().min(0).max(1)).length(n)).length(n);

// One confirmed round, as produced by generateValidRound() and held in
// client state through the setup wizard until the final "방 생성"
// commit. correctAnswer travels with the draft so the wizard can send
// it to createCubeRoomAction at commit time, but it is NEVER rendered
// anywhere in the wizard UI itself (R4). cubeSize is chosen PER ROUND now
// (R: 매 라운드 문제 만들 때마다 큐브 크기를 바꿀 수 있게, 기본값 3x3x3) --
// moved here from the top-level setup schema, same pattern as
// math-tower's per-round layerCount. Each view's own dimensions must
// match this round's cubeSize (checked by the refine below) rather than
// a room-wide value every round was once required to share.
export const cubeRoundDraftSchema = z
  .object({
    mode: z.enum(["MAX", "MIN"]),
    cubeSize: z.number().int().min(2, "2 이상이어야 합니다").max(5, "5 이하여야 합니다"),
    frontView: z.array(z.array(z.number().int().min(0).max(1))).min(2).max(5),
    sideView: z.array(z.array(z.number().int().min(0).max(1))).min(2).max(5),
    topView: z.array(z.array(z.number().int().min(0).max(1))).min(2).max(5),
    correctAnswer: z.number().int().min(0),
  })
  .refine(
    (v) =>
      v.frontView.length === v.cubeSize &&
      v.sideView.length === v.cubeSize &&
      v.topView.length === v.cubeSize,
    { message: "큐브 크기가 뷰 데이터와 일치하지 않습니다", path: ["cubeSize"] },
  );

export type CubeRoundDraft = z.infer<typeof cubeRoundDraftSchema>;

// Room setup: round_count rounds must all be confirmed before this is
// submitted (enforced client-side by the wizard, re-checked here by
// requiring rounds.length === roundCount).
export const cubeSetupSchema = z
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
    // LIVE in-game dashboard's answer visibility, but that's now
    // unconditionally hidden until ROUND_FINISHED (R: 라운드 진행 중엔 항상
    // 숨김, 라운드 끝나면 공개) -- same posture as math-tower/devils-plan.
    // The checkbox with this same label now instead controls whether
    // CubeRoomSetupForm's own "새로고침" preview shows the correct
    // answer, which is a pure client-side render decision (nothing to
    // persist), so it is intentionally NOT part of this server-validated
    // schema.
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
