import type { Candidate, Decision, Label, ReasonCode, Vision } from "./types.js";

/**
 * DETERMINISTIC RIGHTS ENGINE. This file alone assigns labels.
 * The LLM (vision) may only downgrade or reject through `applyVision`, never upgrade.
 */

export const LABEL_NAME: Record<Label, string> = { green: "Free to use", blue: "Free with credit", yellow: "Needs review" };
export const LABEL_EMOJI: Record<Label, string> = { green: "🟢", blue: "🔵", yellow: "🟡" };
const SEVERITY: Record<Label, number> = { green: 0, blue: 1, yellow: 2 };
export const CONTEXT_MIN_RELEVANCE = 0.6;
export const INCIDENT_MIN_RELEVANCE = 0.3;

// Case-insensitive names/phrases.
const AGENCY_PHRASES = [
  "asian news international", "press trust of india", "indo-asian news service", "reuters", "associated press", "ap photo",
  "agence france", "getty images", "gettyimages", "shutterstock", "alamy", "istock", "adobe stock", "depositphotos", "dreamstime",
];
const AGENCY_HOSTS = ["gettyimages.", "shutterstock.com", "alamy.com", "istockphoto.com", "reuters.com", "apnews.com", "aninews.in", "ptinews.com", "ians.in", "afp.com"];
// Short acronyms are matched case-sensitively as whole words so "Ani" the name or "ap" the word never trips them.
const AGENCY_ACRONYMS = /\b(ANI|PTI|IANS|AFP|UNI)\b/;
const CHANNEL_PHRASES = [
  "ndtv", "aaj tak", "aajtak", "india today", "indiatoday", "tv9", "republic tv", "republic world", "republic bharat", "zee news", "zeenews", "zee 24",
  "abp news", "abp ", "news18", "times now", "timesnow", "news nation", "india tv", "indiatv", "times of india", "hindustan times", "the hindu",
  "public tv", "suvarna", "asianet", "tv5 ", "news first", "ibn7", "cnn", "bbc", "dainik", "amar ujala", "navbharat", "deccan herald", "indian express",
];
const CHANNEL_HOSTS = ["ndtv.com", "aajtak.in", "indiatoday.in", "tv9", "republicworld.com", "zeenews.india.com", "abplive.com", "news18.com", "timesnownews.com", "indiatvnews.com", "timesofindia", "hindustantimes.com", "thehindu.com", "deccanherald.com", "indianexpress.com"];
const BRAND_SUFFIX = /\b(pvt\.?|private|ltd\.?|limited|inc\.?|llc|corp(oration)?|gmbh|plc)\b/i;
// Company-style names with no "Pvt/Ltd" suffix, e.g. the channel handle "firetrixengineering". Matched on the
// lower-cased name with spaces/punctuation removed, so run-together handles are caught too.
const BRAND_WORDS = /(engineering|engineers|industries|industrial|infra|infratech|infrastructure|technolog|enterprise|manufactur|fabricat|equipment|exports|traders|solutions|motors|automobile|constructions|builders|developers)/;
// Promotional / commercial content (factory tours, product videos). Matched on title + description.
const PROMO = /(\bfactory\b|manufactur|showroom|production line|\bhow (it|they|a|an|the)\b[^.]{0,40}\b(made|built|manufactured)\b|\bdealers?\b|for sale|quotation|brochure|\bpromo\b|advertisement|our products)/i;
const squash = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
const GOV_OWNER = /(government|ministry|\bgovt\b|police|fire (and|&) emergency|fire services|municipal|\bbbmp\b|press information bureau|\bpib\b|\bnic\b|district administration|commissioner)/i;
const NO_OWNER = /^(unknown|anonymous|n\/a|none|not stated|unknown author|unidentified)$/i;

export const hostOf = (u: string): string => {
  try {
    return new URL(u).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
};
export const isGovHost = (h: string) => /(^|\.)(gov\.in|nic\.in)$/.test(h);

export type LicenceClass = "pd" | "by" | "nc_nd" | "arr" | "unknown";

/** Map a raw licence string to a class. NC/ND are checked before BY so "BY-NC-SA" is never read as plain BY. */
export function classifyLicence(raw: string | null): { cls: LicenceClass; why: string } {
  if (!raw || !raw.trim()) return { cls: "unknown", why: "no licence stated" };
  const t = raw.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ");
  const has = (x: string) => t.includes(x);
  if (has("cc0") || has("pdm") || (has("public") && has("domain")) || has("pd")) return { cls: "pd", why: "public domain / CC0" };
  if (raw.toLowerCase().includes("all rights reserved") || t.join(" ").startsWith("copyright")) return { cls: "arr", why: "all rights reserved" };
  if (has("nc")) return { cls: "nc_nd", why: "NonCommercial licence (CC NC)" };
  if (has("nd")) return { cls: "nc_nd", why: "NoDerivatives licence (CC ND)" };
  if (has("by")) return { cls: "by", why: has("sa") ? "CC BY-SA (attribution, share-alike)" : "CC BY (attribution)" };
  return { cls: "unknown", why: `licence "${raw}" is not on the allow-list` };
}

const matchAny = (text: string, phrases: string[]) => {
  const l = text.toLowerCase();
  return phrases.find((p) => l.includes(p)) ?? null;
};

/** The first path segment of social URLs is the account; used to detect channel/agency accounts. */
function handleOf(u: string): string {
  try {
    const x = new URL(u);
    const seg = x.pathname.split("/").filter(Boolean)[0] ?? "";
    return seg.replace(/^@/, "");
  } catch {
    return "";
  }
}

export function creditLine(c: Candidate, label: Label): string {
  const owner = c.owner ?? "unknown";
  const lic = c.licence_raw ? (/^cc|^public|^youtube|^official/i.test(c.licence_raw) ? c.licence_raw : `CC ${c.licence_raw}`) : "licence not stated";
  const link = c.licence_url ?? c.source_url;
  if (c.kind === "social_link" && label === "yellow") return `Source: ${owner} on ${c.platform} (${c.source_url}). Link only. Obtain permission before using any media.`;
  if (label === "green") {
    if (isGovHost(hostOf(c.source_url))) return `Source: ${owner}, official release (${c.source_url})`;
    return `"${c.title}" by ${owner} via ${c.platform}. ${lic}. ${c.source_url}`;
  }
  if (label === "blue") return `"${c.title}" by ${owner} / ${c.platform}. Licensed ${lic} (${link}). ${c.source_url}`;
  return `"${c.title}" by ${owner} / ${c.platform} (${c.source_url}). ${lic}. Editor review needed before use.`;
}

const reject = (code: ReasonCode, rule: string, reason: string): Decision => ({ label: null, reject: code, rule, reason, use_mode: null, credit_line: null });

/** Pure function: Candidate + incident date → Decision. */
export function decide(c: Candidate, ctx: { incidentDate: string; incidentDateAssumed: boolean }): Decision {
  const host = hostOf(c.source_url);
  const ownerStr = c.owner ?? "";
  const handle = handleOf(c.source_url);
  const gov = isGovHost(host);

  // R0a: old-event check (incident track only). Uses the item's own posted date, compared in IST.
  if (c.track === "incident" && c.posted_at) {
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(c.posted_at));
    if (day < ctx.incidentDate) {
      return reject("OLD_EVENT", "R0a", `Posted ${day}, before the incident date ${ctx.incidentDate}${ctx.incidentDateAssumed ? " (assumed: today)" : ""}. It cannot show this incident.`);
    }
  }
  // R0b: agencies / stock
  const ag = matchAny(`${ownerStr} ${c.platform}`, AGENCY_PHRASES) ?? (AGENCY_ACRONYMS.test(`${ownerStr} ${handle}`) ? "agency acronym" : null) ?? AGENCY_HOSTS.find((h) => host.includes(h)) ?? null;
  if (ag) return reject("AGENCY_OR_STOCK", "R0b", `Owner/source matches a wire or stock agency ("${ag}"). Agency content is licensed, not free.`);
  // R0c: other news channels
  const ch = matchAny(`${ownerStr} ${handle.replace(/[_-]/g, " ")}`, CHANNEL_PHRASES) ?? CHANNEL_HOSTS.find((h) => host.includes(h)) ?? null;
  if (ch && !gov) return reject("OTHER_CHANNEL", "R0c", `Owner/source is another news channel or publisher ("${ch.trim()}"). Their footage is theirs to license.`);
  // R0d: brand-owned (company suffix, company-style words in the owner name/handle, or promotional content)
  if (!gov && !GOV_OWNER.test(ownerStr)) {
    const word = BRAND_WORDS.exec(squash(ownerStr))?.[1] ?? BRAND_WORDS.exec(squash(handle))?.[1] ?? null;
    if (ownerStr && BRAND_SUFFIX.test(ownerStr)) return reject("BRAND_OWNED", "R0d", `Owner "${ownerStr}" looks like a company/brand. Brand-owned imagery is not free to reuse.`);
    if (word) return reject("BRAND_OWNED", "R0d", `Owner "${ownerStr || handle}" looks like a company/brand (contains "${word}"). Brand-owned imagery is not free to reuse.`);
    const promo = PROMO.exec(`${c.title} ${c.description ?? ""}`)?.[1];
    if (promo) return reject("BRAND_OWNED", "R0d", `Looks like promotional/commercial content (matches "${promo.trim()}"). Brand-owned imagery is not free to reuse.`);
  }
  // R0e: owner must be clear (government pages are owned by the issuing body)
  if (!gov && (!ownerStr || NO_OWNER.test(ownerStr.trim()))) {
    return reject("NO_CLEAR_OWNER", "R0e", "No clear owner or creator is stated, so no credit line or permission request is possible.");
  }

  // R5: official government release on *.gov.in / *.nic.in / pib.gov.in
  if (gov && c.kind !== "image") {
    return { label: "green", reject: null, rule: "R5", reason: `Official release on ${host} (government domain).`, use_mode: "link_only", credit_line: creditLine(c, "green") };
  }
  if (gov) {
    return { label: "green", reject: null, rule: "R5", reason: `Official release on ${host} (government domain).`, use_mode: "download", credit_line: creditLine(c, "green") };
  }

  // R4: any social post is link + credit only. Never downloaded or re-hosted.
  if (c.kind === "social_link") {
    const d: Decision = { label: "yellow", reject: null, rule: "R4", reason: `Social post by ${ownerStr} on ${c.platform}: link and credit only. Never downloaded or re-hosted.`, use_mode: "link_only", credit_line: null };
    d.credit_line = creditLine(c, "yellow");
    return d;
  }

  const lic = classifyLicence(c.licence_raw);
  let d: Decision;
  switch (lic.cls) {
    case "arr":
      return reject("ALL_RIGHTS_RESERVED", "R6", "Marked all rights reserved. Cannot be reused without the owner's permission.");
    case "unknown":
      return reject("UNKNOWN_LICENCE", "R7", `Licence unclear: ${lic.why}. Unknown licences are never shown as usable.`);
    case "pd":
      d = { label: "green", reject: null, rule: "R1", reason: `Licence "${c.licence_raw}" is ${lic.why}.`, use_mode: "download", credit_line: null };
      break;
    case "by":
      d = { label: "blue", reject: null, rule: "R2", reason: `Licence "${c.licence_raw}" is ${lic.why}. Reuse is allowed with the credit line.`, use_mode: "download", credit_line: null };
      break;
    default:
      d = { label: "yellow", reject: null, rule: "R3", reason: `Licence "${c.licence_raw}": ${lic.why}. Commercial video use is not guaranteed, so an editor must decide.`, use_mode: "link_only", credit_line: null };
  }

  // R8: an incident visual with no verifiable date can never be better than "needs review".
  if (c.track === "incident" && !c.posted_at && d.label !== "yellow") {
    d = { ...d, label: "yellow", rule: `${d.rule}+R8`, reason: `${d.reason} Downgraded to Needs review: no posting date, so it cannot be tied to today's incident.`, use_mode: "link_only" };
  }
  d.credit_line = creditLine(c, d.label!);
  return d;
}

/** Vision may only downgrade or reject. Returns the (possibly worse) decision. */
export function applyVision(c: Candidate, d: Decision, v: Vision): Decision {
  if (d.reject) return d; // already rejected, nothing to downgrade
  if (v.likely_ai) return reject("LIKELY_AI", "V1", `Vision check: shows signs of AI generation${v.note ? ` (${v.note})` : ""}. AI images cannot stand in for real footage.`);
  if (v.watermark) return reject("WATERMARK", "V2", `Vision check: visible watermark${v.watermark_text ? ` "${v.watermark_text}"` : ""}, which implies another owner.`);
  // Context visuals must clearly match the story's subject (and place); incident visuals get a slightly lower bar because
  // official posts are often a screenshot or text card.
  const floor = c.track === "incident" ? INCIDENT_MIN_RELEVANCE : CONTEXT_MIN_RELEVANCE;
  if (!v.relevant || v.relevance < floor) return reject("UNRELATED", "V3", `Vision check: does not match the script closely enough (relevance ${v.relevance.toFixed(2)}, needs ${floor.toFixed(2)}${v.note ? `; ${v.note}` : ""}).`);
  // Low clarity can downgrade a label one step toward review; it can never upgrade.
  if (v.clarity <= 1 && d.label && SEVERITY[d.label] < SEVERITY.yellow) {
    return { ...d, label: "yellow", rule: `${d.rule}+V4`, reason: `${d.reason} Downgraded to Needs review: very low clarity (${v.clarity}/5).`, use_mode: "link_only", credit_line: creditLine(c, "yellow") };
  }
  return d;
}
