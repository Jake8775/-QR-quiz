import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

// reason is optional (R: 강퇴 사유 입력은 필수 아님) -- an empty/missing
// reason is stored as null rather than "", so the kicked participant's
// own screen can cleanly distinguish "no reason given" from an empty
// string someone typed and erased.
const kickSchema = z.object({
  reason: z.string().trim().max(200).optional(),
  // Only meaningful when this participant is the SOLE member of their
  // group (SOLO's 1-person group, or a GROUP/MATH_GAME team down to its
  // last member) -- checked server-side below regardless of what the
  // client sends, so a stale/tampered true for a multi-member group is
  // silently ignored rather than trusted.
  deleteGroupContent: z.boolean().optional(),
});

// LOBBY-only (R: 강퇴는 대기방에서만) -- once QUESTION_OPEN/etc. starts,
// removing a participant would leave dangling turn-holder/claim-holder
// references across all 4 brain games plus NORMAL/GROUP answer flows,
// which this feature deliberately doesn't attempt to untangle.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ roomId: string; participantId: string }> },
) {
  const { roomId, participantId } = await params;
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const parsed = kickSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "잘못된 요청입니다" }, { status: 400 });
  }
  const reason = parsed.data.reason?.trim();
  const wantsGroupContentDeleted = parsed.data.deleteGroupContent === true;

  const { data: room } = await supabase
    .from("rooms")
    .select("id, active_run_id")
    .eq("id", roomId)
    .maybeSingle();
  if (!room || !room.active_run_id) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const { data: run } = await supabase
    .from("quiz_runs")
    .select("id, status")
    .eq("id", room.active_run_id)
    .maybeSingle();
  if (!run) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (run.status !== "LOBBY") {
    return NextResponse.json(
      { error: "대기 중일 때만 참가자를 강퇴할 수 있습니다" },
      { status: 409 },
    );
  }

  const admin = createAdminClient();
  const { data: participant } = await admin
    .from("participants")
    .select("id, group_id, removed_at")
    .eq("id", participantId)
    .eq("run_id", run.id)
    .maybeSingle();
  if (!participant) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (participant.removed_at) {
    return NextResponse.json({ error: "이미 강퇴된 참가자입니다" }, { status: 409 });
  }

  const { error: kickError } = await admin
    .from("participants")
    .update({ removed_at: new Date().toISOString(), removed_reason: reason || null })
    .eq("id", participantId);
  if (kickError) {
    return NextResponse.json({ error: "강퇴에 실패했습니다" }, { status: 500 });
  }

  // Any edit lock this participant held is now unreachable by anyone
  // (same cleanup move-member/route.ts already does when relocating a
  // member away from a group) -- best-effort, the lock's 45s TTL is the
  // real safety net either way.
  await admin.from("group_question_locks").delete().eq("holder_participant_id", participantId);

  // Group-content cleanup is opt-in and only proceeds if this really was
  // the group's last remaining (non-removed) member -- kicking the
  // participant above already succeeded regardless of what happens here,
  // so a skipped/failed cleanup never blocks the kick itself.
  if (wantsGroupContentDeleted && participant.group_id) {
    const { count: remainingMembers } = await admin
      .from("participants")
      .select("id", { count: "exact", head: true })
      .eq("group_id", participant.group_id)
      .is("removed_at", null);
    if ((remainingMembers ?? 0) === 0) {
      const { count: totalGroups } = await admin
        .from("groups")
        .select("id", { count: "exact", head: true })
        .eq("run_id", run.id);
      // Mirrors groups/[groupId]/route.ts's own "at least 1 group must
      // remain" floor -- if this is the last group left, skip deleting
      // it rather than violate that invariant; the kick itself still
      // succeeded above.
      if ((totalGroups ?? 0) > 1) {
        await admin.from("groups").delete().eq("id", participant.group_id);
      }
    }
  }

  return NextResponse.json({ ok: true });
}
