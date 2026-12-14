// GET /api/address: Australian address suggestions for the website forms, from the Google Places API (New).
//   ?q=<what was typed>&session=<token>  → { ok, suggestions: [{ id, main, secondary }] }
//   ?id=<place id>&session=<token>        → { ok, address, suburb, state, postcode }
// The key stays on the server (GOOGLE_MAPS_API_KEY). Without one, the route answers { ok: false, off: true } and the
// form's address box behaves as a plain text field. A session token ties the keystrokes and the final pick together,
// so Google bills one lookup per address chosen rather than one per keystroke.
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const API = "https://places.googleapis.com/v1";
/** Results lean towards the office in Springwood, while still allowing anywhere in Australia. */
const BIAS = { circle: { center: { latitude: -27.6116, longitude: 153.1293 }, radius: 50000 } };
const SESSION = /^[A-Za-z0-9_-]{8,64}$/;
const PLACE = /^[A-Za-z0-9_-]{10,300}$/;

const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

type Prediction = { placePrediction?: { placeId: string; text?: { text: string }; structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } } } };
type Component = { longText?: string; shortText?: string; types?: string[] };

export async function GET(req: Request) {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return json({ ok: false, off: true });

  // Only the site's own pages may use this (it spends the Google quota).
  const from = req.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return json({ ok: false, error: "forbidden" }, 403);

  const url = new URL(req.url);
  const session = url.searchParams.get("session") || "";
  if (!SESSION.test(session)) return json({ ok: false, error: "bad session" }, 400);
  const id = url.searchParams.get("id");
  const q = (url.searchParams.get("q") || "").trim().slice(0, 120);

  try {
    if (id) {
      if (!PLACE.test(id)) return json({ ok: false, error: "bad id" }, 400);
      const res = await fetch(`${API}/places/${encodeURIComponent(id)}?sessionToken=${session}&regionCode=au&languageCode=en-AU`, {
        headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": "addressComponents" },
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`details ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const parts: Component[] = (await res.json()).addressComponents ?? [];
      const get = (type: string, short = false) => { const c = parts.find((p) => p.types?.includes(type)); return (short ? c?.shortText : c?.longText) ?? ""; };
      const unit = get("subpremise"), number = get("street_number"), street = get("route");
      const address = [unit && number ? `${unit}/${number}` : number, street].filter(Boolean).join(" ");
      const suburb = get("locality") || get("sublocality") || get("postal_town");
      return json({ ok: true, address, suburb, state: get("administrative_area_level_1", true), postcode: get("postal_code") });
    }

    if (q.length < 3) return json({ ok: true, suggestions: [] });
    const res = await fetch(`${API}/places:autocomplete`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key },
      body: JSON.stringify({ input: q, sessionToken: session, includedRegionCodes: ["au"], languageCode: "en-AU", locationBias: BIAS }),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`autocomplete ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const found: Prediction[] = (await res.json()).suggestions ?? [];
    const suggestions = found.flatMap(({ placePrediction: p }) => p ? [{
      id: p.placeId,
      main: p.structuredFormat?.mainText?.text ?? p.text?.text ?? "",
      secondary: (p.structuredFormat?.secondaryText?.text ?? "").replace(/,?\s*Australia$/, ""),
    }] : []).slice(0, 6);
    return json({ ok: true, suggestions });
  } catch (e) {
    console.warn("address lookup:", (e as Error).message);
    return json({ ok: false, error: "lookup failed" }, 502);
  }
}
