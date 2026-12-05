import type { APIRoute } from "astro"
import { llms, specText } from "../lib/llms"

export const GET: APIRoute = ({ url }) =>
  new Response(llms(url.origin) + "\n---\n\n" + specText(), { headers: { "content-type": "text/plain; charset=utf-8" } })
