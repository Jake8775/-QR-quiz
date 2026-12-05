"use client";

import { useState } from "react";
import { SoloRoomSetupForm } from "../../new-solo/_components/SoloRoomSetupForm";
import { GroupRoomSetupForm } from "../../new-group/_components/GroupRoomSetupForm";

type ToggleMode = "INDIVIDUAL" | "TEAM";

// SoloRoomSetupForm and GroupRoomSetupForm take no props and each own
// their own state/zod schema/server action (unlike QuizEditor's single
// mode prop) -- confirmed via pre-check that GroupRoomSetupForm is not
// a superset of SoloRoomSetupForm wired through a prop, so the only
// safe way to add a 개인전/팀전 toggle here is to swap the whole
// component, not thread a prop through. Both underlying forms and
// their server actions (createSoloModeRoomAction/createGroupModeRoomAction)
// stay completely untouched.
export function ParticipantAuthoredSetupForm() {
  const [mode, setMode] = useState<ToggleMode>("INDIVIDUAL");

  return (
    <div className="mx-auto max-w-2xl px-4 pt-6">
      <div className="flex w-fit items-center gap-1 rounded-md border border-zinc-300 p-0.5 text-sm">
        <button
          type="button"
          onClick={() => setMode("INDIVIDUAL")}
          className={
            mode === "INDIVIDUAL"
              ? "rounded-sm bg-zinc-900 px-3 py-1.5 text-white"
              : "rounded-sm px-3 py-1.5 text-zinc-600 hover:bg-zinc-100"
          }
        >
          개인전
        </button>
        <button
          type="button"
          onClick={() => setMode("TEAM")}
          className={
            mode === "TEAM"
              ? "rounded-sm bg-zinc-900 px-3 py-1.5 text-white"
              : "rounded-sm px-3 py-1.5 text-zinc-600 hover:bg-zinc-100"
          }
        >
          팀전
        </button>
      </div>
      {mode === "INDIVIDUAL" ? <SoloRoomSetupForm /> : <GroupRoomSetupForm />}
    </div>
  );
}
