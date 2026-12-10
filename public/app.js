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
    const res = await fetch("/api/v1/assets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ script, language: $("lang").value || undefined, max_items: 12, run_id }) });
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

function render(d) {
  lastResult = d;
  const st = d.story;
  $("story").innerHTML = `<h2>Incident summary</h2><div>${esc(st.summary)}</div>
    <div class="kv"><span><b>What</b>${esc(st.what || "not stated")}</span><span><b>Where</b>${esc(st.where || "not stated")}</span><span><b>When</b>${esc(st.when || "not stated")}</span><span><b>Language</b>${esc(st.language)}</span></div>`;
  $("dash").innerHTML = [
    [fmtMs(d.run.total_ms), "time to candidate list"],
    [`${d.candidates_found} → ${d.visuals.length}`, "candidates found → shown"],
    [`${d.run.llm.calls} · ₹${d.run.llm.cost_inr_est.toFixed(2)}`, `LLM calls · est. cost (${esc(d.run.llm.model || "")})`],
    ["not labelled", "rights engine arrives in Level 2"],
  ].map(([a, b]) => `<div class="stat"><b>${esc(a)}</b><span>${b}</span></div>`).join("");
  $("banner").textContent = d.notes.join(" ");
  const lines = Object.fromEntries((d.script_lines || []).map((l) => [l.id, l]));
  if (!d.visuals.length) {
    $("grid").innerHTML = "";
    $("empty").innerHTML = "<b>No candidates came back from any live source.</b> Check the source-health strip above for the reason (rate limit, timeout or missing key). Nothing is mocked.";
    $("empty").classList.remove("hidden");
  } else $("empty").classList.add("hidden");
  $("grid").innerHTML = d.visuals.map((v, i) => {
    const pu = safeUrl(v.preview_url), su = safeUrl(v.source_url);
    const ln = v.script_line_id && lines[v.script_line_id];
    return `<article class="vc">
      <div class="pv">${pu ? `<img src="${esc(pu)}" alt="${esc(v.title)}" loading="lazy" referrerpolicy="no-referrer" data-alt="${esc(safeUrl(v.media_url))}" onerror="previewFallback(this)">` : "no preview"}
        <div class="tags"><span class="tag">${v.track === "incident" ? "Incident" : "Context"}</span><span class="tag unl">Unlabelled</span></div></div>
      <div class="bd"><h3>${esc(v.title)}</h3>
        <div class="meta"><b>Owner</b> ${esc(v.owner || "unknown")} · <b>Platform</b> ${esc(v.platform)}</div>
        <div class="meta"><b>Posted</b> ${esc(fmtIST(v.posted_at) || "date unknown")}${v.posted_at_basis ? ` (${esc(v.posted_at_basis)})` : ""} · <b>Licence (as reported)</b> ${esc(v.licence_raw || "none stated")}</div>
        ${v.description ? `<div class="meta">${esc(v.description)}</div>` : ""}
        ${ln ? `<div class="line">Line ${ln.id}: ${esc(ln.english || ln.original)}</div>` : ""}</div>
      <div class="ft"><button data-why="${i}">Why?</button>${su ? `<a href="${esc(su)}" target="_blank" rel="noopener noreferrer">Open source ↗</a>` : ""}</div></article>`;
  }).join("");
  $("results").classList.remove("hidden");
  document.querySelectorAll("[data-why]").forEach((b) => b.addEventListener("click", () => openWhy(lastResult.visuals[Number(b.dataset.why)])));
}

function openWhy(v) {
  $("dlg-body").innerHTML = `<h3 style="margin-top:0">Why is this here?</h3><div class="meta"><b>${esc(v.title)}</b></div>
    <div class="tr">${v.trace.map((t) => `<div><small>${fmtMs(t.t) || "·"}</small>${esc(t.msg)}</div>`).join("")}</div>`;
  $("dlg").showModal();
}
$("dlg-x").addEventListener("click", () => $("dlg").close());

async function showHistory() {
  const { runs } = await (await fetch("/api/v1/runs")).json();
  $("dlg-body").innerHTML = `<h3 style="margin-top:0">Run history (last 20)</h3><div class="hist">${runs.length ? runs.map((r) => `<div class="hrow" data-run="${esc(r.run_id)}"><b>${esc(r.story.slice(0, 110))}</b><div class="meta">${esc(fmtIST(r.started_at))} · ${fmtMs(r.total_ms)} · ${r.found} found → ${r.shown} shown · sources ok ${r.sources_ok}/${r.sources_total} · ${esc(r.status)}</div></div>`).join("") : "<span class=muted>No runs yet.</span>"}</div>`;
  $("dlg").showModal();
  document.querySelectorAll("[data-run]").forEach((el) => el.addEventListener("click", async () => {
    const s = await (await fetch(`/api/v1/runs/${el.dataset.run}`)).json();
    $("dlg").close(); $("script").value = s.script || "";
    $("progress").classList.remove("hidden"); renderStepper(s.snapshot);
    if (s.result) { $("error").classList.add("hidden"); render(s.result); } else showError(s.snapshot.error || "run failed");
  }));
}
async function showHealth() {
  $("dlg-body").innerHTML = "<h3 style=\"margin-top:0\">Health</h3><p class=muted>Pinging sources…</p>"; $("dlg").showModal();
  const h = await (await fetch("/api/health")).json();
  $("dlg-body").innerHTML = `<h3 style="margin-top:0">Health · ${esc(h.today_ist)} (IST)</h3><div class="sources">${h.sources.map((s) => `<span class="src ${s.status}"><b>${esc(s.name)}</b> · ${s.status === "ok" ? "✅ " + fmtMs(s.ms) : s.status === "skipped" ? "⏭ " + esc(s.note) : "⚠ " + esc(s.note || s.status)}</span>`).join("")}</div><p class="meta">LLM provider in use: <b>${esc(h.llm_provider || "none")}</b>. ${esc(h.note)}</p>`;
}
$("btn-run").addEventListener("click", run);
$("btn-history").addEventListener("click", showHistory);
$("btn-health").addEventListener("click", showHealth);
$("script").addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") run(); });
