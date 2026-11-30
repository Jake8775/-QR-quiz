import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { claimCubeAttempt } from "@/lib/cubeGame/attemptLock";

const PARTICIPANT_COOKIE = "qz_participant";

// "정답시도?" button -- first-come-first-served, same claim shape as
// devils-plan's claim route, just delegated to the shared
// claimCubeAttempt helper since there's nothing route-specific left
// over here.
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ joinCode: string }> },
) {
  const { joinCode } = await params;
  const cookieStore = await cookies();
  const sessionId = cookieStore.get(PARTICIPANT_COOKIE)?.value;
  if (!sessionId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();

  const { data: room } = await admin
    .from("rooms")
    .select("active_run_id")
    .eq("public_join_code", joinCode)
    .maybeSingle();
  if (!room || !room.active_run_id) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const runId = room.active_run_id;

  const { data: run } = await admin
    .from("quiz_runs")
    .select("id, status")
    .eq("id", runId)
    .maybeSingle();
  if (!run || run.status !== "QUESTION_OPEN") {
    return NextResponse.json(
      { error: "지금은 정답을 시도할 수 없습니다" },
      { status: 409 },
    );
  }

  const { data: participant } = await admin
    .from("participants")
    .select("id")
    .eq("participant_session_id", sessionId)
    .eq("run_id", runId)
    .maybeSingle();
  if (!participant) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const { data: settings } = await admin
    .from("cube_settings")
    .select("time_limit_seconds")
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const result = await claimCubeAttempt(admin, runId, participant.id, settings.time_limit_seconds);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({ ok: true, expiresAt: result.expiresAt });
}
