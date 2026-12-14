// POST /api/enquiry: every website form posts here and is turned into an email.
// Recipients are worked out on the server from the form type (and, for a property enquiry or an offer, from that listing's agents);
// the browser never supplies an address to send to.
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { CONTACT, type Listing } from "@/data/rr-data";
import { getListing, supabaseConfigured } from "@/lib/listings/server";
import { composeEmail, isFormKind, readFields, recipientsFor, type FormKind, type Values } from "@/lib/mail/enquiry";
import { mailNotReady, sendMail, type MailAttachment, type MailResult } from "@/lib/mail/send";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MAX_PHOTOS = 5;
/** Vercel caps a request body at 4.5 MB; the form shrinks photos in the browser to stay well under this. */
const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
/** Submissions allowed from one connection in the window below. */
const RATE_LIMIT = 8, RATE_WINDOW_MIN = 10;

const CALL = `Please call us on ${CONTACT.phone}.`;
const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status });

const db = () => (supabaseConfigured() ? createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } }) : null);

type LogRow = { form: FormKind; listing: string | null; status: "sent" | "failed"; error?: string; result?: MailResult; recipients: string[]; values: Values; ipHash: string };
/**
 * Keep a record of each enquiry and who it went to (public.enquiries). Best effort: a missing table or a database
 * hiccup must never stop the email or the visitor's confirmation.
 */
async function log(row: LogRow) {
  try {
    const { error } = (await db()?.from("enquiries").insert({
      form: row.form, listing: row.listing, status: row.status, error: row.error?.slice(0, 1000) ?? null,
      recipients: row.result?.intended ?? row.recipients, delivered_to: row.result?.delivered ?? [], test: row.result?.test ?? false,
      provider: row.result?.provider ?? null, provider_id: row.result?.id ?? null,
      reply_to: row.values.email ?? null, fields: row.values, ip_hash: row.ipHash,
    })) ?? { error: null };
    if (error) console.warn("enquiry log:", error.message);
  } catch (e) { console.warn("enquiry log:", (e as Error).message); }
}
/** How many enquiries this connection has sent recently, or 0 when the log is unavailable. */
async function recent(ipHash: string): Promise<number> {
  try {
    const since = new Date(Date.now() - RATE_WINDOW_MIN * 60_000).toISOString();
    const { count } = (await db()?.from("enquiries").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", since)) ?? { count: 0 };
    return count ?? 0;
  } catch { return 0; }
}

export async function POST(req: Request) {
  // Only the site's own pages may post here.
  const origin = req.headers.get("origin");
  if (origin) {
    let host = "";
    try { host = new URL(origin).host; } catch {}
    if (host !== req.headers.get("host")) return fail(403, "This form can only be sent from the website.");
  }

  let fd: FormData;
  try { fd = await req.formData(); } catch { return fail(400, "The form could not be read. Please try again."); }
  const str = (k: string) => { const v = fd.get(k); return typeof v === "string" ? v : null; };

  const kind = str("form") || "";
  if (!isFormKind(kind)) return fail(400, "Unknown form.");
  // Hidden field no person fills in. Pretend it worked so a bot learns nothing.
  if (str("rr_hp")) return NextResponse.json({ ok: true });

  const { values, error } = readFields(kind, str);
  if (error) return fail(400, error);

  let listing: Listing | null = null;
  if (kind === "offer" && str("listing") === "unlisted") {
    // An offer on a property that is not listed with us: the visitor gives the address instead of choosing a listing.
    if (!values.address) return fail(400, "Please fill in: property address.");
    if (!values.suburb) return fail(400, "Please fill in: suburb.");
  } else if (kind === "property" || kind === "offer") {
    listing = (await getListing(str("listing") || ""))?.listing ?? null;
    if (!listing) return fail(404, "This listing is no longer available. " + CALL);
    if (kind === "offer") { delete values.address; delete values.suburb; delete values.on_market; }
  }

  const attachments: MailAttachment[] = [];
  if (kind === "maintenance") {
    const files = fd.getAll("photos").filter((f): f is File => typeof f !== "string" && f.size > 0);
    if (files.length > MAX_PHOTOS) return fail(400, `Please attach up to ${MAX_PHOTOS} photos.`);
    if (files.some((f) => !/^image\/(jpeg|png|webp|heic|heif|gif)$/i.test(f.type))) return fail(400, "Photos must be image files.");
    if (files.reduce((n, f) => n + f.size, 0) > MAX_PHOTO_BYTES) return fail(400, "Those photos are too large to send. Please attach fewer or smaller photos.");
    for (const [i, f] of files.entries()) {
      const ext = (/\.([a-z0-9]{2,5})$/i.exec(f.name)?.[1] || f.type.split("/")[1] || "jpg").toLowerCase();
      attachments.push({ filename: `photo-${i + 1}.${ext}`, contentType: f.type, content: Buffer.from(await f.arrayBuffer()) });
    }
  }

  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  const ipHash = createHash("sha256").update(ip + "|" + (process.env.CRON_SECRET || "")).digest("hex").slice(0, 32);
  if ((await recent(ipHash)) >= RATE_LIMIT) return fail(429, "Too many messages from this connection. Please try again in a few minutes. " + CALL);

  const recipients = recipientsFor(kind, listing);
  const base = { form: kind, listing: listing?.id ?? (kind === "offer" ? "unlisted" : null), recipients, values, ipHash };
  const notReady = mailNotReady() || (recipients.length ? "" : "no recipient address is configured (ENQUIRIES_EMAIL)");
  if (notReady) {
    console.error("enquiry not sent:", notReady);
    await log({ ...base, status: "failed", error: notReady });
    return fail(503, "We couldn't send your message just now. " + CALL);
  }

  const mail = composeEmail(kind, values, { listing, siteUrl: (process.env.SITE_URL || new URL(req.url).origin).replace(/\/$/, ""), photos: attachments.length });
  try {
    const result = await sendMail({ to: recipients, ...mail, attachments });
    await log({ ...base, status: "sent", result });
    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = (e as Error).message;
    console.error("enquiry send failed:", msg);
    await log({ ...base, status: "failed", error: msg });
    return fail(502, "We couldn't send your message just now. " + CALL);
  }
}
