<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## 두뇌게임(MATH_GAME) 신규 생성

새 두뇌게임(야구/큐브/데블스플랜과 같은 부류, `quizzes.mode = 'MATH_GAME'`)을 만들거나
"이런 두뇌게임 만들어줘" 같은 요청을 받으면, 먼저 `docs/brain-game-rules.md`를 읍고 그
체크리스트를 기준으로 설계·구현한다. 기존 세 게임이 공유하는 모듈은 재사용하고
(재구현하지 않는다), 과거에 반복된 실수(라운드 전환 시 state 미초기화, CAS 누락, 턴 전환
시 입력값 미삭제 등)를 다시 만들지 않는다.
