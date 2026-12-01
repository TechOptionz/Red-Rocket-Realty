// Outgoing email. One entry point (sendMail) over three interchangeable providers, chosen with env:
//   MAIL_PROVIDER=resend    + RESEND_API_KEY
//   MAIL_PROVIDER=sendgrid  + SENDGRID_API_KEY
//   MAIL_PROVIDER=smtp      + SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD   (an existing mailbox)
// MAIL_PROVIDER may be left out when only one provider has credentials. MAIL_FROM is always required.
// MAIL_TEST_INBOX redirects every email to one inbox and states who it would have gone to.
// Server only (reads secrets from the environment). No Next.js imports, so it can also be exercised from a script.
import nodemailer from "nodemailer";

export type Provider = "resend" | "sendgrid" | "smtp";
export type MailAttachment = { filename: string; contentType: string; content: Buffer };
export type Mail = { to: string[]; cc?: string[]; replyTo?: string; subject: string; text: string; html: string; attachments?: MailAttachment[] };
export type MailResult = {
  provider: Provider;
  /** Provider's message id, when it returns one. */
  id?: string;
  /** Who the email is for. */
  intended: string[];
  /** Where it was actually delivered: the same list, or the test inbox in test mode. */
  delivered: string[];
  test: boolean;
};

const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
export const isEmail = (s: string) => EMAIL.test(s.trim());
/** "a@x.com, b@y.com" → ["a@x.com", "b@y.com"]: trimmed, valid, de-duplicated case-insensitively, order kept. */
export function addressList(...values: (string | undefined | null)[]): string[] {
  const seen = new Set<string>(), out: string[] = [];
  for (const v of values) for (const part of (v || "").split(/[,;]/)) {
    const a = part.trim();
    if (!isEmail(a) || seen.has(a.toLowerCase())) continue;
    seen.add(a.toLowerCase());
    out.push(a);
  }
  return out;
}
/** `Red Rocket Realty <web@example.com>` → { name, email }. A bare address has no name. */
export function parseFrom(from: string): { email: string; name?: string } {
  const m = /^\s*"?([^"<]*?)"?\s*<([^<>]+)>\s*$/.exec(from);
  return m ? { email: m[2].trim(), ...(m[1].trim() ? { name: m[1].trim() } : {}) } : { email: from.trim() };
}

const has = (k: string) => Boolean(process.env[k]);
const CONFIGURED: Record<Provider, () => boolean> = {
  resend: () => has("RESEND_API_KEY"),
  sendgrid: () => has("SENDGRID_API_KEY"),
  smtp: () => has("SMTP_HOST"),
};
/** The provider to use, or null when none is set up. An explicit MAIL_PROVIDER wins; otherwise the first one with credentials. */
export function mailProvider(): Provider | null {
  const want = (process.env.MAIL_PROVIDER || "").trim().toLowerCase();
  if (want) {
    if (!(want in CONFIGURED)) throw new Error(`MAIL_PROVIDER must be resend, sendgrid or smtp (got "${want}")`);
    return CONFIGURED[want as Provider]() ? (want as Provider) : null;
  }
  return (Object.keys(CONFIGURED) as Provider[]).find((p) => CONFIGURED[p]()) ?? null;
}
/** Why email cannot be sent right now, or "" when it can. */
export function mailNotReady(): string {
  try {
    if (!mailProvider()) return "no email provider is configured";
  } catch (e) { return (e as Error).message; }
  const from = process.env.MAIL_FROM || "";
  if (!isEmail(parseFrom(from).email)) return "MAIL_FROM is missing or not an email address";
  return "";
}

const TIMEOUT = 20_000;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function viaResend(m: Mail, from: string): Promise<string | undefined> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from, to: m.to, subject: m.subject, html: m.html, text: m.text,
      ...(m.cc?.length ? { cc: m.cc } : {}),
      ...(m.replyTo ? { reply_to: m.replyTo } : {}),
      // The content type is derived from the file name on Resend's side.
      ...(m.attachments?.length ? { attachments: m.attachments.map((a) => ({ filename: a.filename, content: a.content.toString("base64") })) } : {}),
    }),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!res.ok) throw new Error(`resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return ((await res.json().catch(() => ({}))) as { id?: string }).id;
}

async function viaSendGrid(m: Mail, from: string): Promise<string | undefined> {
  const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.SENDGRID_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      personalizations: [{ to: m.to.map((email) => ({ email })), ...(m.cc?.length ? { cc: m.cc.map((email) => ({ email })) } : {}) }],
      from: parseFrom(from),
      ...(m.replyTo ? { reply_to: { email: m.replyTo } } : {}),
      subject: m.subject,
      // SendGrid wants text/plain before text/html.
      content: [{ type: "text/plain", value: m.text }, { type: "text/html", value: m.html }],
      ...(m.attachments?.length ? { attachments: m.attachments.map((a) => ({ content: a.content.toString("base64"), filename: a.filename, type: a.contentType, disposition: "attachment" })) } : {}),
    }),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  // Success is 202 with an empty body; the id comes back in a header.
  if (!res.ok) throw new Error(`sendgrid ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.headers.get("x-message-id") || undefined;
}

async function viaSmtp(m: Mail, from: string): Promise<string | undefined> {
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE ? /^(1|true|yes)$/i.test(process.env.SMTP_SECURE) : port === 465;
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port, secure,
    ...(process.env.SMTP_USER ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD || "" } } : {}),
    connectionTimeout: TIMEOUT, greetingTimeout: TIMEOUT, socketTimeout: TIMEOUT,
  });
  try {
    const info = await transport.sendMail({
      from, to: m.to, cc: m.cc?.length ? m.cc : undefined, replyTo: m.replyTo, subject: m.subject, text: m.text, html: m.html,
      attachments: m.attachments?.map((a) => ({ filename: a.filename, contentType: a.contentType, content: a.content })),
    });
    // A mailbox server can accept the message but refuse individual recipients; treat that as a failure rather than a silent drop.
    const rejected = (info.rejected || []).map(String);
    if (rejected.length) throw new Error(`smtp rejected recipient(s): ${rejected.join(", ")}`);
    return info.messageId;
  } finally { transport.close(); }
}

/**
 * Send one email to every address in `to` (and `cc`). Throws when no provider is ready, there is nobody to send to,
 * or the provider refuses the message, so the caller can tell the visitor it did not go through.
 */
export async function sendMail(mail: Mail): Promise<MailResult> {
  const notReady = mailNotReady();
  if (notReady) throw new Error(notReady);
  const provider = mailProvider()!;
  const from = process.env.MAIL_FROM!;

  const to = addressList(...mail.to);
  // An address may appear once only (SendGrid refuses duplicates across to and cc).
  const cc = addressList(...(mail.cc || [])).filter((c) => !to.some((t) => t.toLowerCase() === c.toLowerCase()));
  if (!to.length) throw new Error("no valid recipient address");
  const intended = [...to, ...cc];

  const testInbox = addressList(process.env.MAIL_TEST_INBOX);
  const test = testInbox.length > 0;
  let out: Mail = { ...mail, to, cc, replyTo: mail.replyTo && isEmail(mail.replyTo) ? mail.replyTo.trim() : undefined };
  if (test) {
    const who = `To: ${to.join(", ")}` + (cc.length ? ` · Cc: ${cc.join(", ")}` : "");
    out = {
      ...out, to: testInbox, cc: [],
      subject: "[TEST] " + mail.subject,
      text: `TEST MODE. This was redirected to the test inbox. It would have been sent to:\n${who}\n\n${mail.text}`,
      html: `<p style="margin:0 0 16px;padding:12px 14px;border:1px solid #d9a400;background:#fff8dc;font:14px/1.5 Arial,sans-serif;color:#111"><b>Test mode.</b> This was redirected to the test inbox. It would have been sent to:<br>${esc(who)}</p>${mail.html}`,
    };
  }

  const id = provider === "resend" ? await viaResend(out, from) : provider === "sendgrid" ? await viaSendGrid(out, from) : await viaSmtp(out, from);
  return { provider, id, intended, delivered: [...out.to, ...(out.cc || [])], test };
}
