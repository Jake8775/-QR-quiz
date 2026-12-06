# 두뇌게임(MATH_GAME) 신규 생성 규칙

이 문서는 야구게임(BASEBALL)/큐브 공간지각(CUBE_SPATIAL)/수식완성(DEVILS_PLAN)/수식의탑
(MATH_TOWER) 4종을 만들면서 반복된 설계 패턴과 실수를 정리한 것이다. **새 두뇌게임을
추가할 때는 이 문서를 먼저 확인하고, 가능한 모든 지점에서 기존 모듈을 재사용한다.**
"이런 두뇌게임 만들어줘"처럼 막연한 요청이 와도 이 체크리스트를 기준으로 설계·구현한다.

네 게임 모두 `quizzes.mode = 'MATH_GAME'`, `quizzes.math_subgame` 컬럼으로 서브게임을
구분한다. 신규 게임도 이 패턴을 따른다(새 `mode` 값을 만들지 않는다).

## 0. 가장 먼저 결정할 것: 턴 방식 + 진행 추적 축 (두 개의 독립된 설계 결정)

새 두뇌게임을 설계할 때는 서로 독립된 두 가지 축을 각각 결정해야 한다 — 이 결정들이 DB
스키마부터 UI까지 전부를 좌우한다.

### 0-1. 턴 방식 (3가지)

| | **선착순 claim형** (큐브·수식완성) | **좌석 로테이션형** (야구) | **락 없는 동시제출형** (수식의탑) |
|---|---|---|---|
| 턴 시작 | 참가자가 "정답시도?" 버튼을 눌러야 시작 | 서버가 자동으로 다음 사람에게 배정 | 없음 — 라운드가 OPEN이면 누구나 항상 제출 가능 |
| 동시 경합 | 있음 (여러 명이 동시에 클릭 가능) | 없음 (seat_number로 이미 확정) | 있음(이지만 "경합"이 아니라 "독립 제출" — 아래 0-2 참고) |
| 필요한 락 테이블 | `{game}_attempt_locks` 필요 | 불필요 | 불필요 (claim 라우트 자체가 없음) |
| `round_status` 값 | `OPEN / CLAIMED / ROUND_FINISHED / GAME_FINISHED` | `TURN_ACTIVE / ROUND_FINISHED / GAME_FINISHED` | `OPEN / ROUND_FINISHED / GAME_FINISHED` (CLAIMED 없음) |
| `PARTICIPANT_LATENCY_MARGIN_SECONDS` 필요 여부 | 불필요 (본인 클릭으로 시작, 자기 폴링을 기다림) | 필요 (서버가 본인 모르게 턴을 넘김) | 불필요 (개인별 타임아웃 자체가 없음, 라운드 전체 만료만 존재 — `resolveExpiredRound`) |
| force-next-round 라우트 | 단일 라우트, 상태 보고 분기 | `force-finish-round`/`force-next-round` 2개로 분리 | 단일 라우트, claim형과 동일 분기(finishRound/advanceRound) |
| 제출 라우트 개수 | 2개(claim + submit) | N/A(guess 1개) | **1개**(claim 단계 자체가 없어 submit 하나로 압축) |

### 0-2. 진행 추적 축 (2가지) — 턴 방식과 완전히 독립적인 두 번째 결정

| | **전역 영향형** (야구·큐브·수식완성) | **참가자/팀별 독립형** (수식의탑) |
|---|---|---|
| 정답 조합의 소진 여부 | 한 번 맞히면 전역에서 소진(`consumed_at` CAS) — 다른 사람이 같은 조합을 또 맞혀도 의미 없음 | 소진 안 됨 — 참가자/팀마다 독립적으로 각자 맞힐 수 있음 (`{game}_answer_progress` 테이블, `(answer_id, participant_id)` 또는 `(answer_id, group_id)` partial unique index로 "이미 맞혔는지"만 판정) |
| 중복 제출 처리 | 해당 없음(이미 소진되어 다른 사람에게 "오답"으로 보임) | 본인(팀전은 같은 팀)이 이미 맞힌 조합 재제출 시 **완전 무효**(오답감점도 추가점수도 없음, "이미 맞힌 정답입니다" 안내만) |
| 라운드 종료(소진 조건) | "전체 조합 소진" (전역 1회) | "모든 참가자/팀이 각자 전체 조합 달성"(종료조건 B) — 거의 발생 안 하지만 참가자 적고 쉬운 문제면 발생 가능 |
| 진행자 화면 지표 | "정답 N개 중 M개 발견"(전역 카운트) | "정답 N개 중 최고 M개 맞춤 — 현재 1등: {닉네임/팀명}"(참가자/팀별 최고 진행률, 라운드 한정, 0명이면 닉네임 생략) |
| 팀전 점수 집계 | 멤버 개인점수의 **평균**(`teamScoreboard.ts`, `GroupScoreRow.averageScore`) | 팀 단위 **직접 합산**(`teamTotals.ts`, `MathTowerTeamTotal.totalPoints`) — 개인 점수가 따로 없으므로 평균 낼 대상이 없음. `GroupRankingList`/`GroupScoreRow`를 재사용할 수 없고 전용 컴포넌트가 필요하다. |

신규 게임을 설계할 때는 "턴 방식"과 "진행 추적 축"을 각각 독립적으로 선택한다 — 예를 들어
"락 없는 동시제출 + 전역 영향형"이나 "claim형 + 참가자별 독립형" 조합도 이론적으로 가능하다
(현재 4종은 각각 claim형×전역/좌석형×전역/claim형×전역/동시제출형×독립형 네 조합 중
세 가지만 쓰고 있다). **"진행 추적 축"을 놓치기 쉽다** — 턴 방식만 보고 기존 claim형
게임의 `consumed_at` 패턴을 그대로 복제하면, 참가자별 독립 진행이 필요한 게임에서 완전히
잘못된 설계가 된다(실제로 수식의탑 설계 초안에서 이 실수가 발생했었다 — 전역 1회성 소진
패턴을 그대로 복제했다가 나중에 발견되어 재설계됨).

## 1. 재사용해야 하는 공용 모듈 (재구현 금지)

- **`src/lib/standings.ts`의 `assignRanks`** — 공동순위(1,1,3,4) 계산. 참가자 전원(0점
  포함) 배열을 정렬한 뒤 `assignRanks(sorted, (s) => s.totalPoints)`로 호출.
- **`src/lib/groupMode/createConfirmedGroups.ts`의 `createConfirmedGroups`** — 팀전 방
  생성 시 N개의 CONFIRMED 조+PIN을 즉시 만드는 헬퍼. `teamMode && groupCount !== undefined`
  일 때 호출.
- **`src/lib/groupMode/startRun.ts`의 `snapshotGroupMembership`** — 팀전 게임 시작 시
  멤버십을 스냅샷(팀 평균 점수 분모가 중간 이탈로 흔들리지 않게). `start/route.ts`의 새
  분기에서 `isMathGameTeamMode`일 때 호출.
- **`src/lib/shuffle.ts`의 `shuffle`** — Fisher-Yates 셔플. 좌석 로테이션형에서 팀 순서를
  무작위화할 때만 필요(claim형은 필요 없음).
- **`src/lib/mathGameTiming.ts`의 `PARTICIPANT_LATENCY_MARGIN_SECONDS`** — 좌석
  로테이션형에만 적용. claim형엔 쓰지 않는다(주석의 적용 범위를 반드시 재확인 — 과거
  `c51a474` 커밋에서 이 scope 서술이 틀렸던 적이 있다).
- **`src/lib/groupMode/pin.ts`의 `generateGroupPin`** — `createConfirmedGroups` 내부에서
  이미 쓰이므로 직접 호출할 일은 거의 없음.
- **`src/app/admin/(protected)/rooms/_components/TeamModeToggle.tsx`,
  `GroupCountField.tsx`** — 방 생성 **위저드**(콘텐츠를 처음 만드는 3단계 폼)의 개인전/팀전
  토글 + 조개수 입력. 반드시 이 두 컴포넌트를 재사용한다(절대 새로 복붙하지 않는다 — 과거
  3번 복붙됐던 걸 통합한 결과물).
- **`src/app/admin/(protected)/_components/RoomCreateModal.tsx`** — 이미 저장된 콘텐츠로
  **방을 재생성**할 때(`/admin` 목록의 "방 만들기" 버튼) 뜨는 개인전/팀전+조개수 선택
  모달. `TeamModeToggle`/`GroupCountField`(콘텐츠 생성 위저드용)와는 다른 컴포넌트다 —
  헷갈리지 말 것. 신규 두뇌게임도 `GroupModeQuizRowActions.tsx`에서 이 모달을 그대로
  재사용한다.
- **`src/app/admin/(protected)/rooms/[roomId]/_components/GroupRankingList.tsx`** — 팀
  평균 점수 표시 UI. `GroupScoreRow`(`groupId, name, averageScore, members: {nickname,
  totalPoints}[]`) 형태로만 맞추면 WinnerBoard에서 그대로 쓸 수 있다.
- **`src/lib/participantBackground.ts`의 `getAttemptBackgroundState`/
  `ATTEMPT_BACKGROUND_CLASS`** — "내 차례/대기 중" 참가자 화면 배경색.
- **`src/app/admin/(protected)/rooms/[roomId]/_components/GameEndActions.tsx`** — 게임
  종료 화면에서 기록 보존/삭제 선택. 모든 두뇌게임 FINISHED 화면에 반드시 붙인다.
- **`src/app/admin/(protected)/rooms/[roomId]/_components/GroupModeLobbyDashboard.tsx`** —
  팀전 LOBBY의 PIN 관리 화면. `isTeamMode`가 true면 LOBBY에서 반드시 이걸로 분기한다
  (과거 이 연결을 빠뜨려서 "팀전 LOBBY가 개인전과 똑같이 보이는" 버그가 났었다).

## 2. DB 마이그레이션 체크리스트

1. `quizzes_math_subgame_check` CHECK 제약에 새 값 추가(`drop constraint` →
   `add constraint ... check (math_subgame in (..., 'NEW_GAME'))`).
2. `{game}_settings` — `round_count int check (between 1 and 10)`,
   `time_limit_seconds int default N check (between 5 and 60)`. 점수제 게임이면
   `correct_points`/`wrong_points`도 추가(라운드 승수제면 생략 — 야구 선례). 생성 중 정답을
   진행자에게 숨길 수도 있는 구조면 `answer_visible_to_presenter boolean default true`도
   추가(단, 진행자가 직접 정답을 입력하는 방식이면 토글 자체가 무의미 — 야구게임엔 이 컬럼이
   없는 이유).
3. 공개 라운드 콘텐츠 테이블(`{game}_rounds`) — `owner_select` RLS.
4. **비밀 정답은 반드시 별도 테이블로 분리하고 zero-RLS**(모든 role에 정책 없음, service-role만
   접근) — `cube_round_secrets`/`devils_plan_round_answers`/`baseball_round_answers`와
   동일 posture. 진행자에게도 절대 안 보여줘야 하면 cube처럼 완전 격리.
5. claim형이면 `{game}_game_state`(status_version CAS, holder_participant_id,
   claimed_at, claim_expires_at, round_status: OPEN/CLAIMED/ROUND_FINISHED/GAME_FINISHED)
   + `{game}_attempt_locks`(unique(run_id), delete-expired-then-insert-on-conflict) 둘 다
   생성. 좌석형이면 `participants.seat_number`를 재사용하고 game_state에는
   `current_turn_participant_id`/`turn_claimed_at`/`turn_expires_at`만 두고 락 테이블은
   생략.
6. 히스토리 테이블(`{game}_attempts`/`{game}_guesses`) — append-only,
   `round_index`로 스코프(과거 이 스코프를 빠뜨려서 이전 라운드 기록이 새 라운드에 뒤섞인
   버그가 있었다), `result`/`points_delta` 컬럼.
7. 새 컬럼을 추가한 경우 `src/types/database.types.ts`의 해당 테이블 Row/Insert/Update 세
   블록을 전부 수동으로 갱신한다(이 저장소는 `supabase gen types`를 쓰지 않는다).
8. **라운드 콘텐츠(`{game}_rounds`/`{game}_round_answers`/`{game}_settings` 등)는
   `run_id`에만 저장하고 끝내지 말 것 — 신규 게임도 "같은 콘텐츠로 방을 재생성"(방 만들기
   누를 때마다 개인전/팀전 재선택, `00000000000018_room_level_team_mode_and_brain_game_
   templates.sql` 참고)을 지원해야 한다.** 그래서 콘텐츠 테이블마다 `quiz_id` 기준의
   "템플릿" 짝 테이블(`{game}_settings_templates`, `{game}_round_templates`,
   `{game}_round_answer_templates`/`{game}_round_secret_templates`)을 **같이** 만든다 —
   기존 `run_id` 테이블의 컬럼을 `quiz_id`로 바꾸는 게 아니라, 완전히 별도의 새 테이블을
   추가하는 것(기존 진행 중 게임의 읽기 경로를 전혀 안 건드리는 게 핵심). 템플릿 테이블은
   **콘텐츠 정의만** 담고 진행 상태(`consumed_at` 류)는 절대 포함하지 않는다 — 그런 컬럼이
   있는 게임(예: 과거 데블스플랜 설계 초안)은 진행 상태를 별도 run 단위 테이블로 분리한
   뒤(수식의탑의 `math_tower_answer_progress`가 선례) 템플릿을 만든다. 방 생성 액션
   (`create{Game}RoomAction`)은 최초 생성 시 run_id 테이블과 템플릿 테이블
   **양쪽에 동시에** insert하고, 별도의 `reuse{Game}RoomAction(quizId, teamMode,
   groupCount?)`를 만들어 템플릿을 읍어 run_id 테이블로 복사하게 한다(야구처럼 "랜덤"
   값이 있으면 재사용 시점에 다시 굴린다, 저장된 값을 복사하지 않는다).

## 3. 서버 로직 체크리스트

8. `src/lib/{game}/scoreboard.ts` — `build{Game}Standings`: 참가자 전원(0점 포함) 매핑 →
   내림차순 정렬 → `assignRanks` 호출. 재구현하지 말 것.
9. `src/lib/{game}/teamScoreboard.ts`(팀전 지원 시) — `groups.member_snapshot` 순회 →
   멤버별 점수 합산 → `averageScore` → `GroupScoreRow[]`. 기존 3개 구현을 그대로 복제.
10. `src/lib/{game}/advanceRound.ts` — `finishRound`/`advanceRound` 2단계 함수. claim형은
    cube/devils-plan 버전(락 삭제 + CAS update)을 그대로 복제. 좌석형은 baseball의
    `casUpdateGameState`(CAS 실패 시 1회 재시도) 패턴을 쓸 것 — 동시 폴러 레이스를 막기 위함.
11. `src/app/api/admin/rooms/[roomId]/start/route.ts`에 새 분기 추가 — `math_subgame ===
    "NEW_GAME"` 체크 후 `startNewGameRun` 호출, `quiz_runs.team_mode`가 true면
    `snapshotGroupMembership` 호출(아래 14번 참고). 좌석형이면 `startNewGameRun`에
    `teamMode` 인자를 전달해 좌석 인터리빙을 내부에서 처리(`buildTeamInterleavedOrder`
    패턴, `src/lib/baseballGame/startRun.ts` 참고).
12. force-next-round 라우트 — claim형은 "상태 보고 finishRound/advanceRound 중 하나
    호출"하는 단일 라우트, 좌석형은 force-finish-round/force-next-round 2개로 분리.
13. **모든 game_state UPDATE는 `.eq("status_version", state.status_version)` CAS 패턴을
    반드시 적용한다** — 과거 타임아웃과 수동 제출이 동시에 들어와 중복 채점되는 버그
    (`7bcd271` 커밋)가 세 게임에 동시에 있었다.
14. **팀전 여부는 `quizzes.math_game_team_mode`가 아니라 `quiz_runs.team_mode`를 읍는다**
    (status route, start route 모두). `math_game_team_mode`는 이제 "이 콘텐츠가 처음
    만들어질 때의 기본값"일 뿐이고, 실제 방의 팀전 여부는 방 생성 시점에 매번 선택되어
    `quiz_runs.team_mode`에 저장된다(`00000000000018` 참고) — `quizzes` 테이블을 조인해서
    팀전을 판정하는 새 코드를 작성하지 말 것.

## 4. 방 생성 폼 체크리스트

14. 라운드 콘텐츠가 서버 생성+미리보기 확인이 필요하면 `SETTINGS → ROUNDS → REVIEW` 3단계
    위저드(cube/devils-plan 패턴). 진행자가 직접 입력만 하면 되면 단일 페이지 폼(baseball
    패턴).
15. **개인전/팀전 토글과 조 개수 입력은 `TeamModeToggle`/`GroupCountField`를 그대로
    import해서 쓴다.** 조 개수 입력은 **항상 표시**하고 팀전이 아닐 때 비활성화 +
    안내문구("팀전에서만 입력이 필요합니다")로 처리한다 — 토글에 따라 입력 항목 자체가
    사라지게 만들지 말 것(R: 팀전 누를경우 개인전에서만 입력 가능한 항목은 비활성화시키고...
    안내해주면 되잖아). 이건 야구/큐브/수식완성 세 폼 모두와 참가자출제전(SOLO/GROUP)
    통합폼(`ParticipantAuthoredSetupForm.tsx`)에 이미 적용된 패턴이다.
16. zod 스키마에 `teamMode: z.boolean()` + `groupCount: z.number().int().min(2).max(20)
    .optional()` + `.refine((v) => !v.teamMode || v.groupCount !== undefined, {...})` 추가
    (기존 3개 스키마와 동일 패턴).
17. action(`{game}-actions.ts`)에서 `teamMode && groupCount !== undefined`일 때
    `createConfirmedGroups(admin, run.id, groupCount, joinCode)` 호출.

## 5. UI 체크리스트

18. 진행자 `{Game}LobbyClient.tsx`: `LOBBY(팀전=GroupModeLobbyDashboard / 개인전=닉네임
    그리드) → QUESTION_OPEN({Game}ProgressDashboard) → FINISHED({Game}WinnerBoard +
    <GameEndActions quizId={quizId} />)` 3단 구조. 1초 간격 폴링, 팀전 LOBBY일 때만 `/groups`
    추가 폴링.
19. `{Game}ProgressDashboard.tsx`에 "현재 순위 (상위 4명)" 섹션을 `standings.slice(0, 4)`로
    반드시 포함한다 — 세 게임 중 하나만 빠지는 식의 정합성 불일치가 과거에 있었다.
20. 참가자 `{Game}ParticipantClient.tsx`: `POLL_INTERVAL_MS = 2_500`,
    `HEARTBEAT_INTERVAL_MS = 15_000` 상수를 그대로 쓴다.
21. **턴/claim이 바뀔 때 입력값을 갖는 자식 컴포넌트는 반드시 다음 두 가지를 둘 다 적용**
    (하나만 하면 드문 레이스에서 뚫릴 수 있음, 실제로 1인 플레이에서 재현된 버그):
    - 부모가 넘기는 `key`에 "라운드 인덱스 + 보유자 닉네임 + round_status +
      (turn_expires_at 또는 claim_expires_at)" 4요소를 전부 포함시킨다. round_index/
      nickname/status 세 개만으로는 "같은 사람이 턴을 다시 받는 경우"(1인 플레이, 소수 인원)
      를 구분하지 못해 리마운트가 안 일어난다.
    - 컴포넌트 내부에도 그 만료시각 prop이 바뀌면 **렌더 중**(useEffect 아님) 입력 state를
      초기화하는 belt-and-suspenders 가드를 추가한다(`DevilsPlanAttemptBanner.tsx`의 패턴
      참고).

## 6. 주석/문서 복제 시 주의

22. 다른 게임의 주석을 복붙할 때 적용 범위(scope)를 반드시 재검증한다 — "이 로직은 OO일 때만
    필요하다"는 서술이 새 게임에도 그대로 맞는지 확인(과거 `mathGameTiming.ts` 주석이 범위를
    잘못 서술했던 사례가 있음).
23. 완성 후 `MANUAL.md`에 새 서브게임 설명과 관련 마이그레이션을 추가한다. (주의: 이 문서
    작성 시점 기준 `MANUAL.md`는 이미 cube/devils-plan조차 기술하지 않고 "준비 중"이라고
    오기되어 있었다 — 코드가 바뀌면 이 파일도 같이 갱신하는 습관을 들일 것.)

## 7. 의도된 설계 차이 (버그 아님, 혼동 주의)

- **"진행자 화면에 정답 표시" 체크박스(cube/devils-plan 방 만들기 설정 단계)는 라이브
  인게임 대시보드가 아니라, 방 만들기 마법사 자신의 "새로고침" 미리보기만 제어한다 (R:
  문제를 새로고침해서 만들 때 정답이 바로 보일지/숨겨질지를 고르는 용도였는데, 처음 구현 시
  라이브 대시보드용으로 잘못 연결되어 있었음 -- 2026-12 수정). 순수 클라이언트 상태(각
  게임의 `*RoomSetupForm.tsx`)이고 서버로 전송되지 않는다 -- `DevilsPlanGridPreview`/
  `MathTowerBlockPreview`의 `showAnswers` prop이 실제 분기점. devils-plan은 기존
  `answer_visible_to_presenter` DB 컬럼(지금은 라이브 대시보드와 무관, 하위호환으로만 남아
  기본값 true 유지)을 그대로 두고 UI만 재배선했고, math-tower는 원래 이 컬럼 자체가 없었으니
  (아래 세 번째 항목) 폼에 동일한 이름의 체크박스를 새로 추가했을 뿐 DB 변경은 없다.
- **`answer_visible_to_presenter`가 야구게임에 없는 것은 버그가 아니다.** 야구는 진행자가
  라운드 정답을 직접 타이핑(manual)하거나, 랜덤 모드여도 완전히 별도의 영구 격리 메커니즘을
  쓴다 — "새로고침 미리보기에서 숨길지" 토글이 적용될 지점 자체가 없다.
- **devils-plan만 "정답 후보 개수"가 토글과 무관하게 항상 노출된다.** 소거형 퍼즐이라 "몇 개
  남았는지"는 게임 진행에 필요한 정보로 간주된다 — 토글은 "어떤 조합인지"만 가린다.
- **cube/devils-plan의 라이브 인게임 대시보드는 이제 수식의탑처럼 "라운드 진행 중엔 항상
  숨김, 라운드가 끝나면(ROUND_FINISHED) 공개"로 동작한다 (의도적 설계 변경, 2026-12).**
  과거에는 `answer_visible_to_presenter`가 이 화면도 같이 제어해서 "진행자는 기본적으로 답을
  볼 수 있는 게 기본값"이었는데, 그 화면은 참가자 전원이 같이 보는 화면이기도 해서 사실상
  보안 구멍이었다 — 수식의탑을 만들 때 이미 한 번 발견하고 고쳤던 문제(바로 아래 항목)를
  cube/devils-plan에는 뒤늦게 반영한 것. devils-plan의 `status/route.ts`는 이제
  `unsolvedCombos`를 `ROUND_FINISHED`가 아니면 무조건 빈 배열로 응답한다(설정값과 무관,
  진행자에게도 예외 없음). **같은 패턴의 새 두뇌게임을 또 만든다면, 라이브 대시보드에
  "진행자에게 미리 보여주기" 토글을 두지 말고 처음부터 라운드 종료 전까지 무조건 숨길 것.**
- **수식의탑의 라이브 인게임 대시보드엔 애초에 이런 토글이 없었다 (의도적 설계).** 처음
  구현할 때 큐브/수식완성의 이 토글을 그대로 복붙했었는데, 이건 사실 보안 버그였다 —
  큐브/수식완성은 정답이 **소진**되는 구조라 "미리 보여줘도" 당시엔 안전하다고 여겨졌던
  반면, 수식의탑은 정답이 소진되지 않는 구조(0-2의 "참가자/팀별 독립형")라서, 라운드 중에
  누군가의 맞춘 수식이 진행자 화면(참가자 전원이 같이 보는 화면)이나 다른 참가자 화면에
  노출되면 누구나 그걸 그대로 베껴 제출해 공짜 점수를 받을 수 있었다. 그래서 수식의탑은 이
  설정값을 DB 컬럼(`answer_visible_to_presenter`)만 하위호환으로 남겨두고(기본값 true,
  실제로는 더 이상 쓰지 않음) UI/서버 로직에서 전부 제거했다 — 라운드 중엔 본인(팀전은
  본인 팀)이 맞춘 정답만 본인 화면에 보이고, `allCombos`/`attemptHistory`는 서버가
  `ROUND_FINISHED`가 되기 전까지 무조건 빈 배열로 응답한다(진행자에게도 예외 없음).
- **cube의 "문제 생성" 미리보기(`CubeProjectionPreview`, 버튼 텍스트는 2026-12에 "새로고침"
  에서 "문제 생성"으로 바꿔 전 게임에 통일)는 한때 `correctAnswer` 자체를 prop으로조차 받지
  않았다 (옛 R4: 정답 개수를 설정 단계 미리보기에서도 항상 숨김).** 2026-12에
  devils-plan/math-tower와 동일한 `showAnswers` 토글 패턴으로 바꾸면서 이 R4를 의도적으로
  뒤집었다 — `correctAnswer`를 prop으로 받아 `showAnswers`(기본 true)일 때만 렌더링한다.
  라이브 인게임 대시보드(`CubeProgressDashboard`)의 "라운드 끝나기 전엔 항상 숨김" 동작과는
  완전히 별개이고, 그쪽은 이 토글의 영향을 받지 않는다.
- **cube_size는 2026-12부터 방 전체 공통 설정이 아니라 라운드마다 고르는 값이다 (R: 매
  라운드 문제 만들 때마다 큐브 크기를 바꿀 수 있게, 기본값 3x3x3).** math-tower의
  layerCount와 동일한 패턴 — `cubeRoundDraftSchema`로 이동했고, `cube_settings`/
  `cube_settings_templates`의 `cube_size` 컬럼은 마이그레이션
  `00000000000019_cube_round_level_size.sql`로 완전히 삭제했다(남겨두고 안 쓰는 방식이
  아님 -- "방 전체 하나의 크기"라는 개념 자체가 없어졌으므로 대표값을 넣을 자리가 없었다).
  `cube_rounds.front_view` 등 jsonb 컬럼에는 원래부터 크기 제약이 없었고
  `ProjectionGrid`도 `grid.length`로 크기를 자체 계산하므로, 라운드별 크기 자체는 이
  변경 전부터 데이터 구조상 문제가 없었다 -- `cube_size`는 순전히 "설정 UI/검증용" 값이었다.
- **수식의탑의 `scoring.ts`는 다른 3종에 대응 파일이 없다.** 유일하게 "맞추는 속도에 따라
  가점이 선형으로 차등 지급"되는 게임이라(제한시간 시작 즉시 100%, 마감 직전 50%) 전용
  점수 공식이 필요했다 — `src/lib/scoring.ts`의 퀴즈모드용 `computeAwardedPoints`와 수식은
  동일하지만 퀴즈모드 스키마(`run_question_states`)에 결합돼 있어 직접 import할 수 없어
  별도 구현했다.
- **수식의탑 `generateRound.ts`의 순열 평가는 두 단계(count-only → collect-matches)로
  나뉘어 있다.** 목표층수(K)가 7이고 후보블록이 16개면 순열 노드 수가 5,700만개에
  달하는데, 노드마다 객체/문자열을 할당하면 메모리가 고갈된다(실제로 OOM이 재현됨) —
  1단계는 숫자 연산만으로 최빈값(target)을 찾고, target이 정해진 뒤 2단계에서만 실제로
  매칭되는 조합(보통 수백 개)에 한해 객체를 생성한다. 이 2단계 분리는 K가 커질수록
  필수이며, 새로 레이어 수가 가변인 게임을 또 만든다면 반드시 동일 패턴을 따를 것.
  (주의: `generateValidRound`/DB CHECK 제약 자체는 여전히 K=7까지 지원하지만, 앱
  레벨(`validation/mathTowerGame.ts`의 `mathTowerRoundDraftSchema`,
  `math-tower-actions.ts`의 클램프, 방 생성 폼 UI)은 신규 방 생성 시 K=5를 상한으로
  강제한다 — 사용자 확정: "최대층수는 5층까지면 충분". 기존에 6/7층으로 생성된 방은
  `blockSelectionSchema`가 여전히 7까지 허용하므로 계속 정상 동작한다.)
- **devils-plan/math-tower의 `canonicalSignature`는 곱/나눗셈의 교환법칙까지 인식해야
  한다 (2026-12 버그 수정).** 원래 버전은 "리딩 칸(연산자 숨김)이 바뀌는 경우"만 같은
  정답으로 병합했는데, "6×5-7"과 "5×6-7"처럼 **서로 다른 두 칸(블록)의 역할이 통째로
  뒤바뀐 경우**(곱하는 두 수의 자리가 바뀜)는 못 잡아서 별개 정답으로 중복 인정되는 버그가
  있었다(R: 6x5-7이랑 5x6-7이 개별정답으로 인정되는 버그). 수정: 수식을 +/- 로 나뉘는
  구간들로 쪼개고, 각 구간을 "분자(×로 곱해진 수들)"와 "분모(÷로 나눠진 수들)" 두 개의
  정렬된 다중집합으로 표현해서 서명을 만든다. **÷는 교환법칙이 성립하지 않으므로**(6÷3≠
  3÷6) 분자/분모를 절대 하나로 합치면 안 된다 — 이 두 다중집합을 분리해서 유지하는 것만으로
  "순수 ×÷ 체인은 (분자들의 곱)÷(분모들의 곱)과 같다"는 수학적 사실에 기반해 재배열
  (8×4÷2 = 8÷2×4)까지 자동으로 올바르게 병합되고, 덧셈/뺄셈(6+5=5+6)도 구간 자체가 통째로
  뒤바뀌는 경우이므로 구간 리스트를 정렬하는 것만으로 같이 해결된다. 5000회 랜덤 생성
  회귀 테스트로 "병합된 모든 cellIndexOptions/blockIndexOptions가 실제로 같은 값으로
  계산되는지"를 검증했다(0건 실패) — **이런 "같은 값인지 재검증" 회귀 테스트 없이 서명
  로직을 고치면 안 된다**, 잘못 합치면 정답이 과대 집계되어 역으로 참가자에게 유리한
  채점 버그가 된다.
- **math-tower 팀전의 "모든 조가 다 맞추면 라운드 자동종료"가, 멤버 없는 조가 하나라도
  있으면 영원히 발동하지 않는 버그가 있었다 (2026-12 수정, R: 조별전에 모든 조가 정답을
  모두 맞혔는데 라운드가 자동종료되지 않음).** `createConfirmedGroups`는 방 만들기 시점에
  `groupCount`개의 조를 전부 `CONFIRMED` 상태로 미리 만들어두는데(참가자는 그 이후 PIN으로
  들어가 조를 고름), `groupCount`로 설정한 조 수보다 실제로 들어온 참가자가 고른 조 수가
  적으면 "아무도 안 들어온 빈 조"가 남는다. `math-tower/submit/route.ts`의 종료 판정은
  원래 `groups` 테이블에서 이 방의 조를 전부 가져와 "모든 조가 totalAnswerCount를
  채웠는지"를 체크했는데, 빈 조는 진행 기록(`math_tower_answer_progress`)이 아예 없어서
  `0 >= totalAnswerCount`가 항상 거짓이 되어 `every()` 전체를 거짓으로 만들었다 — 즉 조
  하나라도 비어 있으면 나머지 조가 전부 다 맞혀도 라운드가 절대 안 끝났다. 수정:
  `groups` 테이블 대신 `participants.group_id`에서 실제로 누군가 들어간 조 id만 모아서
  (`distinct group_id where group_id is not null`) 종료 판정에 쓴다. **devils-plan은 이
  버그와 무관함을 확인했다** — devils-plan의 라운드 종료 조건은 참가자/조별 집계가 아니라
  전역 소진형(`devils_plan_round_answers`에서 `consumed_at is null`인 행이 0개가 되면
  종료)이라 조 구성과 전혀 무관하게 동작한다. **같은 패턴("모든 참가자/팀 목록을 가져와서
  전원 완료 여부 체크")을 새 두뇌게임에 또 만든다면, 그 목록이 "방 생성 시 미리 만든 목록"이
  아니라 "실제로 참여 중인" 대상만 걸러낸 것인지 반드시 확인할 것.**

## 8. "게임 설명" 오버레이 (진행자 대기화면, 2026-12 추가)

네 게임 모두 LOBBY 화면(개인전 참가자 그리드 + 팀전 `GroupModeLobbyDashboard`)에 "게임 설명"
토글 버튼이 있다. 구조:

- **공용 쉘**: `_components/GameHelpOverlay.tsx`의 `GameHelpOverlay`(오버레이 자체, 좌측에
  예시 콘텐츠·우측에 설명 텍스트인 2열 레이아웃)와 `GameHelpToggleButton`(버튼 하나로 열기/
  닫기 겸용). 각 게임은 이 쉘에 자기 예시 콘텐츠(`exampleNode`)와 설명 텍스트
  (`howToSolveText`)만 꽂아 넣는다 — 레이아웃/토글 로직을 중복 구현하지 않는다.
- **게임별 콘텐츠**: 각 게임 디렉토리의 `{Game}HelpContent.tsx`(`CubeHelpContent.tsx`/
  `DevilsPlanHelpContent.tsx`/`MathTowerHelpContent.tsx`/`BaseballHelpContent.tsx`)가
  정적 예시 데이터 + 설명 문구를 export한다. 큐브/수식완성/수식의탑은 방 만들기 마법사의
  기존 미리보기 컴포넌트(`CubeProjectionPreview`/`DevilsPlanGridPreview`/
  `MathTowerBlockPreview`)를 그대로 재사용한다 — 새로 그리지 않는다. 야구는 그런 미리보기
  컴포넌트가 원래 없는 게임(진행자가 직접 입력하거나 "랜덤"을 고르는 폼뿐)이라, 라이브
  대시보드가 이미 쓰는 `BaseballHistoryTable`을 대신 재사용한다.
- **순수 클라이언트 토글**: 각 `*LobbyClient.tsx`에 `showHelp`(useState) 하나만 추가 —
  서버/DB 전송 없음. 오버레이가 떠 있어도 참가자/그룹 폴링(`useEffect`)은 그대로 계속
  돌아가므로, 닫으면 항상 최신 상태가 보인다. 이 토글은 참가자 목록을 **완전히 가린다**
  (모달이 아니라 그 자리를 교체) — 사용자 확정: "문제 푸는법 설명이 더 중요하다, 대기자를
  가린다면 진행자가 설명화면을 다시 숨기면 되니까". 게임 진행 중(QUESTION_OPEN) 화면에는
  이 기능이 없다 — LOBBY 전용으로 범위를 한정했다.
- **예시 데이터는 반드시 실제 로직을 돌려서 검증한 값을 쓸 것.** 손으로 그린 예시는 실제로
  불가능한 조합(예: 어떤 큐브로도 나올 수 없는 그림자 셋)이나 틀린 서술("이 블록은 안 쓰인다"
  같은 거짓 주장)을 만들 수 있다 — 실제로 초안 단계에서 두 번 발생했다(큐브의 MAX/MIN 수치,
  수식의탑의 "장식용 블록" 서술). `generateRound.ts`들이 전부 `import "server-only"`라 직접
  호출할 수 없으므로, 로직을 임시 스크립트에 복사해 Node로 돌려서 값을 뽑고 그 결과를
  리터럴로 하드코딩한다. `GeneratedRound` 등 타입은 `import type`으로만 가져온다(런타임에
  `generateValidRound()`를 호출하지 않는다).

---

이 문서는 2026-12 기준 네 게임의 구조를 바탕으로 작성됐다. 신규 게임을 추가한 뒤에는 이
문서도 함께 갱신한다(새로 발견한 공용화 포인트나 실수 사례를 추가).
