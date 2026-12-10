"use strict";
// Internet Assets UI (Level 1). Vanilla JS, no build step. It calls the same public endpoint the API product exposes.
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "");
if (new URLSearchParams(location.search).get("embed") === "1") document.body.classList.add("embed");

// Illustrative TEST FIXTURES (not real news). Replace with a real script from today for the demo.
const SAMPLES = {
  en: "A fire broke out at the K.R. Market area in Bengaluru early this morning. Fire tenders from the Karnataka State Fire and Emergency Services rushed to the spot and brought the blaze under control after nearly two hours. Several flower and vegetable stalls were damaged. Police have cordoned off the area and traffic on nearby roads has been diverted. Officials say the cause of the fire is being investigated.",
  hi: "बेंगलुरु के के.आर. मार्केट इलाके में आज सुबह भीषण आग लग गई। कर्नाटक राज्य अग्निशमन एवं आपातकालीन सेवा की गाड़ियां मौके पर पहुंचीं और करीब दो घंटे में आग पर काबू पाया। कई फूल और सब्जी की दुकानें जलकर खाक हो गईं। पुलिस ने इलाके को घेर लिया है और आसपास की सड़कों पर यातायात डायवर्ट किया गया है। अधिकारियों के मुताबिक आग लगने के कारणों की जांच की जा रही है।",
  kn: "ಬೆಂಗಳೂರಿನ ಕೆ.ಆರ್. ಮಾರುಕಟ್ಟೆ ಪ್ರದೇಶದಲ್ಲಿ ಇಂದು ಬೆಳಿಗ್ಗೆ ಭಾರೀ ಬೆಂಕಿ ಅವಘಡ ಸಂಭವಿಸಿದೆ. ಕರ್ನಾಟಕ ರಾಜ್ಯ ಅಗ್ನಿಶಾಮಕ ಮತ್ತು ತುರ್ತು ಸೇವೆಗಳ ವಾಹನಗಳು ಸ್ಥಳಕ್ಕೆ ಧಾವಿಸಿ ಸುಮಾರು ಎರಡು ಗಂಟೆಗಳಲ್ಲಿ ಬೆಂಕಿಯನ್ನು ನಿಯಂತ್ರಣಕ್ಕೆ ತಂದವು. ಹಲವು ಹೂವು ಮತ್ತು ತರಕಾರಿ ಅಂಗಡಿಗಳು ಹಾನಿಗೊಳಗಾಗಿವೆ. ಪೊಲೀಸರು ಪ್ರದೇಶವನ್ನು ಸುತ್ತುವರಿದಿದ್ದು, ಸುತ್ತಮುತ್ತಲಿನ ರಸ್ತೆಗಳಲ್ಲಿ ಸಂಚಾರವನ್ನು ಬದಲಾಯಿಸಲಾಗಿದೆ. ಬೆಂಕಿಗೆ ಕಾರಣವನ್ನು ಅಧಿಕಾರಿಗಳು ತನಿಖೆ ಮಾಡುತ್ತಿದ್ದಾರೆ.",
};
document.querySelectorAll("[data-sample]").forEach((b) => b.addEventListener("click", () => { $("script").value = SAMPLES[b.dataset.sample]; $("lang").value = ""; $("script").focus(); }));

const fmtMs = (ms) => (ms == null ? "" : ms >= 1000 ? (ms / 1000).toFixed(1) + " s" : ms + " ms");
const fmtIST = (iso) => (iso ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: true }) + " IST" : null);
let lastResult = null;
let poller = null;

function renderStepper(snap) {
  const ic = { pending: "○", running: '<span class="spin"></span>', done: "✓", skipped: "⏭", error: "✕" };
  $("stepper").innerHTML = snap.steps.map((s) => `<li class="${s.status}" title="${esc(s.note || "")}"><div class="n"><span class="ic">${ic[s.status]}</span>${esc(s.label)}</div><div class="s">${s.status === "skipped" ? esc(s.note || "skipped") : s.status === "error" ? esc(s.note || "failed") : s.ms != null ? fmtMs(s.ms) : s.status}</div></li>`).join("");
  renderSources(snap.sources);
}
function renderSources(srcs) {
  const lab = { ok: (s) => `✅ ${s.count} results · ${fmtMs(s.ms)}${s.cached ? " · cached" : ""}`, skipped: (s) => `⏭ ${s.note || "skipped"}`, timeout: () => "⚠ timeout", rate_limited: () => "⚠ rate-limited (429)", error: (s) => `⚠ ${s.note || "error"}` };
  $("sources").innerHTML = (srcs || []).map((s) => `<span class="src ${s.status}" title="${esc(s.note || "")}"><b>${esc(s.name)}</b> · ${esc(lab[s.status](s))}</span>`).join("");
}

async function run() {
  const script = $("script").value.trim();
  if (script.length < 20) { showError("Paste a script of at least a couple of sentences."); return; }
  const run_id = crypto.randomUUID();
  $("btn-run").disabled = true; $("btn-run").textContent = "Working…";
  ["error", "results", "empty"].forEach((i) => $(i).classList.add("hidden"));
  $("progress").classList.remove("hidden");
  renderStepper({ steps: ["Understand", "Search", "Rights check", "Verify", "Final"].map((l, i) => ({ label: l, status: i ? "pending" : "running", ms: null, note: null })), sources: [] });
  poller = setInterval(async () => {
    try { const r = await fetch(`/api/v1/runs/${run_id}/status`); if (r.ok) renderStepper(await r.json()); } catch { /* transient */ }
  }, 450);
  try {
    const res = await fetch("/api/v1/assets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ script, language: $("lang").value || undefined, max_items: 16, run_id, plant_old: $("plant").checked }) });
    const data = await res.json();
    clearInterval(poller);
    if (data.snapshot) renderStepper(data.snapshot);
    if (!res.ok) throw new Error(data.message || "Run failed");
    const s = await (await fetch(`/api/v1/runs/${run_id}/status`)).json();
    renderStepper(s);
    render(data);
  } catch (e) {
    clearInterval(poller);
    showError(e.message || String(e));
  } finally {
    $("btn-run").disabled = false; $("btn-run").innerHTML = 'Find visuals <kbd>⌘↵</kbd>';
  }
}

// If a thumbnail fails, try the full-size URL once (preview only, still hot-linked), then show a plain placeholder.
window.previewFallback = (img) => {
  const alt = img.dataset.alt;
  if (alt && !img.dataset.tried && alt !== img.src) { img.dataset.tried = "1"; img.src = alt; }
  else img.replaceWith(Object.assign(document.createElement("span"), { textContent: "preview unavailable" }));
};
function showError(msg) { $("error").innerHTML = `<b>Run failed.</b> ${esc(msg)}`; $("error").classList.remove("hidden"); }

const LAB = { green: ["🟢", "Free to use"], blue: ["🔵", "Free with credit"], yellow: ["🟡", "Needs review"] };
const ICON = { X: "𝕏", Instagram: "📸", Facebook: "👥", Threads: "🧵", YouTube: "▶", Telegram: "✈" };
let tab = "ready";
const selected = new Set();
const ready = () => lastResult.visuals.filter((v) => v.label !== "yellow");
const review = () => lastResult.visuals.filter((v) => v.label === "yellow");

function render(d) {
  lastResult = d; selected.clear();
  const st = d.story, S = d.stats;
  const ev = d.evidence || [];
  $("story").innerHTML = `<h2>Incident summary</h2><div>${esc(st.summary)}</div>
    <div class="kv"><span><b>What</b>${esc(st.what || "not stated")}</span><span><b>Where</b>${esc(st.where || "not stated")}</span><span><b>When</b>${esc(st.when || "not stated")}${st.incident_date ? ` (${esc(st.incident_date)}${st.incident_date_assumed ? ", assumed" : ""})` : ""}</span><span><b>Language</b>${esc(st.language)}</span></div>
    ${ev.length ? `<div class="ev"><b>Evidence the incident is real</b> (articles, never used as visuals): ${ev.slice(0, 4).map((e) => `<a href="${esc(safeUrl(e.url))}" target="_blank" rel="noopener noreferrer">${esc(e.domain)}</a>`).join(" · ")}</div>` : ""}
    <div class="exports">
      <button id="x-mr" class="primary">Export for Magicroll</button><button id="x-csv">CSV</button><button id="x-md">Audit report (.md)</button><button id="x-pdf">Audit report (print / PDF)</button>
    </div>`;
  const reasons = Object.entries(S.rejected_by_reason).sort((a, b) => b[1] - a[1]);
  const maxR = Math.max(1, ...reasons.map((r) => r[1]));
  $("dash").innerHTML = `
    <div class="stat"><b>${fmtMs(d.run.total_ms)}</b><span>time to final list</span></div>
    <div class="stat"><b>${S.safe_pct}%</b><span>of kept list safe without review (🟢+🔵)</span></div>
    <div class="stat"><b>${d.run.llm.calls} calls · ₹${d.run.llm.cost_inr_est.toFixed(2)}</b><span>LLM usage · est. cost (${esc(d.run.llm.model || "")})</span></div>
    <div class="stat"><b>${S.incident_ready}</b><span>openly usable incident visuals</span></div>
    <div class="stat wide"><div class="funnel"><b>${S.candidates_found}</b> found <span class="arr">→</span> <b>${S.unique}</b> unique <span class="arr">→</span> <b>${S.kept}</b> kept <span class="arr">→</span> <b>${S.ready}</b> ready · <b>${S.needs_review}</b> review · <b>${S.rejected}</b> rejected</div></div>
    <div class="stat wide"><span>Rejections by reason</span><div class="bars">${reasons.length ? reasons.map(([k, n]) => `<div class="bar"><span>${esc(k)}</span><i style="width:${Math.round((n / maxR) * 100)}%"></i><b>${n}</b></div>`).join("") : '<span class="muted">none</span>'}</div></div>`;
  $("banner").textContent = d.notes.join(" ");
  $("banner").classList.toggle("hidden", !d.notes.length);
  tab = ready().length || !review().length ? "ready" : "review";
  renderTabs(); renderGrid();
  $("results").classList.remove("hidden");
  $("x-mr").onclick = () => dl("magicroll_assets.json");
  $("x-csv").onclick = () => dl("export.csv");
  $("x-md").onclick = () => dl("audit.md");
  $("x-pdf").onclick = () => window.open(`/api/v1/runs/${d.run_id}/audit.html`, "_blank");
}
const dl = (f) => { location.href = `/api/v1/runs/${lastResult.run_id}/${f}`; };

function renderTabs() {
  const defs = [["ready", `🟢🔵 Ready (${ready().length})`], ["review", `🟡 Needs review (${review().length})`], ["rejected", `Rejected (${lastResult.rejected.length})`]];
  $("tabs").innerHTML = defs.map(([k, t]) => `<button class="tab ${tab === k ? "on" : ""}" data-tab="${k}">${t}</button>`).join("");
  $("tabs").querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { tab = b.dataset.tab; renderTabs(); renderGrid(); }));
  const name = localStorage.getItem("approver") || "";
  $("bulk").innerHTML = tab === "ready" ? `<button id="b-copy">Copy all credits</button>`
    : tab === "review" ? `<input id="b-name" placeholder="Your name" value="${esc(name)}"><button id="b-appr" class="primary">Approve selected 🟡</button><button id="b-copy">Copy all credits</button>` : "";
  if ($("b-copy")) $("b-copy").onclick = () => copy((tab === "ready" ? ready() : review()).map((v) => v.credit_line).join("\n"), $("b-copy"));
  if ($("b-appr")) $("b-appr").onclick = approve;
}

async function approve() {
  const approver = $("b-name").value.trim();
  if (!approver) { $("b-name").focus(); return; }
  if (!selected.size) { alert("Tick the 🟡 visuals you have reviewed first."); return; }
  localStorage.setItem("approver", approver);
  const r = await fetch(`/api/v1/runs/${lastResult.run_id}/approve`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [...selected], approver }) });
  const j = await r.json();
  if (!r.ok) { alert(j.message || "Approval failed"); return; }
  lastResult.visuals.forEach((v) => { if (j.approved.includes(v.id)) { v.approved_by = j.approver; v.approved_at = j.approved_at; } });
  selected.clear(); renderGrid();
}
function copy(text, btn) {
  navigator.clipboard.writeText(text).then(() => { const o = btn.textContent; btn.textContent = "Copied ✓"; setTimeout(() => (btn.textContent = o), 1200); });
}

function renderGrid() {
  const lines = Object.fromEntries((lastResult.script_lines || []).map((l) => [l.id, l]));
  const list = tab === "ready" ? ready() : tab === "review" ? review() : lastResult.rejected;
  if (!list.length) {
    $("grid").innerHTML = `<div class="card" style="grid-column:1/-1">${tab === "ready" ? "No ready (🟢🔵) visuals. Check the Needs review and Rejected tabs, and the source-health strip." : tab === "review" ? "Nothing needs review." : "Nothing was rejected."}</div>`;
    return;
  }
  $("grid").innerHTML = list.map((v, i) => (tab === "rejected" ? rejCard(v, i) : card(v, i, lines))).join("");
  $("grid").querySelectorAll("[data-why]").forEach((b) => b.addEventListener("click", () => openWhy(list[Number(b.dataset.why)], tab === "rejected")));
  $("grid").querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", () => copy(list[Number(b.dataset.copy)].credit_line, b)));
  $("grid").querySelectorAll("[data-sel]").forEach((b) => b.addEventListener("change", () => { b.checked ? selected.add(b.dataset.sel) : selected.delete(b.dataset.sel); b.closest(".vc").classList.toggle("sel", b.checked); }));
}

function preview(v) {
  const social = v.kind === "social_link";
  if (social) return `<div class="pv social"><div class="big">${ICON[v.platform] || "🏛"}</div><div>${esc(v.platform)} · link only</div>`;
  const pu = safeUrl(v.preview_url);
  return `<div class="pv">${pu ? `<img src="${esc(pu)}" alt="${esc(v.title)}" loading="lazy" referrerpolicy="no-referrer" data-alt="${esc(safeUrl(v.media_url))}" onerror="previewFallback(this)">` : v.kind === "video" ? "▶ video" : "no preview"}`;
}

function card(v, i, lines) {
  const su = safeUrl(v.source_url), ln = v.script_line_id && lines[v.script_line_id], [em, nm] = LAB[v.label];
  return `<article class="vc ${selected.has(v.id) ? "sel" : ""}">
    ${preview(v)}<div class="tags"><span class="tag lab ${v.label}">${em} ${nm}</span><span class="tag">${v.track === "incident" ? "Incident" : "Context"}</span>${v.planted ? '<span class="tag plant">TEST PLANT</span>' : ""}</div></div>
    <div class="bd"><h3>${esc(v.title)}</h3>
      <div class="meta"><b>Owner</b> ${esc(v.owner || "unknown")} · <b>${esc(v.platform)}</b></div>
      <div class="meta"><b>Posted</b> ${esc(fmtIST(v.posted_at) || "date unknown")}${v.posted_at_basis ? ` (${esc(v.posted_at_basis)})` : ""}</div>
      ${v.ai_description ? `<div class="meta">${esc(v.ai_description)}</div>` : v.description ? `<div class="meta">${esc(v.description.slice(0, 140))}</div>` : ""}
      <div class="why">${esc(v.reason)}</div>
      <div class="credit"><span>${esc(v.credit_line)}</span><button data-copy="${i}">Copy</button></div>
      ${ln ? `<div class="line">Line ${ln.id}: ${esc(ln.english || ln.original)}</div>` : ""}
      ${v.approved_by ? `<div class="appr">✓ Approved by ${esc(v.approved_by)} · ${esc(fmtIST(v.approved_at))}</div>` : ""}</div>
    <div class="ft">${v.label === "yellow" && !v.approved_by ? `<label class="tick"><input type="checkbox" data-sel="${esc(v.id)}" ${selected.has(v.id) ? "checked" : ""}> Select</label>` : `<button data-why="${i}">Why?</button>`}
      ${v.label === "yellow" && !v.approved_by ? `<button data-why="${i}">Why?</button>` : ""}${su ? `<a href="${esc(su)}" target="_blank" rel="noopener noreferrer">${v.use_mode === "link_only" ? "Open link ↗" : "Source ↗"}</a>` : ""}</div></article>`;
}
function rejCard(v, i) {
  const su = safeUrl(v.source_url), pu = safeUrl(v.preview_url);
  return `<article class="vc"><div class="pv">${pu ? `<img src="${esc(pu)}" alt="" loading="lazy" referrerpolicy="no-referrer" style="filter:grayscale(1) opacity(.7)" onerror="previewFallback(this)">` : "no preview"}<div class="tags"><span class="tag lab rej">✕ ${esc(v.reason_code)}</span>${v.planted ? '<span class="tag plant">TEST PLANT</span>' : ""}</div></div>
    <div class="bd"><h3>${esc(v.title)}</h3><div class="meta"><b>Owner</b> ${esc(v.owner || "unknown")} · <b>${esc(v.platform)}</b></div><div class="why">${esc(v.explanation)}</div></div>
    <div class="ft"><button data-why="${i}">Why?</button>${su && !v.planted ? `<a href="${esc(su)}" target="_blank" rel="noopener noreferrer">Source ↗</a>` : ""}</div></article>`;
}

function openWhy(v, rejected) {
  const sc = v.scores ? `<div class="meta" style="margin-top:8px"><b>Rank ${v.rank}</b> · relevance ${v.scores.relevance} ×50% + rights ${v.scores.rights} ×30% + recency ${v.scores.recency} ×10% + clarity ${v.scores.clarity} ×10% = ${v.scores.rank}</div>` : "";
  $("dlg-body").innerHTML = `<h3 style="margin-top:0">Why ${rejected ? "was this rejected" : "is this here"}?</h3><div class="meta"><b>${esc(v.title)}</b></div>
    <div class="tr">${v.trace.map((t) => `<div><small>${fmtMs(t.t) || "·"}</small>${esc(t.msg)}</div>`).join("")}</div>${sc}`;
  $("dlg").showModal();
}
$("dlg-x").addEventListener("click", () => $("dlg").close());

async function openRun(id) {
  const r = await fetch(`/api/v1/runs/${id}`);
  if (!r.ok) return;
  const s = await r.json();
  $("script").value = s.script || "";
  $("progress").classList.remove("hidden"); renderStepper(s.snapshot);
  if (s.result) { $("error").classList.add("hidden"); render(s.result); } else showError(s.snapshot.error || "run failed");
}
async function showHistory() {
  const { runs } = await (await fetch("/api/v1/runs")).json();
  $("dlg-body").innerHTML = `<h3 style="margin-top:0">Run history (last 20)</h3><div class="hist">${runs.length ? runs.map((r) => `<div class="hrow" data-run="${esc(r.run_id)}"><b>${esc(r.story.slice(0, 110))}</b><div class="meta">${esc(fmtIST(r.started_at))} · ${fmtMs(r.total_ms)} · ${r.found} found → ${r.shown} shown · sources ok ${r.sources_ok}/${r.sources_total} · ${esc(r.status)}</div></div>`).join("") : "<span class=muted>No runs yet.</span>"}</div>`;
  $("dlg").showModal();
  document.querySelectorAll("[data-run]").forEach((el) => el.addEventListener("click", () => { $("dlg").close(); openRun(el.dataset.run); }));
}
async function showHealth() {
  $("dlg-body").innerHTML = "<h3 style=\"margin-top:0\">Health</h3><p class=muted>Pinging sources…</p>"; $("dlg").showModal();
  const h = await (await fetch("/api/health")).json();
  $("dlg-body").innerHTML = `<h3 style="margin-top:0">Health · ${esc(h.today_ist)} (IST)</h3><div class="sources">${h.sources.map((s) => `<span class="src ${s.status}"><b>${esc(s.name)}</b> · ${s.status === "ok" ? "✅ " + fmtMs(s.ms) : s.status === "skipped" ? "⏭ " + esc(s.note) : "⚠ " + esc(s.note || s.status)}</span>`).join("")}</div><p class="meta">LLM provider in use: <b>${esc(h.llm_provider || "none")}</b>.</p>`;
}
$("btn-run").addEventListener("click", run);
$("btn-history").addEventListener("click", showHistory);
$("btn-health").addEventListener("click", showHealth);
$("script").addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") run(); });
const deep = new URLSearchParams(location.search).get("run");
if (deep) openRun(deep);
