import type { APIRoute } from "astro"
import { llms } from "../lib/llms"

export const GET: APIRoute = ({ url }) => new Response(llms(url.origin), { headers: { "content-type": "text/plain; charset=utf-8" } })
