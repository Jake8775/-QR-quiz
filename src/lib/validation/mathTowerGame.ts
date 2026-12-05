import { z } from "zod";

const operatorSchema = z.enum(["+", "-", "*", "/"]);
const blockSchema = z.object({
  operator: operatorSchema,
  number: z.number().int().min(1).max(15),
});

const answerComboSchema = z.object({
  displayExpression: z.string().min(1),
  blockIndexOptions: z.array(z.array(z.number().int().min(0))).min(1),
});

// One confirmed round, as produced by generateValidRound(layerCount)
// and held in client state through the setup wizard until the final
// "방 생성" commit. layerCount varies per ROUND (the presenter can pick
// a different one for each round, e.g. 2층 then 3층 then 5층 as
// difficulty ramps up -- R: 라운드마다 목표층수를 진행자가 바꿔서 문제
// 생성할 수 있게), unlike devils-plan's fixed-3, so blocks/
// answerCombinations are variable-length here. Capped at 5 (not the
// DB/generateRound ceiling of 7, R: 최대층수는 5층까지면 충분) -- this
// is the app-level ceiling for NEWLY created rounds; the DB CHECK
// constraint and generateValidRound itself still allow up to 7
// unchanged, so any room created before this change with a 6 or 7
// layer round keeps working.
export const mathTowerRoundDraftSchema = z
  .object({
    layerCount: z.number().int().min(2).max(5),
    blocks: z.array(blockSchema).min(1),
    targetNumber: z.number().int(),
    answerCombinations: z.array(answerComboSchema).min(1),
  })
  .refine((v) => v.blocks.length >= 2 * v.layerCount, {
    message: "후보블록 개수는 목표층수의 2배 이상이어야 합니다",
    path: ["blocks"],
  });

export type MathTowerRoundDraft = z.infer<typeof mathTowerRoundDraftSchema>;

// Room setup: round_count rounds must all be confirmed before this is
// submitted (enforced client-side by the wizard, re-checked here by
// requiring rounds.length === roundCount). Each round's own layerCount
// (see mathTowerRoundDraftSchema above) is independent -- the
// presenter picks it per round in the ROUNDS step of
// MathTowerRoomSetupForm, not once for the whole room.
export const mathTowerSetupSchema = z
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
      .max(120, "120초 이하여야 합니다"),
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
    // Unlike cube/devils-plan, there is no "진행자 화면에 정답 표시" toggle
    // here -- this game's answer combos are never consumed, so showing
    // any combo (or a CORRECT attempt's expression) to anyone before
    // ROUND_FINISHED would let every other participant/team just copy
    // it for free points (R: 수식의탑은 진행자 화면에서 라운드마다 전체
    // 정답 조합이나 시도기록이 보이면 안된다, 라운드가 종료되면 공개). This
    // is a security property, not a presenter preference, so it is
    // enforced unconditionally server-side (status/state routes) rather
    // than exposed as a settable field.
    // Team mode: participants join one of groupCount teams via the
    // same group+PIN flow TEAM/GROUP already use. Unlike the other 3
    // brain games, team mode here changes scoring itself (team-direct-
    // sum, no individual points) -- see teamTotals.ts.
    teamMode: z.boolean(),
    groupCount: z
      .number()
      .int()
      .min(2, "조 개수는 2개 이상이어야 합니다")
      .max(20, "조 개수는 20개 이하여야 합니다")
      .optional(),
    rounds: z.array(mathTowerRoundDraftSchema).min(1),
  })
  .refine((v) => v.rounds.length === v.roundCount, {
    message: "모든 라운드를 확정해야 방을 생성할 수 있습니다",
    path: ["rounds"],
  })
  .refine((v) => !v.teamMode || v.groupCount !== undefined, {
    message: "팀전에서는 조 개수를 입력해야 합니다",
    path: ["groupCount"],
  });

export type MathTowerSetupInput = z.infer<typeof mathTowerSetupSchema>;

// Participant submission: layerCount distinct block indices, order
// preserved (the topmost/first-selected block's own operator is
// discarded). Kept at the DB/generateRound ceiling of 7 here
// (NOT narrowed to 5 like mathTowerRoundDraftSchema above) so a room
// created before the 5-layer cap was introduced, with a 6 or 7 layer
// round already stored, still accepts valid submissions. layerCount
// itself isn't known to this schema (it varies per room) -- the route
// re-validates length === round.layer_count after parsing.
export const blockSelectionSchema = z
  .object({
    blockIndices: z.array(z.number().int().min(0)).min(2).max(7),
  })
  .refine((v) => new Set(v.blockIndices).size === v.blockIndices.length, {
    message: "서로 다른 블록을 선택해주세요",
    path: ["blockIndices"],
  });
