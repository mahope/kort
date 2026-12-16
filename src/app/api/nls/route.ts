// Expose only availability. The key is supplied at runtime in Docker.
export function GET() {
  return Response.json({ enabled: Boolean(process.env.NLS_API_KEY?.trim()) }, {
    headers: { "Cache-Control": "no-store" },
  });
}
