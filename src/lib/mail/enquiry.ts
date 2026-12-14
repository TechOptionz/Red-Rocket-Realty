// Website forms → email: which fields each form has, who receives it, and what the email says.
// Pure (no network, no database, no Next.js imports) so it can be checked from a script.
import { agentByName, type Listing } from "@/data/rr-data";
import { listingAgents } from "@/lib/listings/agents";
import { addressList, isEmail } from "./send";

export const FORM_KINDS = ["property", "offer", "appraisal", "contact", "maintenance", "management"] as const;
export type FormKind = (typeof FORM_KINDS)[number];
export const isFormKind = (s: string): s is FormKind => (FORM_KINDS as readonly string[]).includes(s);

type Field = { key: string; label: string; required?: boolean; kind?: "email" | "long" };
const SHORT_MAX = 200, LONG_MAX = 5000;

const FIELDS: Record<FormKind, Field[]> = {
  property: [
    { key: "name", label: "Name", required: true },
    { key: "email", label: "Email", required: true, kind: "email" },
    { key: "phone", label: "Phone" },
    { key: "comments", label: "Message", required: true, kind: "long" },
  ],
  // address, suburb and on_market are only filled in for a property that is not listed with us (listing=unlisted);
  // the API requires address and suburb in that case and drops all three for a listed property.
  offer: [
    { key: "address", label: "Property address" },
    { key: "suburb", label: "Suburb" },
    { key: "on_market", label: "Currently for sale" },
    { key: "price", label: "Offer price", required: true },
    { key: "deposit", label: "Deposit" },
    { key: "finance", label: "Finance" },
    { key: "settlement", label: "Settlement" },
    { key: "name", label: "Name", required: true },
    { key: "phone", label: "Phone", required: true },
    { key: "email", label: "Email", required: true, kind: "email" },
    { key: "notes", label: "Conditions and notes", kind: "long" },
  ],
  appraisal: [
    { key: "name", label: "Name", required: true },
    { key: "phone", label: "Phone", required: true },
    { key: "email", label: "Email", required: true, kind: "email" },
    { key: "address", label: "Property address", required: true },
    { key: "suburb", label: "Suburb", required: true },
    { key: "intent", label: "Situation" },
    { key: "type", label: "Property type" },
    { key: "beds", label: "Bedrooms" },
    { key: "baths", label: "Bathrooms" },
    { key: "cars", label: "Car spaces" },
    { key: "timing", label: "Timing" },
    { key: "notes", label: "Notes", kind: "long" },
  ],
  contact: [
    { key: "name", label: "Name", required: true },
    { key: "email", label: "Email", required: true, kind: "email" },
    { key: "phone", label: "Phone", required: true },
    { key: "topic", label: "Topic" },
    { key: "message", label: "Message", required: true, kind: "long" },
  ],
  maintenance: [
    { key: "name", label: "Name", required: true },
    { key: "phone", label: "Phone", required: true },
    { key: "address", label: "Rental address", required: true },
    { key: "type", label: "Issue type" },
    { key: "urgency", label: "Urgency" },
    { key: "desc", label: "Problem", required: true, kind: "long" },
    { key: "entry", label: "Entry with office key if not home" },
  ],
  management: [
    { key: "name", label: "Name", required: true },
    { key: "phone", label: "Phone", required: true },
    { key: "email", label: "Email", required: true, kind: "email" },
    { key: "address", label: "Property address", required: true },
    { key: "type", label: "Property type" },
    { key: "beds", label: "Bedrooms" },
    { key: "status", label: "Current status" },
  ],
};

export type Values = Record<string, string>;

/**
 * Read and check one form's fields. Short fields are flattened to a single line (nothing a visitor types can add a
 * line to an email header); long fields keep their line breaks. Returns a message for the visitor when something is missing.
 */
export function readFields(kind: FormKind, get: (key: string) => string | null | undefined): { values: Values; error?: string } {
  const values: Values = {};
  for (const f of FIELDS[kind]) {
    const raw = String(get(f.key) ?? "");
    const v = f.kind === "long" ? raw.replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, LONG_MAX) : raw.replace(/\s+/g, " ").trim().slice(0, SHORT_MAX);
    if (f.required && !v) return { values, error: `Please fill in: ${f.label.toLowerCase()}.` };
    if (f.kind === "email" && v && !isEmail(v)) return { values, error: "Please check the email address." };
    if (v) values[f.key] = v;
  }
  if (kind === "maintenance") values.entry = values.entry ? "Yes" : "No";
  return { values };
}

/** Every offer is also sent to the directors, whoever the listing agents are. */
export const OFFER_DIRECTORS = ["Parnam Singh Heir", "Johann Castro"];

/**
 * Who gets the email. A property enquiry goes to every contact person shown on that listing's page (one, two or more
 * listing agents; the rentals team for a rental). An offer goes to those same listing agents plus the directors; an offer
 * on a property not listed with us (no listing) goes to the directors and the office, who decide who approaches the owner.
 * Every other form goes to the address set in ENQUIRIES_EMAIL, which is also the fallback when a listing has no agent
 * with an email address, so an enquiry is never dropped.
 */
export function recipientsFor(kind: FormKind, listing?: Listing | null): string[] {
  const office = addressList(process.env.ENQUIRIES_EMAIL);
  const directors = OFFER_DIRECTORS.map((n) => agentByName(n)?.email);
  if (kind === "offer" && !listing) return addressList(...office, ...directors);
  if ((kind !== "property" && kind !== "offer") || !listing) return office;
  const agents = addressList(...listingAgents(listing).map((a) => a.email));
  if (kind === "offer") return addressList(...(agents.length ? agents : office), ...directors);
  return agents.length ? agents : office;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export type Composed = { subject: string; text: string; html: string; replyTo?: string };

/** The email for one submitted form. `siteUrl` (no trailing slash) is used for the link back to a listing. */
export function composeEmail(kind: FormKind, v: Values, opts: { listing?: Listing | null; siteUrl?: string; photos?: number } = {}): Composed {
  const { listing, siteUrl = "" } = opts;
  const where = listing ? [listing.address, listing.suburb].filter(Boolean).join(", ") : [v.address, v.suburb].filter(Boolean).join(", ");
  const head: Record<FormKind, [subject: string, title: string, intro: string]> = {
    property: [`Enquiry: ${where}`, "New property enquiry", `${v.name} sent an enquiry from the listing page for ${where}.`],
    offer: listing
      ? [`Offer: ${where} (${v.price})`, "New offer (expression of interest)", `${v.name} submitted a written offer of ${v.price} for ${where}. It is an expression of interest, not a binding contract.`]
      : [`Offer (unlisted): ${where} (${v.price})`, "New offer on a property not listed with us", `${v.name} would like to offer ${v.price} for ${where}, which is not one of our listings, and asked us to approach the owner. It is an expression of interest, not a binding contract.`],
    appraisal: [`Appraisal request: ${where}`, "New appraisal request", `${v.name} asked for a market appraisal of ${where}.`],
    contact: [`Website enquiry: ${v.topic || "General"} (${v.name})`, "New website enquiry", `${v.name} sent a message from the contact form.`],
    maintenance: [`Maintenance request: ${where}` + (/urgent/i.test(v.urgency || "") ? " (URGENT)" : ""), "New maintenance request", `${v.name} logged a maintenance request for ${where}.`],
    management: [`Rental appraisal request: ${where}`, "New rental appraisal request", `${v.name} asked what ${where} could rent for.`],
  };
  const [subject, title, intro] = head[kind];

  const rows: [string, string][] = [];
  if ((kind === "property" || kind === "offer") && listing) {
    rows.push(["Property", where]);
    if (siteUrl) rows.push(["Listing page", `${siteUrl}/property/${listing.id}`]);
    if (listing.listingId) rows.push(["Listing ID", listing.listingId]);
  }
  for (const f of FIELDS[kind]) if (v[f.key]) rows.push([f.label, v[f.key]]);
  if (opts.photos) rows.push(["Photos", `${opts.photos} attached`]);

  const reply = v.email && isEmail(v.email) ? v.email : undefined;
  const foot = reply ? `Reply to this email to answer ${v.name} directly.` : v.phone ? `No email address was given. Call ${v.name} on ${v.phone}.` : "";
  const text = [title, intro, "", ...rows.map(([k, val]) => (val.includes("\n") ? `${k}:\n${val}\n` : `${k}: ${val}`)), "", foot, "Sent from the Red Rocket Realty website."].join("\n");
  const cell = "padding:9px 0;border-top:1px solid #e6e8eb;vertical-align:top";
  const html =
    `<div style="font:15px/1.55 Arial,Helvetica,sans-serif;color:#111318;max-width:640px">` +
    `<h2 style="font-size:19px;margin:0 0 6px">${esc(title)}</h2>` +
    `<p style="margin:0 0 18px;color:#5b616b">${esc(intro)}</p>` +
    `<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%">` +
    rows.map(([k, val]) => `<tr><td style="${cell};padding-right:18px;color:#5b616b;white-space:nowrap;width:1%">${esc(k)}</td><td style="${cell}">${/^https?:\/\//.test(val) ? `<a href="${esc(val)}">${esc(val)}</a>` : esc(val).replace(/\n/g, "<br>")}</td></tr>`).join("") +
    `</table>` +
    `<p style="margin:18px 0 0;color:#5b616b;font-size:13px">${foot ? esc(foot) + "<br>" : ""}Sent from the Red Rocket Realty website.</p>` +
    `</div>`;
  return { subject: subject.replace(/\s+/g, " ").slice(0, 200), text, html, replyTo: reply };
}
