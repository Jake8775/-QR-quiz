> ⚠️ **이 파일은 임시 작업 계획 문서입니다.**
> 12/8 행사 이후, 이 계획대로 구현을 완료하면 이 파일(`MODE_UNIFICATION_PLAN.md`)은
> 더 이상 필요 없으므로 **삭제**하십시오. (구현을 진행하는 Claude/작업자는 작업 완료 후
> `git rm MODE_UNIFICATION_PLAN.md`로 반드시 제거할 것 — 영구 보존 문서 아님.)

# Quiz 플랫폼 3단계 작업 계획 (12/8 행사 대비)

## Context

2026-12-08 행사를 앞두고 두뇌게임(야구/큐브/데블스플랜) 3종의 버그 수정 + UX개선(9개 항목, 이미 완료·커밋됨 — 커밋 `8deecf5`)에 이어, 사용자가 전체 아키텍처 재구성을 요청했다:

> "지금 개인전,팀전,개인별 출제전, 조별 출제전, 두뇌게임 5개모드가있어... 개인전과 팀전을 합치고 개인별/조별 출제전을 합치고 두뇌게임 납두면 3개모드로 운영가능하고... 두뇌게임도 데블스플랜/야구/큐브 모두 팀전 지원하자"

행사가 3일 앞으로 다가온 시점에서 이 정도 범위의 리팩토링을 전부 완성해서 실전에 투입하는 건 위험이 크다는 점을 사용자에게 먼저 확인했고, 사용자가 "2단계는 지금 커밋/푸시, 조사·설계는 계속 진행 후 md로 정리"로 방향을 정했다.

추가로 사용자가 두 가지 신규 요청을 더 추가했다(아래 2부/3부).

## 진행 상황 (2026-12-05 기준)

- **2부(큐브/데블스플랜 정답 공개 토글): 완료, 커밋/푸시됨 — `773af54`.** 아래 2부 섹션은 실제 구현 내용으로 갱신됨.
- **3부(15÷12×8=10 이슈): 조사 완료, 버그 아님으로 확정 — 코드 변경 없음.**
- **1부(3모드 통합 아키텍처): 설계만 완료, 구현 보류.** 12/8 행사에서는 두뇌게임을 사용하지 않기로 확인했고, 1부는 행사 당일 실제로 쓰는 진행자출제전/참가자출제전 흐름까지 건드리는 작업이라, 사용자가 **행사 이후로 전체 미루기로 결정**했다. 아래 1부 섹션은 여전히 **미구현 설계안**이다 — 착수 전 재검토 필요(아래 종합 적용 순서 참고).

---

# 1부 — 3모드 통합 아키텍처 (진행자출제전 / 참가자출제전 / 두뇌게임)

## 1-0. 설계 원칙 (사용자 확정사항)

사용자가 명확히 범위를 좁혔다: **"퀴즈 생성시 제일 상단에서 개인전인지 팀전인지 선택하고 다른건 하던대로 하면 되는거잖아"** — 즉 기존 생성/방 흐름 자체는 그대로 두고, (1) 퀴즈·방 생성 화면 최상단에 개인전/팀전 토글만 추가 (2) 기존 "퀴즈 유형" 필터 드랍박스 옆에 개인전/팀전 구분 드랍박스를 추가하는 **최소 변경**으로 제한한다.

이에 따라 핵심 결정:
- **DB `quizzes.mode`의 5개 값(NORMAL/TEAM/SOLO/GROUP/MATH_GAME)은 그대로 유지한다.** enum을 3개로 합치는 마이그레이션은 모든 `mode === "X"` 비교 코드를 전부 건드려야 해서 위험이 훨씬 크다. 대신 **UI 레이어에서만** "진행자출제전(NORMAL∪TEAM) / 참가자출제전(SOLO∪GROUP) / 두뇌게임(MATH_GAME)"으로 묶어 보여준다.
- 퀴즈/방 생성 라우트는 유지하고, 그 위에 토글 래퍼만 얹는다.
- 홈 화면 버튼 5개 → 3개로 축소.

## 1-1. 조사로 확인된 현재 구조 (신뢰도 높음, 직접 코드 확인됨)

**NORMAL ↔ TEAM** 차이는 정확히 3곳뿐:
1. `quizzes.mode` 컬럼 값 (CHECK 제약: `check (mode in ('NORMAL','GROUP','TEAM','SOLO','MATH_GAME'))`)
2. 방 생성 액션: `rooms/actions.ts`의 `createRoomAction`(NORMAL) vs `rooms/team-actions.ts`의 `createTeamRoomAction`(TEAM, `groupCount` 받아 `groups`를 CONFIRMED로 즉시 생성)
3. 참가자 입장: `room/[joinCode]/page.tsx`의 `usesGroupJoinFlow = mode==="GROUP"||mode==="TEAM"`

점수 집계는 `run-status/route.ts`의 `usesGroupScores = mode==="GROUP"||mode==="TEAM"` 한 줄로 분기, `buildGroupScores()`(`src/lib/groupMode/leaderboard.ts`)를 그대로 재사용. TEAM 전용 DB 테이블은 **없음** — GROUP의 `groups`/`group_question_slots`를 그대로 씀.

**SOLO ↔ GROUP** 차이는 7곳(groupCount 유무, mode 값, 사전생성 여부, PIN플로우 유무, `hideGroupMechanics`, groupScores 제외, 에러문구)뿐이고 나머지(`src/lib/groupMode/` 거의 전체, `GroupWorkspace.tsx` 등)는 완전 공유.

**현재 UI 실태** (추측 아니라 실제 확인):
- 홈 화면(`src/app/admin/(protected)/page.tsx`)은 드랍박스가 아니라 **5개 버튼(Link) 나열**.
- `QuizListGrid.tsx`의 `ModeFilterDropdown`(버튼+체크박스 패널, `<select>` 아님) — "퀴즈 유형: 전체" 등 라벨, `MODE_SECTIONS` 5개. 이게 사용자가 말한 "모드 구분 드랍박스".
- 코드베이스 전체에서 `<select>` 태그는 `GroupMoveMemberModal.tsx`(조원 이동용, 무관) 1곳뿐.
- "개인전/팀전" 구분 드랍박스는 **현재 존재하지 않음** — 신규 추가 대상.

## 1-2. 단계별 구현 계획

### 1단계 — 공용 유틸 (`src/lib/modeGroups.ts`, 신규, 위험 매우 낮음)
NORMAL/TEAM/SOLO/GROUP/MATH_GAME ↔ "진행자출제전/참가자출제전/두뇌게임" 매핑을 한 곳에 집중:
```ts
export type TopLevelGameType = "PRESENTER_AUTHORED" | "PARTICIPANT_AUTHORED" | "BRAIN_GAME";

export const TOP_LEVEL_MODES: Record<TopLevelGameType, QuizMode[]> = {
  PRESENTER_AUTHORED: ["NORMAL", "TEAM"],
  PARTICIPANT_AUTHORED: ["SOLO", "GROUP"],
  BRAIN_GAME: ["MATH_GAME"],
};
export function topLevelGameTypeOf(mode: QuizMode): TopLevelGameType { ... }
export function isTeamMode(mode: QuizMode): boolean { return mode === "TEAM" || mode === "GROUP"; }
```
개인전/팀전 토글의 타입명은 `"INDIVIDUAL" | "TEAM"`으로 — 기존 `QuizMode`에 이미 `"SOLO"`(개인별출제전)가 있어서 이름 충돌 주의.

### 2단계 — 진행자출제전 통합 (NORMAL∪TEAM, 위험 낮음)
- 신규 `quizzes/new-unified/page.tsx` + `_components/QuizEditorWithModeToggle.tsx`: 기존 `QuizEditor`(이미 `mode` prop 지원, QuizEditor.tsx:111-113)를 감싸는 얇은 래퍼. 최상단에 개인전/팀전 버튼 토글만 추가, `key={mode}`로 토글 전환 시 입력 중이던 문항 초기화.
- 홈 화면 버튼을 이 라우트로 교체.
- 기존 `quizzes/new`, `quizzes/new-team`은 **삭제하지 않음**(하위 호환, 다른 곳에서 참조 가능성).
- `QuizListActions.tsx`는 무변경 — 저장된 mode에 따라 기존 TEAM 모달 분기가 그대로 동작.

### 3단계 — 참가자출제전 통합 (SOLO∪GROUP, 위험 중간)
`GroupRoomSetupForm`이 `SoloRoomSetupForm`의 상위집합이 아니라 독립 컴포넌트이므로, 토글로 두 컴포넌트를 조건부 렌더링:
- 신규 `rooms/new-participant-authored/page.tsx` + `_components/ParticipantAuthoredSetupForm.tsx` — 토글 상태에 따라 기존 `SoloRoomSetupForm`/`GroupRoomSetupForm`을 그대로 렌더링(로직 무변경, 패딩 중복만 1단어 className 조정).
- 백엔드 액션(`createSoloModeRoomAction`/`createGroupModeRoomAction`)은 완전 무변경.

### 4단계 — 두뇌게임 팀전 확장 (위험 가장 높음, 실제 신규 기능)

**DB**: `supabase/migrations/00000000000015_math_game_team_mode.sql`(신규) — `quizzes.mode`에 값을 추가하지 않고 별도 컬럼으로:
```sql
alter table quizzes add column math_game_team_mode boolean not null default false;
```
순수 additive, 기존 row는 전부 `false`로 자동 채워져 하위호환 100% 보장.

**공용 헬퍼 추출**: `createTeamRoomAction`(team-actions.ts)의 "N개 CONFIRMED 조 생성" 루프를 `src/lib/groupMode/createConfirmedGroups.ts`(신규)로 추출해 baseball/cube/devils-plan 3개 액션에서 공유.

**각 서브게임 방 생성 폼**(`BaseballRoomSetupForm`/`CubeRoomSetupForm`/`DevilsPlanRoomSetupForm`)에 개인전/팀전 토글 + 조 개수 input 추가, 대응 액션(`baseball-actions.ts`/`cube-actions.ts`/`devils-plan-actions.ts`)에서 `quizzes.math_game_team_mode` 저장 + 팀전이면 조 즉시 CONFIRMED 생성.

**참가자 입장 플로우 — 가장 중요한 변경점**: `room/[joinCode]/page.tsx`는 현재 `quiz?.mode === "MATH_GAME"`이면 `usesGroupJoinFlow` 체크보다 먼저 즉시 `*ParticipantClient`를 리턴한다(62~88행). 팀전 두뇌게임 참가자가 조/PIN을 고르는 단계가 지금 구조로는 없으므로, **MATH_GAME 분기보다 먼저** "팀전이고 아직 조를 안 골랐으면 GroupJoinFlow" 체크를 추가해야 한다. `math_game_team_mode=false`인 기존 방은 이 조건이 항상 거짓이라 기존 동작은 완전히 그대로 유지됨(회귀 위험 최소화).

**게임 시작 시 팀 스냅샷**: `start/route.ts`에서 `quiz.math_game_team_mode`일 때 `snapshotGroupMembership()`(groupMode/startRun.ts, TEAM과 동일하게 재사용) 호출.

**야구게임 "팀별 한 명씩 로테이션"**(가장 복잡한 부분): `startBaseballRun`에 `teamMode` 파라미터 추가. 팀전이면 GROUP의 `flattenAndStart` 라운드로빈 인터리빙(조 순서 셔플 + 조 내부 순서 유지 + 조 간 교대)과 동일한 알고리즘으로 `seat_number`를 배정. **중요한 단순화**: seat 배정 시점에만 팀 인터리빙을 반영하면, 턴 전환 로직(`nextSeatParticipantId`, `guess/route.ts`, `advanceRound.ts`)은 "seat_number 순환"을 그대로 쓰므로 **전혀 수정 불필요**. `shuffle()` 함수를 `groupMode/startRun.ts`에서 export하거나 `src/lib/shuffle.ts`로 분리해 재사용.

**팀 평균 점수**: `buildGroupScores()`는 `answers` 테이블 전용이라 그대로 못 씀(큐브/데블스플랜은 `cube_attempts`/`devils_plan_attempts`에 점수가 쌓임) — 동일 패턴을 복제한 `src/lib/cubeGame/teamScoreboard.ts`, `src/lib/devilsPlan/teamScoreboard.ts`, `src/lib/baseballGame/teamScoreboard.ts` 3개 신규 파일 필요. `GroupRankingList.tsx` 컴포넌트는 그대로 재사용 가능.

### 5단계 — UI 드랍박스/마커 (위험 낮음, 마지막)
- `QuizListGrid.tsx`의 `ModeFilterDropdown`을 3개 상위유형(진행자출제전/참가자출제전/두뇌게임)으로 축소, 체크 시 내부적으로 해당하는 `QuizMode` 전체를 토글.
- **옆에 개인전/팀전 필터 드랍박스 신규 추가**(라디오: 전체/개인전/팀전) — `queries.ts`의 `QuizListItem`에 `isTeamMode: boolean` 필드 추가(NORMAL→TEAM, GROUP, MATH_GAME+math_game_team_mode 종합 계산).
- 퀴즈 카드 "마커"에 상위유형 뱃지 + 개인전/팀전 보조 뱃지 2개 나란히 표시.

## 1-3. 작업 순서 (의존성/위험도 기준)

| 순서 | 내용 | 위험도 |
|---|---|---|
| 1 | `modeGroups.ts` 신규 | 매우 낮음 |
| 2, 3 | 진행자출제전/참가자출제전 통합 (병렬 가능) | 낮음 |
| 4-1~3 | DB 마이그레이션 + 공용 조생성 헬퍼 | 중간 |
| 4-4, 4-9 | 서브게임 폼 토글 + 팀스코어보드 (병렬 가능) | 낮음 |
| 4-7 | 야구 seat 인터리빙 | 중간 (기존 함수 시그니처 변경) |
| 4-5, 4-6, 4-8 | 참가자 입장 분기순서 수정 + start route 연결 | **중간~높음** (기존 분기 순서 변경 — 가장 조심스럽게) |
| 4-10, 4-11 | 최종 순위 화면 팀 점수 표시 | 낮음 |
| 5 | 드랍박스/마커 UI | 낮음 |

## 1-4. 부작용 방지
- 모든 마이그레이션은 additive(`add column ... default ...`) — 기존 NORMAL/SOLO/GROUP/TEAM/MATH_GAME 방 전부 무영향.
- 기존 라우트(`quizzes/new`, `new-team`, `rooms/new-solo`, `new-group`) 삭제 안 함.
- `room/[joinCode]/page.tsx` 분기 순서 변경은 "새 조건 추가"일 뿐 기존 조건 수정이 아니므로, `math_game_team_mode=false`인 기존 방은 바이트 단위로 동일하게 동작.
- `startBaseballRun`은 `teamMode=false`일 때 기존 코드 경로와 완전히 동일.

## 1-5. 검증 계획
1. 기존 NORMAL/TEAM/SOLO/GROUP 방 각 1개씩 생성 → 기존과 동일하게 동작하는지(회귀 테스트) 확인.
2. 새 통합 페이지에서 개인전/팀전 토글 전환 시 입력 초기화 확인.
3. 두뇌게임 3종 각각 팀전으로 방 생성 → 참가자가 조/PIN 입장 → 플레이 → 최종 화면에 개인+팀 순위 동시 표시 확인.
4. 야구 팀전: 참가자 3팀 이상, 팀별 인원수 다르게 구성 → seat 순서가 팀 인터리빙대로 되는지, 빈 팀 큐가 자연스럽게 스킵되는지 확인.
5. `npx tsc --noEmit`, `npx eslint src/` 전체 통과.

---

# 2부 — 큐브/데블스플랜: 진행자 정답 공개 토글 (완료, 커밋됨 — `773af54`)

## 요구사항 (충족됨)
- 문제/정답 **생성 로직은 전혀 변경하지 않음**(큐브 배치, 데블스플랜 숫자판+연산자 모두 지금처럼 시스템 자동 생성). — 유지됨, `generateRound.ts` 2개 파일 무변경.
- 방 생성 시 진행자가 "정답을 진행 중 바로 볼지 / 숨길지" 선택하는 boolean 토글. **기본값은 "바로 보임"**. — 구현됨.
- 데블스플랜의 "후보 정답 개수"는 토글과 무관하게 **항상 노출**. — 기존부터 그렇게 동작 중이었고, 변경하지 않음(확인 완료).

## 실제 구현 내용

**마이그레이션** (`supabase/migrations/00000000000015_math_game_answer_visibility.sql`, 적용 완료):
```sql
alter table cube_settings add column answer_visible_to_presenter boolean not null default true;
alter table devils_plan_settings add column answer_visible_to_presenter boolean not null default true;
```
Supabase 대시보드 SQL Editor에서 사용자가 직접 실행 완료.

**타입**: `src/types/database.types.ts`의 `cube_settings`/`devils_plan_settings` Row/Insert/Update에 `answer_visible_to_presenter` 추가됨.

**검증 스키마**: `cubeSetupSchema`/`devilsPlanSetupSchema`에 `answerVisibleToPresenter: z.boolean()` 추가됨.

**방 생성 폼**: `CubeRoomSetupForm.tsx`/`DevilsPlanRoomSetupForm.tsx`의 SETTINGS 단계에 "바로 보기/숨기기" 토글 버튼 추가(기본값 true), REVIEW 단계 안내 문구도 토글 반영.

**서버 액션**: `cube-actions.ts`/`devils-plan-actions.ts`의 settings insert에 컬럼 포함.

**진행자 상태 API**: `cube/status/route.ts`는 `settings.answer_visible_to_presenter || round_status === "ROUND_FINISHED"`로 `revealedAnswer` 노출 조건 확장. `devils-plan/status/route.ts`는 `unsolvedCombos` 계산에 동일 조건 적용, `totalAnswerCount`/`remainingAnswerCount`는 손대지 않음.

**진행자 UI**: `CubeLobbyClient.tsx`/`DevilsPlanLobbyClient.tsx`가 `settings.answerVisibleToPresenter`를 각 대시보드에 prop으로 전달, `CubeProgressDashboard.tsx`/`DevilsPlanProgressDashboard.tsx`의 안내 문구를 토글 값에 따라 분기.

**검증**: `npx tsc --noEmit`, `npx eslint src/` 통과 확인. 실제 플레이 재현 테스트는 미실시(코드 레벨 검증만) — 행사 전 실제 방 생성으로 토글 ON/OFF 양쪽 동작 확인 권장.

---

# 3부 — 해결/보류 항목

## 데블스플랜 "15÷12×8=10" — 버그 아님, 수정 불필요
사용자가 "완전한 에러"로 의심했으나, 2단계에서 적용한 연산자 우선순위(×÷ 먼저, 동일 우선순위는 좌→우) 규칙으로 좌→우 계산하면 `15÷12=1.25`, `1.25×8=10` — **수학적으로 정확한 의도된 동작**임을 사용자가 직접 재확인하고 승인함. 중간 계산값이 소수점(1.25)이 되어도 **허용**하기로 확정 — 추가 제약(중간값 정수 강제) 적용하지 않음. 코드 수정 없음.

---

# 종합 적용 순서 (결정됨)

1. **2부(정답 공개 토글)**: ✅ 완료, 커밋/푸시됨(`773af54`).
2. **3부(15÷12×8=10)**: ✅ 조사 완료, 버그 아님 — 조치 불필요.
3. **1부(모드 통합)**: **행사 이후로 전체 보류.** 12/8 행사에서 두뇌게임을 쓰지 않기로 확인되어, 1부의 가장 위험한 부분(4단계: 두뇌게임 팀전)뿐 아니라 1~3단계(진행자/참가자 출제전 UI 통합)까지도 행사 당일 실제로 쓰는 흐름을 건드리므로 통째로 미룬다. 행사가 끝난 뒤 이 문서의 1-1~1-5를 다시 검토하고 ExitPlanMode 승인부터 다시 받을 것.

**행사 이후 재개 시**: 1-2의 1~3단계(위험 낮음, UI 통합)부터 시작해 4단계(두뇌게임 팀전, 위험 가장 높음)는 별도로 분리해 진행하는 걸 권장. 구현이 전부 끝나면 이 파일은 삭제한다(파일 최상단 안내 참고).
