# 두뇌게임(MATH_GAME) 신규 생성 규칙

이 문서는 야구게임(BASEBALL)/큐브 공간지각(CUBE_SPATIAL)/데블스플랜(DEVILS_PLAN) 3종을
만들면서 반복된 설계 패턴과 실수를 정리한 것이다. **새 두뇌게임을 추가할 때는 이 문서를
먼저 확인하고, 가능한 모든 지점에서 기존 모듈을 재사용한다.** "이런 두뇌게임 만들어줘"처럼
막연한 요청이 와도 이 체크리스트를 기준으로 설계·구현한다.

세 게임 모두 `quizzes.mode = 'MATH_GAME'`, `quizzes.math_subgame` 컬럼으로 서브게임을
구분한다. 신규 게임도 이 패턴을 따른다(새 `mode` 값을 만들지 않는다).

## 0. 가장 먼저 결정할 것: 턴 방식

새 두뇌게임의 턴 진행 방식이 아래 둘 중 어느 쪽인지 먼저 정한다 — 이 결정이 DB 스키마부터
UI까지 전부를 좌우한다.

| | **선착순 claim형** (큐브·데블스플랜) | **좌석 로테이션형** (야구) |
|---|---|---|
| 턴 시작 | 참가자가 "정답시도?" 버튼을 눌러야 시작 | 서버가 자동으로 다음 사람에게 배정 |
| 동시 경합 | 있음 (여러 명이 동시에 클릭 가능) | 없음 (seat_number로 이미 확정) |
| 필요한 락 테이블 | `{game}_attempt_locks` 필요 | 불필요 |
| `round_status` 값 | `OPEN / CLAIMED / ROUND_FINISHED / GAME_FINISHED` | `TURN_ACTIVE / ROUND_FINISHED / GAME_FINISHED` |
| `PARTICIPANT_LATENCY_MARGIN_SECONDS` 필요 여부 | 불필요 (본인 클릭으로 시작, 자기 폴링을 기다림) | 필요 (서버가 본인 모르게 턴을 넘김) |
| force-next-round 라우트 | 단일 라우트, 상태 보고 분기 | `force-finish-round`/`force-next-round` 2개로 분리 |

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
  `GroupCountField.tsx`** — 방 생성 폼의 개인전/팀전 토글 + 조개수 입력. 반드시 이 두
  컴포넌트를 재사용한다(절대 새로 복붙하지 않는다 — 과거 3번 복붙됐던 걸 통합한 결과물).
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

## 3. 서버 로직 체크리스트

8. `src/lib/{game}/scoreboard.ts` — `build{Game}Standings`: 참가자 전원(0점 포함) 매핑 →
   내림차순 정렬 → `assignRanks` 호출. 재구현하지 말 것.
9. `src/lib/{game}/teamScoreboard.ts`(팀전 지원 시) — `groups.member_snapshot` 순회 →
   멤버별 점수 합산 → `averageScore` → `GroupScoreRow[]`. 기존 3개 구현을 그대로 복제.
10. `src/lib/{game}/advanceRound.ts` — `finishRound`/`advanceRound` 2단계 함수. claim형은
    cube/devils-plan 버전(락 삭제 + CAS update)을 그대로 복제. 좌석형은 baseball의
    `casUpdateGameState`(CAS 실패 시 1회 재시도) 패턴을 쓸 것 — 동시 폴러 레이스를 막기 위함.
11. `src/app/api/admin/rooms/[roomId]/start/route.ts`에 새 분기 추가 — `math_subgame ===
    "NEW_GAME"` 체크 후 `startNewGameRun` 호출, 팀전이면 `snapshotGroupMembership` 호출.
    좌석형이면 `startNewGameRun`에 `teamMode` 인자를 전달해 좌석 인터리빙을 내부에서 처리
    (`buildTeamInterleavedOrder` 패턴, `src/lib/baseballGame/startRun.ts` 참고).
12. force-next-round 라우트 — claim형은 "상태 보고 finishRound/advanceRound 중 하나
    호출"하는 단일 라우트, 좌석형은 force-finish-round/force-next-round 2개로 분리.
13. **모든 game_state UPDATE는 `.eq("status_version", state.status_version)` CAS 패턴을
    반드시 적용한다** — 과거 타임아웃과 수동 제출이 동시에 들어와 중복 채점되는 버그
    (`7bcd271` 커밋)가 세 게임에 동시에 있었다.

## 4. 방 생성 폼 체크리스트

14. 라운드 콘텐츠가 서버 생성+미리보기 확인이 필요하면 `SETTINGS → ROUNDS → REVIEW` 3단계
    위저드(cube/devils-plan 패턴). 진행자가 직접 입력만 하면 되면 단일 페이지 폼(baseball
    패턴).
15. **개인전/팀전 토글과 조 개수 입력은 `TeamModeToggle`/`GroupCountField`를 그대로
    import해서 쓴다.** 조 개수 입력은 **항상 표시**하고 팀전이 아닐 때 비활성화 +
    안내문구("팀전에서만 입력이 필요합니다")로 처리한다 — 토글에 따라 입력 항목 자체가
    사라지게 만들지 말 것(R: 팀전 누를경우 개인전에서만 입력 가능한 항목은 비활성화시키고...
    안내해주면 되잖아). 이건 야구/큐브/데블스플랜 세 폼 모두와 참가자출제전(SOLO/GROUP)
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

- **`answer_visible_to_presenter`가 야구게임에 없는 것은 버그가 아니다.** 야구는 진행자가
  라운드 정답을 직접 타이핑(manual)하거나, 랜덤 모드여도 완전히 별도의 영구 격리 메커니즘을
  쓴다 — "진행 중 보여줄지 토글"이 적용될 지점 자체가 없다. 큐브/데블스플랜은 서버가 생성한
  정답을 진행자가 "지금 볼지"를 선택할 수 있어서 토글이 의미 있다.
- **devils-plan만 "정답 후보 개수"가 토글과 무관하게 항상 노출된다.** 소거형 퍼즐이라 "몇 개
  남았는지"는 게임 진행에 필요한 정보로 간주된다 — 토글은 "어떤 조합인지"만 가린다.

---

이 문서는 2026-12 기준 세 게임의 구조를 바탕으로 작성됐다. 신규 게임을 추가한 뒤에는 이
문서도 함께 갱신한다(새로 발견한 공용화 포인트나 실수 사례를 추가).
