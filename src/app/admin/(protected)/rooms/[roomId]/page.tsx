import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { getRoomForPresenter } from "./queries";
import { LobbyClient } from "./_components/LobbyClient";
import { BaseballLobbyClient } from "./_components/baseball/BaseballLobbyClient";
import { DevilsPlanLobbyClient } from "./_components/devilsPlan/DevilsPlanLobbyClient";
import { CubeLobbyClient } from "./_components/cube/CubeLobbyClient";
import { MathTowerLobbyClient } from "./_components/mathTower/MathTowerLobbyClient";

async function resolveOrigin() {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL;
  }
  const h = await headers();
  const host = h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  return `${proto}://${host}`;
}

export default async function RoomLobbyPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  const room = await getRoomForPresenter(roomId);
  if (!room) {
    redirect("/admin");
  }

  const origin = await resolveOrigin();
  const joinUrl = `${origin}/room/${room.publicJoinCode}`;

  if (room.mode === "MATH_GAME" && room.mathSubgame === "DEVILS_PLAN") {
    return (
      <DevilsPlanLobbyClient
        roomId={room.id}
        quizId={room.quizId}
        joinUrl={joinUrl}
        quizTitle={room.quizTitle}
      />
    );
  }
  if (room.mode === "MATH_GAME" && room.mathSubgame === "CUBE_SPATIAL") {
    return (
      <CubeLobbyClient
        roomId={room.id}
        quizId={room.quizId}
        joinUrl={joinUrl}
        quizTitle={room.quizTitle}
      />
    );
  }
  if (room.mode === "MATH_GAME" && room.mathSubgame === "MATH_TOWER") {
    return (
      <MathTowerLobbyClient
        roomId={room.id}
        quizId={room.quizId}
        joinUrl={joinUrl}
        quizTitle={room.quizTitle}
      />
    );
  }
  if (room.mode === "MATH_GAME") {
    return (
      <BaseballLobbyClient
        roomId={room.id}
        quizId={room.quizId}
        joinUrl={joinUrl}
        quizTitle={room.quizTitle}
      />
    );
  }

  return (
    <LobbyClient
      roomId={room.id}
      quizId={room.quizId}
      joinUrl={joinUrl}
      quizTitle={room.quizTitle}
    />
  );
}
