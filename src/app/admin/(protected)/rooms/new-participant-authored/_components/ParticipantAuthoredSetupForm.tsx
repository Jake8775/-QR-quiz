"use client";

import { useState } from "react";
import {
  SoloRoomSetupForm,
  type SharedParticipantAuthoredFields,
} from "../../new-solo/_components/SoloRoomSetupForm";
import { GroupRoomSetupForm } from "../../new-group/_components/GroupRoomSetupForm";

type ToggleMode = "INDIVIDUAL" | "TEAM";

// SoloRoomSetupForm and GroupRoomSetupForm take no shared schema/action
// (unlike QuizEditor's single mode prop) -- confirmed via pre-check
// that GroupRoomSetupForm is not a superset of SoloRoomSetupForm wired
// through a prop, so the only safe way to add a 개인전/팀전 toggle here
// is to swap the whole component, not thread a mode prop through.
// Their server actions (createSoloModeRoomAction/createGroupModeRoomAction)
// stay completely untouched.
//
// Swapping components would normally unmount one and lose everything
// typed into it -- sharedFields is lifted up here and fed back into
// whichever form mounts next as its initial values, so toggling
// 개인전/팀전 mid-draft keeps every field both forms have in common
// (주제/문제수/제한시간/보기개수/최고점/최저점). groupCount has no SOLO
// equivalent, so it's the one field that's lost on a TEAM->개인전 switch
// -- that's expected, not a bug (R: 공유할수 있는 정보는... 보존되어야지).
export function ParticipantAuthoredSetupForm() {
  const [mode, setMode] = useState<ToggleMode>("INDIVIDUAL");
  const [sharedFields, setSharedFields] = useState<SharedParticipantAuthoredFields>({
    topic: "",
    questionCount: 3,
    timeLimitSeconds: 30,
    optionsCount: 4,
    maxPoints: 1000,
    minPoints: 300,
  });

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
      {mode === "INDIVIDUAL" ? (
        <SoloRoomSetupForm
          initialSharedFields={sharedFields}
          onSharedFieldsChange={setSharedFields}
        />
      ) : (
        <GroupRoomSetupForm
          initialSharedFields={sharedFields}
          onSharedFieldsChange={setSharedFields}
        />
      )}
    </div>
  );
}
