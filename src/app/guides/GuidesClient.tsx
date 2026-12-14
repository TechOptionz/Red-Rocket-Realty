"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BUYER_TIPS, PAGES, PHOTOS, SELLER_TIPS } from "@/data/rr-data";
import { useListings } from "@/components/ListingsProvider";
import Crumb from "@/components/Crumb";
import Lines from "@/components/Lines";
import Success from "@/components/Success";
import { FormError, Honeypot, useEnquiry } from "@/components/Enquiry";
import Photo from "@/components/Photo";

export default function GuidesClient() {
  const { SALE, LAND } = useListings();
  const sp = useSearchParams();
  const [guide, setGuide] = useState<"buyer" | "seller">(sp.get("guide") === "seller" ? "seller" : "buyer");
  const [active, setActive] = useState("");
  const [sent, setSent] = useState(false);
  const [name, setName] = useState("");
  /** The chosen listing id, "unlisted" for "A property not listed here", or "" for none yet. */
  const [pick, setPick] = useState("");
  const unlisted = pick === "unlisted";
  const enq = useEnquiry("offer");

  // Footer/menu links such as "Seller guide" or "Make an offer" (?guide=buyer#offer) only change the query string, which does not
  // remount this component: follow the URL, then scroll to the hash once the right guide's sections exist.
  useEffect(() => {
    const g = sp.get("guide") === "seller" ? "seller" : "buyer";
    setGuide(g);
    setActive("");
    const hash = window.location.hash.slice(1);
    if (!hash) return;
    const raf = requestAnimationFrame(() => document.getElementById(hash)?.scrollIntoView({ behavior: "smooth", block: "start" }));
    return () => cancelAnimationFrame(raf);
  }, [sp]);

  useEffect(() => {
    const onScroll = () => {
      const arts = Array.from(document.querySelectorAll<HTMLElement>("article.tip, article.offer"));
      let cur = "";
      arts.forEach((a) => { if (a.getBoundingClientRect().top < window.innerHeight * 0.45) cur = a.id; });
      if (!cur && arts[0]) cur = arts[0].id;
      setActive(cur);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [guide]);

  const b = guide === "buyer";
  const set = (g: "buyer" | "seller") => { setGuide(g); setActive(""); try { history.replaceState(null, "", "?guide=" + g); } catch {} window.scrollTo({ top: 0, behavior: "smooth" }); };
  const tips = (b ? BUYER_TIPS : SELLER_TIPS).map(([title, body], i) => ({ id: "tip-" + (i + 1), n: "0" + (i + 1), title, body }));
  const listings = [...SALE, ...LAND];

  // "Make an offer" on a listing page links here with ?listing=<id>: choose that listing for the visitor.
  const fromListing = sp.get("listing") || "";
  const known = !!fromListing && listings.some((l) => l.id === fromListing);
  useEffect(() => { if (known) setPick(fromListing); }, [fromListing, known]);

  return (
    <main>
      <section className="hero hero--page" style={{ minHeight: "80svh" }}>
        <div className="bsr__bg" aria-hidden="true"><Photo src={PHOTOS.hero.guides} sizes="100vw" priority quality={75} /></div>
        <div className="hero__shade" aria-hidden="true" />
        <div className="hero__body">
        <Crumb tone="light" items={[[b ? "Buyer guide" : "Seller guide"]]} />
        <div className="stack-m" style={{ flexWrap: "wrap", gap: 32, alignItems: "flex-end" }}>
          <div style={{ display: "grid", gap: 20, maxWidth: 900 }}>
            <div className="kicker kicker--photo">Guides</div>
            <Lines key={guide} as="h1" className="display-xl" style={{ fontSize: "clamp(2.6rem,1.4rem + 5vw,6.4rem)", letterSpacing: "-.035em", lineHeight: .96 }} lines={b ? ["Buying a home", <>in Logan, <span style={{ color: "var(--brand-red)" }}>step by step.</span></>] : ["Selling your home", <>for the <span style={{ color: "var(--brand-red)" }}>best price.</span></>]} />
            <p className="hero__sub">{b ? "Six things to settle before you make an offer, from the deposit to the inspection, written by the people who sell here every week." : "Five things that move the price, from research and repairs to presentation and promotion."}</p>
          </div>
          <div role="tablist" aria-label="Guide" className="seg">
            <button type="button" role="tab" className="seg__btn" style={{ padding: "0 20px" }} data-on={b ? "1" : "0"} onClick={() => set("buyer")}>For buyers</button>
            <button type="button" role="tab" className="seg__btn" style={{ padding: "0 20px" }} data-on={b ? "0" : "1"} onClick={() => set("seller")}>For sellers</button>
          </div>
        </div>
        </div>
      </section>

      <section className="section--white" style={{ padding: "clamp(56px,7vw,96px) var(--pad-x)", overflowX: "clip" }}>
        <div className="guide-cols">
          <nav className="toc" aria-label="On this page">
            <div className="kicker kicker--muted" style={{ letterSpacing: ".14em", padding: "0 0 12px" }}>On this page</div>
            {tips.map((t) => <a key={t.id} href={"#" + t.id} data-active={active === t.id ? "1" : "0"}>{t.n} &nbsp; {t.title}</a>)}
            <div className="rule" />
            {b && <a href="#offer" data-active={active === "offer" ? "1" : "0"} style={{ borderTop: 0 }}>07 &nbsp; Make an offer</a>}
          </nav>
          <div style={{ display: "grid", gap: "clamp(40px,5vw,64px)", minWidth: 0, maxWidth: "100%", gridTemplateColumns: "minmax(0,1fr)" }}>
            {tips.map((t, i) => (
              <article key={guide + t.id} data-reveal id={t.id} className="tip" data-active={active === t.id || (!active && i === 0) ? "1" : "0"}>
                <div className="tip__n">{t.n}</div>
                <div style={{ display: "grid", gap: 12 }}><div className="tip__rule" aria-hidden="true"><span /></div><h2>{t.title}</h2><p>{t.body}</p></div>
              </article>
            ))}
            {b ? (
              <article id="offer" className="offer">
                <div style={{ display: "grid", gap: 10 }}><div className="kicker">Expression of interest</div><h2 className="h3" style={{ fontSize: "clamp(1.6rem,1.1rem + 1.6vw,2.6rem)", letterSpacing: "-.025em", lineHeight: 1.08 }}>Ready to make an offer?</h2><p className="body" style={{ maxWidth: "60ch" }}>{unlisted ? "Found a home you love that isn't on the market with us? Tell us the address and your terms, and we'll approach the owner on your behalf." : "Submit a written offer online with your price, deposit, finance and settlement terms. The listing agent presents it to the seller and comes back to you."}</p></div>
                {!sent ? (
                  <form style={{ display: "grid", gap: 12 }} onSubmit={async (e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); if (await enq.send(fd)) { setName(String(fd.get("name") || "there").trim().split(" ")[0]); setSent(true); } }}>
                    <label className="field field--sm">Property<select name="listing" required value={pick} onChange={(e) => setPick(e.target.value)} className="input input--md"><option value="">Choose a current listing</option><optgroup label="Our listings">{listings.map((l) => <option key={l.id} value={l.id}>{l.address}, {l.suburb} · {l.price}</option>)}</optgroup><optgroup label="Not on this list"><option value="unlisted">A property not listed here</option></optgroup></select></label>
                    {unlisted && (
                      <div className="form-grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,200px),1fr))", alignItems: "end" }}>
                        <label className="field field--sm">Property address<input name="address" required autoComplete="off" placeholder="Street number and name" className="input input--md" /></label>
                        <label className="field field--sm">Suburb<input name="suburb" required autoComplete="off" className="input input--md" /></label>
                        <label className="field field--sm"><span>Is it currently for sale? <span className="opt">(optional)</span></span><select name="on_market" defaultValue="" className="input input--md"><option value="">Choose one</option><option>Not that I know of</option><option>Yes, with another agency</option><option>Not sure</option></select></label>
                      </div>
                    )}
                    <div className="form-grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,160px),1fr))" }}>
                      <label className="field field--sm">Offer price<input name="price" required inputMode="numeric" placeholder="$" className="input input--md" /></label>
                      <label className="field field--sm">Deposit<input name="deposit" inputMode="numeric" placeholder="$" className="input input--md" /></label>
                      <label className="field field--sm">Finance<select name="finance" className="input input--md"><option>Subject to finance · 14 days</option><option>Subject to finance · 21 days</option><option>Cash · unconditional</option></select></label>
                      <label className="field field--sm">Settlement<select name="settlement" className="input input--md"><option>30 days</option><option>45 days</option><option>60 days</option><option>Other · see notes</option></select></label>
                    </div>
                    <div className="form-grid">
                      <label className="field field--sm">Full name<input name="name" required autoComplete="name" className="input input--md" /></label>
                      <label className="field field--sm">Phone<input name="phone" type="tel" required autoComplete="tel" className="input input--md" /></label>
                      <label className="field field--sm">Email<input name="email" type="email" required autoComplete="email" className="input input--md" /></label>
                    </div>
                    <label className="field field--sm"><span>Conditions and notes <span className="opt">(optional)</span></span><textarea name="notes" rows={3} placeholder="Building and pest, inclusions, anything the seller should know." className="input input--md" /></label>
                    <label className="check"><input type="checkbox" required />I understand this is an expression of interest, not a binding contract, and the agent will contact me to formalise the offer.</label>
                    <Honeypot />
                    <FormError error={enq.error} />
                    <button type="submit" disabled={enq.busy} className="pill pill--red" style={{ justifySelf: "start", padding: "0 28px" }}>{enq.busy ? "Sending…" : "Submit expression of interest"}</button>
                  </form>
                ) : (
                  <Success title="Offer received." onReset={() => { setSent(false); setPick(""); }} resetLabel="Submit another">{unlisted ? <>Thanks, {name}. One of our directors will call you to talk through approaching the owner.</> : <>Thanks, {name}. The listing agent will call you to confirm the details before presenting it to the seller.</>}</Success>
                )}
              </article>
            ) : (
              <div className="eoi eoi--red" style={{ borderRadius: 24 }}>
                <div style={{ display: "grid", gap: 6 }}><div style={{ fontSize: 20, fontWeight: 800, letterSpacing: "-.01em" }}>Start with the price.</div><div style={{ fontSize: 14, color: "rgba(255,255,255,.88)" }}>A free appraisal gives you a realistic range from recent comparable sales.</div></div>
                <Link href={PAGES.appraisal} className="pill pill--white pill--arrow"><span>Request an appraisal</span><span className="pill__arrow" aria-hidden="true">→</span></Link>
              </div>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
