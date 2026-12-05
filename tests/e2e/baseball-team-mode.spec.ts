import { test, expect, type Page, type Browser } from "@playwright/test";

// Minimal smoke test for the new MATH_GAME team-mode feature (야구게임
// 팀전) -- deliberately NOT a full-game playthrough (no round-by-round
// guessing to a win): just enough to prove the new wiring works without
// breaking anything that already worked -- room creation with the team
// toggle, team+PIN join flow reused from GROUP/TEAM, and that the game
// actually starts with a first turn assigned. Cleans up its own quiz
// via the list's "선택 삭제" at the end so no test data is left behind.
const ASSERT_TIMEOUT = 15_000;

const EMAIL = process.env.E2E_PRESENTER_EMAIL ?? "kkamsi032@naver.com";
const PASSWORD = process.env.E2E_PRESENTER_PASSWORD ?? "2626221448ok?";

async function login(page: Page) {
  await page.goto("/admin/login");
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL("**/admin");
}

test.describe("baseball team mode (두뇌게임 팀전, smoke)", () => {
  test.setTimeout(90_000);

  test("create team room -> join via PIN -> start -> first turn assigned", async ({
    browser,
  }) => {
    const presenter: Page = await browser.newPage();
    await login(presenter);

    const title = `야구팀전-${Date.now()}`;
    await presenter.goto("/admin/rooms/new-baseball");
    await presenter.fill('input[placeholder="예: 숫자야구"]', title);
    await presenter.getByRole("button", { name: "팀전" }).click();
    await presenter.locator('input[type="number"]').first().fill("2");
    // Round 1 defaults to "manual" mode with an empty answer, which
    // fails baseballSetupSchema's validation -- switch to "랜덤" so the
    // server rolls an answer itself (content is irrelevant, this smoke
    // test never actually guesses).
    await presenter.getByRole("button", { name: "랜덤" }).click();
    await presenter.getByRole("button", { name: "방 생성" }).click();
    await presenter.waitForURL(/\/admin\/rooms\/[0-9a-f-]+$/, { timeout: ASSERT_TIMEOUT });
    const roomUrl = presenter.url();

    // Fetch the pre-confirmed teams via the same admin API TEAM mode
    // uses, confirming createConfirmedGroups worked for MATH_GAME too.
    const groupsData = await presenter.evaluate(async () => {
      const roomId = location.pathname.split("/").pop();
      const r = await fetch(`/api/admin/rooms/${roomId}/groups`);
      return r.json();
    });
    const groups: { id: string; name: string; pin: string }[] = groupsData.groups.map(
      (g: { id: string; name: string; pin: string }) => ({ id: g.id, name: g.name, pin: g.pin }),
    );
    expect(groups).toHaveLength(2);
    // allConfirmed itself requires populatedGroups.length > 0 (at least
    // one group with a member) -- always false immediately after room
    // creation, before anyone has joined, so check each group's own
    // status directly instead (same thing team-mode.spec.ts's identical
    // allConfirmed check gets wrong at this same point in its flow).
    for (const g of groupsData.groups) {
      expect(g.status).toBe("CONFIRMED");
    }

    const joinUrl = (
      await presenter.locator("code").filter({ hasText: /^http/ }).first().textContent()
    )!.trim();

    // Two participants, one per team -- proves the group+PIN join flow
    // (mathGameUsesGroupJoinFlow) actually routes a MATH_GAME team-mode
    // participant through GroupJoinFlow before reaching
    // BaseballParticipantClient.
    const members: Page[] = [];
    for (const [i, group] of groups.entries()) {
      const member = await (await browser.newContext()).newPage();
      await member.goto(joinUrl);
      await member.fill('input[placeholder="닉네임"]', `P${i + 1}`);
      await member.click('button:has-text("참여하기")');
      await expect(member.getByText("소속 조를 선택해주세요")).toBeVisible({
        timeout: ASSERT_TIMEOUT,
      });
      await member.getByRole("button", { name: new RegExp(group.name) }).click();
      await member.fill('input[inputmode="numeric"]', group.pin);
      await member.getByRole("button", { name: "입장하기" }).click();
      await expect(member.getByText("입장 완료")).toBeVisible({ timeout: ASSERT_TIMEOUT });
      members.push(member);
    }

    // Start the game -- exercises startBaseballRun's teamMode branch
    // (team-interleaved seat assignment) and start/route.ts's
    // snapshotGroupMembership call for MATH_GAME team mode.
    await presenter.goto(roomUrl);
    const startBtn = presenter.getByRole("button", { name: "게임 시작" });
    await expect(startBtn).toBeEnabled({ timeout: ASSERT_TIMEOUT });
    await startBtn.click();

    // A turn must be assigned to exactly one of the two participants --
    // proves seat_number assignment succeeded and didn't silently leave
    // every participant seatless.
    await expect(presenter.getByText(/라운드 1 \/ 1/)).toBeVisible({ timeout: ASSERT_TIMEOUT });
    const turnStatus = await presenter.evaluate(async () => {
      const roomId = location.pathname.split("/").pop();
      const r = await fetch(`/api/admin/rooms/${roomId}/baseball/status`);
      return r.json();
    });
    expect(turnStatus.roundStatus).toBe("TURN_ACTIVE");
    expect(turnStatus.currentTurnNickname).toMatch(/^P[12]$/);
    expect(turnStatus.participants.every((p: { seatNumber: number | null }) => p.seatNumber !== null)).toBe(
      true,
    );

    for (const member of members) await member.close();

    // --- Cleanup: delete the test quiz (cascade-deletes the room/run/
    // groups/participants) so nothing lingers in the database. ---
    await presenter.goto("/admin");
    const card = presenter
      .locator("div.flex.flex-col.gap-3.rounded-lg.border")
      .filter({ hasText: title });
    await expect(card).toBeVisible({ timeout: ASSERT_TIMEOUT });
    await card.locator('input[type="checkbox"]').first().check();
    presenter.once("dialog", (d) => d.accept());
    await presenter.getByRole("button", { name: /선택 삭제/ }).click();
    await expect(presenter.getByText(title)).not.toBeVisible({ timeout: ASSERT_TIMEOUT });

    await presenter.close();
  });
});
