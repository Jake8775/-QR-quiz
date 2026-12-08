"use client";

import { useState } from "react";
import { REACTION_EMOJIS } from "@/lib/reactions";

// Cooldown applies across ALL emoji together (not per-emoji) -- matches
// the server's shared last_reaction_at check in react/route.ts, so
// tapping a different emoji during cooldown can't bypass it client-side
// either (R: 참가자가 이모티콘 한 번 보내면 일정 시간은 다른 이모티콘도
// 못 보내게).
const LOCAL_COOLDOWN_MS = 2_000;

export function ReactionBar({ joinCode }: { joinCode: string }) {
  const [cooling, setCooling] = useState(false);

  function send(emoji: string) {
    if (cooling) return;
    setCooling(true);
    setTimeout(() => setCooling(false), LOCAL_COOLDOWN_MS);

    fetch(`/room/${joinCode}/react`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emoji }),
    }).catch(() => {
      // Transient network error -- the tap is simply dropped, no retry UI.
    });
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 flex justify-center gap-2 bg-white/80 px-4 py-3 backdrop-blur-sm">
      {REACTION_EMOJIS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          onClick={() => send(emoji)}
          disabled={cooling}
          className="rounded-full border border-zinc-200 bg-white px-3 py-2 text-2xl shadow-sm transition active:scale-90 disabled:opacity-50"
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}
