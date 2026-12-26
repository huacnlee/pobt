// The game's build planner files of the Path of Exile 2 guides (lib/planner.ts).
import type { APIRoute } from "astro";
import { Guide, guides } from "../../../lib/guides";
import { plannerRoutes } from "../../../lib/planner";

export const getStaticPaths = () => plannerRoutes((id, language) => new Guide(guides.find((b) => b.id === id)!, language));

export const GET: APIRoute = ({ props }) => new Response(props.text as string, { headers: { "content-type": "application/octet-stream" } });
