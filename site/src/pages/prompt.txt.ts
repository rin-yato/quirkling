import type { APIRoute } from "astro"
import { prompt } from "../lib/prompt"

export const GET: APIRoute = ({ url }) =>
  new Response(prompt(url.origin), { headers: { "content-type": "text/plain; charset=utf-8" } })
