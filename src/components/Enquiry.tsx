"use client";
import { useState } from "react";
import { CONTACT } from "@/data/rr-data";
import type { FormKind } from "@/lib/mail/enquiry";

const FALLBACK = `We couldn't send your message just now. Please call us on ${CONTACT.phone}.`;

/**
 * Sends a website form to /api/enquiry, which emails it to the right people. `send` resolves true once the email has
 * been accepted; otherwise `error` holds a message for the visitor and the form stays as it was, so nothing is lost.
 */
export function useEnquiry(form: FormKind) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** `extra` adds values that are not inputs in the form. `prepare` may rework the data first (e.g. shrink photos). */
  const send = async (fd: FormData, extra: Record<string, string> = {}, prepare?: (fd: FormData) => Promise<void>): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setError("");
    try {
      fd.set("form", form);
      for (const [k, v] of Object.entries(extra)) fd.set(k, v);
      if (prepare) await prepare(fd);
      const res = await fetch("/api/enquiry", { method: "POST", body: fd });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (res.ok && data?.ok) return true;
      setError(data?.error || FALLBACK);
    } catch {
      setError(FALLBACK);
    } finally {
      setBusy(false);
    }
    return false;
  };
  return { busy, error, send };
}

/** A field people never see or fill in; automated form-fillers do, and the server quietly drops those submissions. */
export const Honeypot = () => (
  <input type="text" name="rr_hp" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hp" />
);

/** Why the form did not send. `light` is for dark cards. */
export const FormError = ({ error, light }: { error: string; light?: boolean }) =>
  error ? <p role="alert" className={"form-error" + (light ? " form-error--light" : "")}>{error}</p> : null;

/**
 * Phone photos are 3–8 MB each; a request may carry about 4 MB in total. Redraw each at up to `max` pixels on the long
 * side as a JPEG (typically 200–500 KB). Anything the browser cannot decode is sent as it is.
 */
export async function shrinkImage(file: File, max = 1600, quality = 0.8): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (k === 1 && file.size < 600_000) { bmp.close(); return file; }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * k);
    canvas.height = Math.round(bmp.height * k);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
    return blob ? new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}
