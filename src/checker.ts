import { todayIST } from "./config.js";
import type { Candidate, Kind } from "./types.js";
import { creditLine, decide, hostOf, LABEL_EMOJI, LABEL_NAME } from "./rules.js";

/**
 * Free "rights checker": the same deterministic rule engine the agent uses, applied to ONE item the user describes.
 * It cannot verify that the licence the user typed is true. It says so in every answer.
 */
export interface CheckInput {
  url: string;
  owner?: string;
  licence?: string; // as shown on the page, e.g. "CC BY 4.0", "All rights reserved", "" (none shown)
  title?: string;
  posted_at?: string; // optional ISO date
  same_day_story?: boolean; // true = this visual is meant to show today's incident
}

export interface CheckResult {
  ok: true;
  label: "green" | "blue" | "yellow" | null;
  label_name: string;
  emoji: string;
  reject: string | null;
  rule: string;
  reason: string;
  use_mode: string | null;
  credit_line: string | null;
  next_step: string;
  platform: string;
  caveats: string[];
  disclaimer: string;
}

const SOCIAL = ["x.com", "twitter.com", "instagram.com", "facebook.com", "fb.watch", "t.me", "telegram.me", "threads.net", "reddit.com", "tiktok.com", "whatsapp.com"];

export function platformOf(url: string): { platform: string; kind: Kind } {
  const host = hostOf(url);
  if (SOCIAL.some((s) => host === s || host.endsWith("." + s))) return { platform: host.replace(/^www\./, ""), kind: "social_link" };
  if (host.includes("youtube.com") || host === "youtu.be") return { platform: "YouTube", kind: "video" };
  if (host.includes("flickr.com")) return { platform: "Flickr", kind: "image" };
  if (host.includes("wikimedia.org") || host.includes("wikipedia.org")) return { platform: "Wikimedia Commons", kind: "image" };
  return { platform: host.replace(/^www\./, "") || "web", kind: "image" };
}

const NEXT: Record<string, string> = {
  green: "You can use it. Add the credit line below anyway.",
  blue: "You can use it if you add this exact credit line, and keep the licence terms (share-alike if it says SA).",
  yellow: "Do not use it as-is. Link to it with credit, or ask the owner or your editor to approve. Social posts are never downloaded or re-hosted.",
  reject: "Do not use it. Ask the owner for permission, or pick another visual.",
};

export function checkRights(input: CheckInput, now = new Date()): CheckResult | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(String(input.url ?? "").trim());
    if (!/^https?:$/.test(parsed.protocol)) throw new Error("scheme");
  } catch {
    return { ok: false, error: "Enter a full link that starts with http:// or https://" };
  }
  const owner = String(input.owner ?? "").trim().slice(0, 120) || null;
  const licence = String(input.licence ?? "").trim().slice(0, 120) || null;
  const title = String(input.title ?? "").trim().slice(0, 200) || "(untitled)";
  const { platform, kind } = platformOf(parsed.href);
  let posted: string | null = null;
  if (input.posted_at) {
    const t = new Date(input.posted_at);
    if (!Number.isNaN(t.getTime())) posted = t.toISOString();
  }
  const sameDay = !!input.same_day_story;

  const c: Candidate = {
    id: "check", kind, track: sameDay ? "incident" : "context",
    preview_url: null, media_url: null, source_url: parsed.href, platform, owner,
    posted_at: posted, posted_at_basis: posted ? "published" : null,
    licence_raw: licence, licence_url: null, title, description: null, width: null, height: null,
    found_via: { source: "Rights checker", query: "", line_id: null }, script_line_id: null, trace: [],
  };
  const d = decide(c, { incidentDate: todayIST(now), incidentDateAssumed: true });
  const key = d.reject ? "reject" : (d.label as string);
  const caveats = [
    "This uses the licence and owner you typed. We cannot check that they are true: open the page and confirm them yourself.",
    "A licence on a page does not clear the people, logos or music inside the visual.",
  ];
  if (sameDay && !posted) caveats.push("No posting date given: a same-day visual with no date is never better than Needs review.");
  return {
    ok: true,
    label: d.label,
    label_name: d.label ? LABEL_NAME[d.label] : "Rejected",
    emoji: d.label ? LABEL_EMOJI[d.label] : "❌",
    reject: d.reject,
    rule: d.rule,
    reason: d.reason,
    use_mode: d.use_mode,
    credit_line: d.label ? creditLine(c, d.label) : null,
    next_step: NEXT[key]!,
    platform,
    caveats,
    disclaimer: "Rights labels are indicative, not legal advice. A human editor reviews every visual before publishing.",
  };
}
