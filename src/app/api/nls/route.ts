import { swedishAuthorization } from "@/lib/tiles/nordic";

// Expose only availability. The key is supplied at runtime in Docker.
export function GET() {
  return Response.json({
    enabled: Boolean(process.env.NLS_API_KEY?.trim()),
    lantmaterietEnabled: Boolean(swedishAuthorization()),
  }, {
    headers: { "Cache-Control": "no-store" },
  });
}
