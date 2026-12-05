import type { APIRoute } from "astro"
import { faviconSVG, resolve } from "../../../core/src"

export const GET: APIRoute = () =>
  new Response(faviconSVG(resolve().resolved), { headers: { "content-type": "image/svg+xml" } })
