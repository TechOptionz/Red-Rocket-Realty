"use client";
import { CONTACT } from "@/data/rr-data";
import RmaWidget, { rmaCode } from "@/components/RmaWidget";

export default function Reviews() {
  return (
    <section id="reviews" className="section section--white">
      <div className="cols2" style={{ gridTemplateColumns: "1fr 1.6fr" }}>
        <div className="sticky" style={{ display: "grid", gap: 24 }}>
          <div className="kicker">Verified reviews</div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 14 }}>
            <span style={{ fontSize: "clamp(3rem,5vw,4.5rem)", fontWeight: 800, letterSpacing: "-.04em", lineHeight: 1 }}>{CONTACT.rating}</span>
            <span className="stars" aria-hidden="true" style={{ fontSize: 18 }}>★★★★★</span>
          </div>
          <p className="body" style={{ lineHeight: 1.55, maxWidth: "36ch" }}>Based on {CONTACT.reviews} reviews from buyers, sellers and landlords on RateMyAgent.</p>
          <a href={CONTACT.rma} target="_blank" rel="noopener" className="text-link">Read all reviews <span className="text-link__ring" aria-hidden="true">↗</span></a>
        </div>
        <div style={{ minWidth: 0 }}>
          <RmaWidget agency={rmaCode(CONTACT.rma)!} href={CONTACT.rma} take={6} />
        </div>
      </div>
    </section>
  );
}
