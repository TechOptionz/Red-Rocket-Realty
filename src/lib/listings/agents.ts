// Who a listing's contact people are. One definition, used by the property page (the agent card) and by the
// enquiry endpoint (who the enquiry email goes to), so the email always reaches the people shown on the page.
import { CONTACT, agentByName, isRental, telHref, type Listing } from "@/data/rr-data";

export type ListingAgent = { name: string; role: string; mobile: string; tel: string; email: string; first: string; photo: string };

/** Most agents shown, and emailed, for one listing. */
export const MAX_LISTING_AGENTS = 4;

export const formatPhone = (n?: string) => {
  const d = (n || "").replace(/\D/g, "");
  return d.length === 10 && d.startsWith("04") ? `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)} ${d.slice(6)}` : n || "";
};

const toAgent = (n: string, ph?: string, em?: string): ListingAgent => {
  const t = agentByName(n);
  const mobile = formatPhone(ph || t?.mobile);
  return { name: n, role: t?.role || "Sales", mobile, tel: telHref(mobile), email: em || t?.email || CONTACT.email, first: n.split(" ")[0], photo: t?.photo || "" };
};

const RENTALS: ListingAgent = { name: "Red Rocket Realty Rentals", role: "Rentals and inspections", mobile: CONTACT.phone, tel: CONTACT.phoneHref, email: CONTACT.inspections, first: "Our rentals team", photo: "" };

/**
 * Rentals go to the rentals team. Sale and sold listings use the feed's listing agents (matched to the team for headshot
 * and title), else the static agent field, else the principal.
 */
export function listingAgents(p: Listing): ListingAgent[] {
  if (isRental(p)) return [RENTALS];
  if (p.agents?.length) return p.agents.slice(0, MAX_LISTING_AGENTS).map((a) => toAgent(a.name, a.phone, a.email));
  if (p.agent) return [toAgent(p.agent)];
  return [toAgent("Parnam Singh Heir", "0434289285", "parnam@redrocketrealty.com.au")];
}
