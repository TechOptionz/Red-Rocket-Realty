"use client";
import { useEffect, useRef } from "react";

const SCRIPT_SRC = "https://www.ratemyagent.com.au/assets/widgets/js/widget.js";
const LOGO = "https://static.ratemyagent.com.au/assets/images/widgets/rma-duo-logo.png";

type RmaGlobal = { RateMyAgent?: { ReviewWidget?: { initialiseWidget: (el: Element) => void } } };

/** RateMyAgent's slug from a profile URL, e.g. ".../real-estate-agent/dhaval-nainani-ji381/sales/reviews" → "dhaval-nainani-ji381". */
export const rmaCode = (url: string) => /ratemyagent\.com\.au\/real-estate-(?:agent|agency)\/([^/?#]+)/.exec(url)?.[1] ?? null;

type Props = { href: string; take?: number } & ({ agency: string; agent?: never } | { agent: string; agency?: never });

/**
 * RateMyAgent's own review widget, embedded as they supply it: their script swaps the link for an iframe of live reviews.
 * The script only scans the page when it first loads, so widgets that mount later (client-side navigation, the team
 * profile sheet) are initialised individually. The markup is written into an empty container from the effect, so
 * React never re-renders over the nodes RateMyAgent rewrites, and the script is added once per page load.
 */
export default function RmaWidget({ agency, agent, href, take }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const attrs = (agent ? `data-agent="${agent}"` : `data-agency="${agency}"`) + (take ? ` data-take="${take}"` : "");
  const html = `<div class="RMA-widget" style="height:0;overflow:hidden" ${attrs}><a href="${href}" target="_blank" rel="noopener"><img src="${LOGO}" width="164" height="40" alt="RateMyAgent" /><span>Verified Reviews</span></a></div>`;

  useEffect(() => {
    const host = box.current;
    if (!host) return;
    host.innerHTML = html;
    const el = host.firstElementChild!;
    const rw = (document as unknown as RmaGlobal).RateMyAgent?.ReviewWidget;
    if (rw) rw.initialiseWidget(el);
    // First widget on this page load: the script initialises every widget present when it runs.
    else if (!document.querySelector(`script[src="${SCRIPT_SRC}"]`)) {
      const s = document.createElement("script");
      s.src = SCRIPT_SRC;
      s.async = true;
      document.body.appendChild(s);
    }
    return () => { host.innerHTML = ""; };
  }, [html]);

  return <div ref={box} className="rma" />;
}
