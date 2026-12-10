import type { Candidate, Label, Scores, Understanding } from "./types.js";

const STOP = new Set(["the", "and", "for", "with", "from", "india", "area", "near", "this", "that", "photo", "image", "stock"]);
const tokens = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((t) => t.length >= 3 && !STOP.has(t));

/** Cheap deterministic relevance before any vision call: how many query/place words the item's own text contains. */
export function textRelevance(c: Candidate, story: Understanding): number {
    const hayText = `${c.title} ${(c.description ?? "").replace(/^Tags:/, "")}`.toLowerCase();
  const q = [...new Set(tokens(c.found_via.query))];
  const qHit = q.length ? q.filter((t) => hayText.includes(t)).length / q.length : 0;
  const place = [...new Set(tokens(story.where ?? ""))];
  const pHit = place.length ? place.filter((t) => hayText.includes(t)).length / place.length : 0;
  return Math.min(1, 0.65 * qHit + 0.35 * pHit);
}

// Canonical city -> spellings. Used to prefer visuals from the story's own city (Bengaluru over Hyderabad).
const CITIES: Record<string, string[]> = {
  bengaluru: ["bengaluru", "bangalore", "bengalooru"], mumbai: ["mumbai", "bombay"], delhi: ["delhi", "new delhi"], kolkata: ["kolkata", "calcutta"],
  chennai: ["chennai", "madras"], hyderabad: ["hyderabad", "secunderabad"], pune: ["pune"], ahmedabad: ["ahmedabad"], jaipur: ["jaipur"], lucknow: ["lucknow"],
  kanpur: ["kanpur"], nagpur: ["nagpur"], patna: ["patna"], bhopal: ["bhopal"], indore: ["indore"], surat: ["surat"], vadodara: ["vadodara", "baroda"],
  visakhapatnam: ["visakhapatnam", "vizag"], kochi: ["kochi", "cochin"], thiruvananthapuram: ["thiruvananthapuram", "trivandrum"], coimbatore: ["coimbatore"],
  mysuru: ["mysuru", "mysore"], mangaluru: ["mangaluru", "mangalore"], hubballi: ["hubballi", "hubli"], belagavi: ["belagavi", "belgaum"], ranchi: ["ranchi"],
  raipur: ["raipur"], guwahati: ["guwahati"], chandigarh: ["chandigarh"], amritsar: ["amritsar"], ludhiana: ["ludhiana"], gurugram: ["gurugram", "gurgaon"],
  noida: ["noida"], ghaziabad: ["ghaziabad"], varanasi: ["varanasi", "benares"], prayagraj: ["prayagraj", "allahabad"], agra: ["agra"], meerut: ["meerut"],
  dehradun: ["dehradun"], srinagar: ["srinagar"], bhubaneswar: ["bhubaneswar"], vijayawada: ["vijayawada"], madurai: ["madurai"], nashik: ["nashik"],
  rajkot: ["rajkot"], jodhpur: ["jodhpur"], udaipur: ["udaipur"], gwalior: ["gwalior"], jabalpur: ["jabalpur"], thane: ["thane"], devanahalli: ["devanahalli"],
};
export function citiesIn(text: string): Set<string> {
  const l = ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  const out = new Set<string>();
  for (const [canon, names] of Object.entries(CITIES)) if (names.some((n) => l.includes(` ${n} `))) out.add(canon);
  return out;
}
/** Another named city in the item's own text while the story names a different one -> that city (else null). */
export function placeMismatch(c: Candidate, story: Understanding): string | null {
  const want = citiesIn(`${story.where ?? ""}`);
  if (!want.size) return null;
  const got = citiesIn(`${c.title} ${c.description ?? ""}`);
  if (!got.size || [...got].some((g) => want.has(g))) return null;
  return [...got][0]!;
}
export const placeMatch = (c: Candidate, story: Understanding): boolean => {
  const want = citiesIn(`${story.where ?? ""}`);
  if (!want.size) return false;
  return [...citiesIn(`${c.title} ${c.description ?? ""}`)].some((g) => want.has(g));
};

const RIGHTS: Record<Label, number> = { green: 1, blue: 0.85, yellow: 0.4 };

/** rank = relevance 50% + rights safety 30% + recency 10% + clarity 10% */
export function score(c: Candidate, story: Understanding, now = Date.now()): Scores {
  let relevance = c.vision ? Math.min(1, 0.4 * textRelevance(c, story) + 0.6 * c.vision.relevance) : textRelevance(c, story);
  if (placeMismatch(c, story)) relevance *= 0.6; // wrong city (e.g. Hyderabad for a Bengaluru story)
  else if (placeMatch(c, story)) relevance = Math.min(1, relevance + 0.08);
  const rights = c.decision?.label ? RIGHTS[c.decision.label] : 0;
  let recency = 0.5; // context visuals are not time-sensitive
  if (c.track === "incident") {
    const ageH = c.posted_at ? Math.max(0, (now - new Date(c.posted_at).getTime()) / 3.6e6) : 24;
    recency = Math.max(0, 1 - ageH / 24);
  }
  const clarity = c.vision ? (c.vision.clarity - 1) / 4 : c.width && c.height ? Math.min(1, Math.min(c.width, c.height) / 720) : 0.5;
  const rank = 0.5 * relevance + 0.3 * rights + 0.1 * recency + 0.1 * clarity;
  const r = (x: number) => Math.round(x * 1000) / 1000;
  return { relevance: r(relevance), rights: r(rights), recency: r(recency), clarity: r(clarity), rank: r(rank) };
}
