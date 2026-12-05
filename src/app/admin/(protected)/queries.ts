import { createClient } from "@/lib/supabase/server";
import type { MathSubgame, QuizMode, QuizRunStatus } from "@/types/database.types";

export type RoomSummary = {
  id: string;
  joinCode: string;
  createdAt: string;
  status: QuizRunStatus | null;
  participantCount: number;
  // A room is "reusable" (safe to delete without losing anything) only
  // while it's still LOBBY and nobody has joined yet. Anything past that
  // -- a question has been asked, or a participant is sitting in the
  // lobby -- counts as game history: deleting it is destructive.
  hasActivity: boolean;
  // Per-ROOM team-ness (quiz_runs.team_mode), not the quiz's own
  // historical mode/math_game_team_mode -- 개인전/팀전 is chosen fresh at
  // every "방 만들기" click now (R: 방을 만들 때마다 개인전/팀전을 다시
  // 선택할 수 있게), so each room of the same quiz can differ. This is
  // what the room-list marker (RoomListForQuiz) renders, replacing the
  // old per-quiz-card badge.
  teamMode: boolean;
};

export type QuizListItem = {
  id: string;
  title: string;
  mode: QuizMode;
  // Only set for MATH_GAME quizzes -- which brain-game sub-type this
  // quiz's content is (수식의탑 등), shown as an extra marker on each of
  // its rooms in RoomListForQuiz since "두뇌게임" alone no longer says
  // which game.
  mathSubgame: MathSubgame | null;
  questionCount: number;
  rooms: RoomSummary[];
};

// Every room a quiz has (there is no 1:1 constraint between quizzes and
// rooms -- every mode in scope here is now explicitly reusable across
// many rooms, see createPresenterRoomAction/create{Game}RoomAction/
// reuse{Game}RoomAction), each with enough status info for the list
// screen to tell "empty, reusable" rooms apart from rooms that already
// have game history.
export async function loadQuizListForOwner(): Promise<QuizListItem[]> {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return [];

  // rooms<->quiz_runs has two FKs (quiz_runs.room_id, and
  // rooms.active_run_id pointing back) -- PostgREST can't guess which
  // one to embed through, so the relationship to walk must be named
  // explicitly (quiz_runs_room_id_fkey, i.e. "quiz_runs belonging to
  // this room", not "the run this room currently has active").
  const { data: quizzes } = await supabase
    .from("quizzes")
    .select(
      `id, title, mode, math_subgame, questions(count),
       rooms(id, public_join_code, created_at,
         quiz_runs!quiz_runs_room_id_fkey(status, team_mode, participants(count)))`,
    )
    .eq("owner_id", user.id)
    .order("updated_at", { ascending: false });

  const items = (quizzes ?? []).map((quiz) => {
    const allRooms: RoomSummary[] = (quiz.rooms ?? []).map((room) => {
      // Exactly one quiz_run exists per room in this codebase (run_number
      // is always 1, nothing ever creates a second one for the same
      // room) -- so the embedded array is really just that single run.
      const run = Array.isArray(room.quiz_runs) ? room.quiz_runs[0] : room.quiz_runs;
      const status = run?.status ?? null;
      const participantCount = Array.isArray(run?.participants)
        ? run.participants[0]?.count ?? 0
        : 0;
      return {
        id: room.id,
        joinCode: room.public_join_code,
        createdAt: room.created_at,
        status,
        participantCount,
        hasActivity: status !== "LOBBY" || participantCount > 0,
        teamMode: run?.team_mode ?? false,
      };
    });
    // A room nobody has ever opened -- still LOBBY, zero participants --
    // is a throwaway: matching every live quiz tool's own convention,
    // only sessions someone actually joined (or that got played) are
    // worth keeping around. Rooms the presenter is actively sitting in
    // right now aren't lost by this filter since joining is what counts,
    // not reaching QUESTION_OPEN -- so a lobby with people in it stays.
    const rooms = allRooms.filter((r) => r.hasActivity);
    return {
      id: quiz.id,
      title: quiz.title,
      mode: quiz.mode,
      mathSubgame: quiz.math_subgame,
      questionCount: quiz.questions?.[0]?.count ?? 0,
      rooms,
    };
  });

  // NORMAL/TEAM/MATH_GAME are all reusable now (NORMAL/TEAM content via
  // QuizEditor, MATH_GAME content via its own *_round_templates) -- a
  // quiz with no active-history rooms left is still valid, reusable
  // content, not an empty shell, so it's no longer dropped here (R:
  // 두뇌게임도 방 만들기 버튼으로 재사용 가능해야 하므로 빈 상태로도 목록에
  // 남아있어야 한다). GROUP/SOLO are still genuinely one-shot -- their
  // content is authored by participants after joining, so there is no
  // "방 만들기" flow to return to and a room-less GROUP/SOLO quiz is just
  // an abandoned attempt, not reusable content -- those are still
  // dropped, same as before.
  return items.filter((item) => {
    if (item.mode === "GROUP" || item.mode === "SOLO") {
      return item.rooms.length > 0;
    }
    return true;
  });
}
