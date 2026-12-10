import type { Evidence } from "./types.js";

/**
 * Drafted permission requests for the editor, built ONLY from fields we already hold (owner, platform, title, URL, post date,
 * story summary). Nothing is invented: no email addresses, no claims about ownership. The editor fills the [bracketed] parts.
 */
export interface PermissionRequest {
  to: string; // who to ask: the account / channel / publication
  how_to_reach: string; // where to send it
  item_url: string;
  subject: string;
  body: string;
}

interface Item {
  title: string;
  owner: string | null;
  platform: string;
  source_url: string;
  posted_at: string | null;
  use_mode: "download" | "link_only";
  track: "incident" | "context";
  label: "green" | "blue" | "yellow";
}

const reach = (platform: string, owner: string | null): string => {
  const p = platform.toLowerCase();
  if (p.includes("youtube")) return `Reply on the video, or open the channel's About page → business enquiries${owner ? ` (${owner})` : ""}`;
  if (p === "x" || p.includes("twitter")) return `DM or reply to ${owner ?? "the account"} on X`;
  if (p.includes("instagram") || p.includes("facebook") || p.includes("threads")) return `Message ${owner ?? "the account"} on ${platform}`;
  if (p.includes("telegram")) return `Message the channel admin of ${owner ?? "the channel"} on Telegram`;
  return `Contact ${owner ?? "the owner"} through the source page`;
};

const istDate = (iso: string | null) => (iso ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true }).format(new Date(iso)) + " IST" : "date not shown");

function body(owner: string, platform: string, title: string, url: string, posted: string, summary: string): string {
  return `Hello ${owner},

I'm [your name], an editor at [your publication]. We are making a short news video about: ${summary}

We came across your ${platform} post "${title}" (${url}), posted ${posted}, and would like your permission to use it in that video.

If you agree, we will credit you on screen and in the description as "${owner} / ${platform}", link back to your post, and not alter it beyond trimming for length. Could you please confirm (a) that you own the footage and (b) that we may use it, and tell us any credit wording you prefer?

Thank you,
[your name] · [your publication] · [your phone / email]`;
}

/** Drafts for up to 3 link-only incident items, else up to 2 publishers that reported the incident (for a licence on their own photos). */
export function draftPermissionRequests(summary: string, visuals: Item[], evidence: Evidence[]): PermissionRequest[] {
  const out: PermissionRequest[] = [];
  for (const v of visuals.filter((x) => x.track === "incident" && x.label === "yellow" && x.use_mode === "link_only").slice(0, 3)) {
    const owner = v.owner ?? "there";
    out.push({
      to: v.owner ?? v.platform,
      how_to_reach: reach(v.platform, v.owner),
      item_url: v.source_url,
      subject: `Permission request: your ${v.platform} post about this incident`,
      body: body(owner, v.platform, v.title, v.source_url, istDate(v.posted_at), summary),
    });
  }
  if (!out.length) {
    for (const e of evidence.slice(0, 2)) {
      out.push({
        to: e.domain,
        how_to_reach: `The photo / syndication desk of ${e.domain} (look for "Contact" or "Licensing" on the site)`,
        item_url: e.url,
        subject: `Licensing request: photo or video from your report on this incident`,
        body: `Hello ${e.domain} photo desk,

I'm [your name], an editor at [your publication]. We are making a short news video about: ${summary}

Your report "${e.title}" (${e.url}, ${istDate(e.published)}) covers this incident. Could you tell us whether photos or footage from it are available to licence for a short news video, and on what terms? We would credit your organisation as you specify.

Thank you,
[your name] · [your publication] · [your phone / email]`,
      });
    }
  }
  return out;
}
