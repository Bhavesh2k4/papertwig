import { RoadmapColumns } from "../../roadmap/roadmap-columns";
import { BoardEmbed, embedMetadata, openBoard } from "../board-embed";

export const dynamic = "force-dynamic";
export const generateMetadata = () => embedMetadata("Roadmap");

// GET /embed/roadmap: the roadmap in a customer's page (board-embed.tsx).
export default async function RoadmapEmbed() {
  const board = await openBoard();
  return (
    <BoardEmbed tab="Roadmap" snapshot={board?.snapshot ?? null}>
      {board ? <RoadmapColumns snapshot={board.snapshot} /> : null}
    </BoardEmbed>
  );
}
