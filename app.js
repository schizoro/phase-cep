// PHASE Cep — telefonda çalışan PHASE: model (Qwen 3.5 2B) WebGPU ile bu cihazda çalışır, internete sohbet gitmez.
// Veriler yalnız bu tarayıcının deposunda (localStorage). Tüm metin textContent ile yazılır (HTML enjeksiyonu yok).
import * as webllm from "https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/+esm";

const MODEL = "Qwen3.5-2B-q4f16_1-MLC";
const MODEL_LABEL = "Qwen 3.5 2B";
const APP_VERSION = "1.0.1";
const KEY = "phase-cep-v1";
const MAX_MEM = 40;
const HISTORY_TURNS = 8;

const $ = (id) => document.getElementById(id);
function el(tag, cls, text, parent) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  if (parent) parent.appendChild(n);
  return n;
}

// ---------------- depo ----------------
function blank() { return { version: 1, chats: [], memories: [], current: null }; }
let S = blank();
function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) S = Object.assign(blank(), JSON.parse(raw)); } catch (e) { S = blank(); }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { status("Kaydedilemedi: depo dolu olabilir. Menüden dışa aktar.", "err"); }
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
function chat() {
  let c = S.chats.find((x) => x.id === S.current);
  if (!c) { c = { id: uid(), created: Date.now(), title: "", messages: [] }; S.chats.push(c); S.current = c.id; }
  return c;
}

function status(text, cls) { const p = $("status"); p.textContent = text; p.className = "pill " + (cls || ""); }

// ---------------- görünüm ----------------
function renderAll() {
  const box = $("messages"); box.textContent = "";
  const c = S.chats.find((x) => x.id === S.current);
  if (!c || !c.messages.length) {
    const h = el("div", "msg phase hello", null, box);
    el("div", "who", "PHASE Cep", h);
    h.appendChild(document.createTextNode("Merhaba! Ben telefonunda çalışan PHASE Cep'im. Bir şey sor; cevaplarımı 👍/👎 ile puanla ya da Düzelt ile doğrusunu yaz. Kalıcı bir şey öğretmek için: hatırla: …"));
  } else c.messages.forEach((m) => renderMsg(m));
  box.scrollTop = box.scrollHeight;
  renderMem();
}

function renderMsg(m) {
  const box = $("messages");
  const hello = box.querySelector(".hello");
  if (hello) hello.remove();
  const d = el("div", "msg " + (m.role === "user" ? "user" : "phase"), null, box);
  if (m.role === "user") { d.textContent = m.text; return d; }
  el("div", "who", m.local ? "PHASE Cep" : `PHASE Cep · ${MODEL_LABEL} · telefonda`, d);
  const body = el("div", "body", m.text, d);
  if (!m.local) renderActs(d, m);
  return d;
}

function renderActs(d, m) {
  const acts = el("div", "acts", null, d);
  const up = el("button", m.rating === 1 ? "on" : "", "👍", acts);
  const down = el("button", m.rating === -1 ? "on" : "", "👎", acts);
  const fix = el("button", m.correction ? "on" : "", "Düzelt", acts);
  up.type = down.type = fix.type = "button";
  const note = el("div", "note", m.correction ? "Doğrusu: " + m.correction : "", d);
  up.onclick = () => { m.rating = m.rating === 1 ? 0 : 1; save(); up.className = m.rating === 1 ? "on" : ""; down.className = ""; };
  down.onclick = () => { m.rating = m.rating === -1 ? 0 : -1; save(); down.className = m.rating === -1 ? "on" : ""; up.className = ""; };
  fix.onclick = () => {
    if (acts.querySelector("textarea")) return;
    const ta = el("textarea", "", null, acts); ta.rows = 3; ta.maxLength = 2000; ta.value = m.correction || ""; ta.placeholder = "Doğru cevap ne olmalıydı?";
    const ok = el("button", "primary", "Kaydet", acts); ok.type = "button";
    ok.onclick = () => { m.correction = ta.value.trim(); if (m.correction) m.rating = -1; save(); note.textContent = m.correction ? "Doğrusu: " + m.correction : ""; fix.className = m.correction ? "on" : ""; down.className = m.rating === -1 ? "on" : ""; up.className = ""; ta.remove(); ok.remove(); };
    ta.focus();
  };
}

function renderMem() {
  const ul = $("mem-list"); ul.textContent = "";
  if (!S.memories.length) el("li", "muted", "Henüz kayıt yok.", ul);
  S.memories.forEach((m, i) => {
    const li = el("li", "", `${i + 1}. ${m.text}`, ul);
    const x = el("button", "", "sil", li); x.type = "button";
    x.onclick = () => { S.memories.splice(i, 1); save(); renderMem(); };
  });
  const msgs = S.chats.reduce((n, c) => n + c.messages.length, 0);
  const rated = S.chats.reduce((n, c) => n + c.messages.filter((m) => m.rating || m.correction).length, 0);
  $("counts").textContent = `${S.chats.length} sohbet · ${msgs} mesaj · ${rated} puanlı cevap · ${S.memories.length} hafıza kaydı`;
}

// ---------------- model ----------------
let engine = null, busy = false;

async function gpuOk() {
  if (!("gpu" in navigator)) return "Bu tarayıcıda WebGPU yok. iPhone'da iOS 26+ ve Safari gerekir.";
  try { const a = await navigator.gpu.requestAdapter(); if (!a) return "Ekran kartına erişilemedi (WebGPU bağdaştırıcısı yok)."; }
  catch (e) { return "WebGPU açılamadı: " + e.message; }
  return null;
}

async function startEngine() {
  $("load-btn").disabled = true;
  status("model yükleniyor…");
  try {
    const opts = { initProgressCallback: (r) => { $("progress").textContent = r.text; status(`yükleniyor %${Math.round((r.progress || 0) * 100)}`); } };
    for (let attempt = 1; ; attempt++) {         // ağ kesilirse: inen parçalar önbellekte kalır, kalanından sürer
      try { engine = await webllm.CreateMLCEngine(MODEL, opts); break; }
      catch (e) {
        if (attempt >= 4 || !/network|fetch|Cache/i.test(String(e && e.message))) throw e;
        $("progress").textContent = `Bağlantı kesildi; yeniden deniyorum (${attempt}/3)…`;
        await new Promise((r) => setTimeout(r, 3000 * attempt));
      }
    }
    try { localStorage.setItem(KEY + "-ready", "1"); } catch (e) { /* önemsiz */ }
    $("setup").classList.add("hidden");
    status(`${MODEL_LABEL} · telefonda`, "ok");
    updateSend();
  } catch (e) {
    $("load-btn").disabled = false;
    status("model açılamadı", "err");
    $("setup").classList.remove("hidden");
    $("progress").textContent = "Olmadı: " + (e && e.message ? e.message : e) + " — Wi-Fi'de yeniden dene. Bellek yetmiyorsa diğer uygulamaları kapat.";
  }
}

function systemPrompt() {
  const now = new Date().toLocaleString("tr-TR", { dateStyle: "full", timeStyle: "short" });
  let s = "Sen PHASE Cep'sin: sahibinin kişisel asistanı PHASE'in telefonda çalışan sürümü. Türkçe, kısa ve doğru cevap ver. " +
    "Bilmediğin şeyi uydurma, emin değilsen söyle. İnternete, dosyalara ve bilgisayara erişimin yok; bir işlem yaptığını " +
    "asla söyleme. Cevapları senin üzerinden hazır açık model Qwen 3.5 2B yazıyor; kimliğin sorulursa bunu dürüstçe söyle. " +
    `Şu an: ${now}.`;
  if (S.memories.length) s += "\nSahibin hakkında bildiklerin (sahibin kendi söyledikleri):\n" + S.memories.map((m) => "- " + m.text).join("\n");
  return s;
}

const THINK = /<think>[\s\S]*?(<\/think>|$)/g;
const tidy = (s) => s.replace(THINK, "").replace(/\*\*([^*\n]+)\*\*/g, "$1").replace(/^#{1,6}\s+/gm, "").trim();

async function ask(text) {
  const c = chat();
  const u = { role: "user", text, t: Date.now() };
  c.messages.push(u);
  if (!c.title) c.title = text.slice(0, 50);
  renderMsg(u);
  // yerel komutlar (modele gitmez)
  const mem = text.match(/^\s*hat[ıi]rla\s*[:,]\s*(.+)$/is);
  const forget = text.match(/^\s*unut\s*[:,]?\s*(\d+)\s*$/i);
  if (mem || forget) {
    let reply;
    if (mem) {
      if (S.memories.length >= MAX_MEM) reply = `Hafıza dolu (${MAX_MEM}). Menüden eski bir kaydı sil.`;
      else { S.memories.push({ text: mem[1].trim().slice(0, 300), t: Date.now() }); reply = `Hafızaya kaydedildi (${S.memories.length}). Bundan sonra bunu biliyorum.`; }
    } else {
      const i = parseInt(forget[1], 10) - 1;
      reply = S.memories[i] ? (S.memories.splice(i, 1), "Kayıt silindi.") : "Bu numarada kayıt yok.";
    }
    const a = { role: "phase", text: reply, t: Date.now(), local: true };
    c.messages.push(a); save(); renderMsg(a); renderMem(); scroll(); return;
  }
  save();
  const a = { role: "phase", text: "", t: Date.now(), model: MODEL };
  c.messages.push(a);
  const d = renderMsg(a); const body = d.querySelector(".body"); body.textContent = "…";
  scroll();
  const hist = c.messages.slice(0, -1).filter((m) => !m.local).slice(-HISTORY_TURNS * 2)
    .map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.text }));
  busy = true; updateSend(); status("yazıyor…");
  const t0 = performance.now();
  try {
    const stream = await engine.chat.completions.create({
      messages: [{ role: "system", content: systemPrompt() }, ...hist],
      stream: true, temperature: 0.6, top_p: 0.9, max_tokens: 700, extra_body: { enable_thinking: false },
    });
    let out = "";
    for await (const ch of stream) {
      out += (ch.choices[0] && ch.choices[0].delta && ch.choices[0].delta.content) || "";
      body.textContent = tidy(out) || "…";
      scroll();
    }
    a.text = tidy(out) || "(boş cevap)";
    a.ms = Math.round(performance.now() - t0);
  } catch (e) {
    a.text = "Cevap üretilemedi: " + (e && e.message ? e.message : e);
    a.error = true;
  }
  body.textContent = a.text;
  save(); busy = false; updateSend(); status(`${MODEL_LABEL} · telefonda`, "ok");
}

function scroll() { const b = $("messages"); b.scrollTop = b.scrollHeight; }
function updateSend() { $("send").disabled = busy || !engine || !$("input").value.trim(); }

// ---------------- dışa / içe aktarma ----------------
function exportData() {
  const data = { app: "phase-cep", app_version: APP_VERSION, model: MODEL, exported: new Date().toISOString(), ...S };
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `phase-cep-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

async function importData(file) {
  try {
    const d = JSON.parse(await file.text());
    if (d.app !== "phase-cep" || !Array.isArray(d.chats) || !Array.isArray(d.memories)) throw new Error("PHASE Cep dosyası değil");
    const ids = new Set(S.chats.map((c) => c.id));
    const chats = d.chats.filter((c) => c && typeof c.id === "string" && Array.isArray(c.messages) && !ids.has(c.id))
      .map((c) => ({ id: c.id, created: +c.created || Date.now(), title: String(c.title || "").slice(0, 60),
        messages: c.messages.filter((m) => m && typeof m.text === "string").map((m) => ({ role: m.role === "user" ? "user" : "phase",
          text: m.text.slice(0, 8000), t: +m.t || 0, rating: [1, -1].includes(m.rating) ? m.rating : 0,
          correction: typeof m.correction === "string" ? m.correction.slice(0, 2000) : undefined, local: !!m.local })) }));
    const known = new Set(S.memories.map((m) => m.text));
    const mems = d.memories.filter((m) => m && typeof m.text === "string" && !known.has(m.text)).map((m) => ({ text: m.text.slice(0, 300), t: +m.t || 0 }));
    S.chats.push(...chats);
    S.memories.push(...mems.slice(0, Math.max(0, MAX_MEM - S.memories.length)));
    save(); renderAll();
    alert(`Yüklendi: ${chats.length} sohbet, ${mems.length} hafıza kaydı.`);
  } catch (e) { alert("Yüklenemedi: " + e.message); }
}

// ---------------- başlat ----------------
$("composer").addEventListener("submit", (e) => { e.preventDefault(); const t = $("input").value.trim(); if (!t || busy || !engine) return; $("input").value = ""; autoGrow(); ask(t); });
$("input").addEventListener("input", () => { autoGrow(); updateSend(); });
$("input").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !("ontouchstart" in window)) { e.preventDefault(); $("composer").requestSubmit(); } });
function autoGrow() { const t = $("input"); t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, 160) + "px"; }
$("menu-btn").onclick = () => { renderMem(); $("panel").classList.remove("hidden"); };
$("close-panel").onclick = () => $("panel").classList.add("hidden");
$("new-chat").onclick = () => { S.current = null; save(); $("panel").classList.add("hidden"); renderAll(); };
$("export").onclick = exportData;
$("import").onchange = (e) => { const f = e.target.files[0]; if (f) importData(f); e.target.value = ""; };
$("forget-all").onclick = () => {
  if (!confirm("Bu telefondaki tüm PHASE Cep sohbetleri, puanları ve hafıza kayıtları silinecek. Geri alınamaz (dışa aktardıysan dosyadan geri yükleyebilirsin). Silinsin mi?")) return;
  S = blank(); save(); renderAll(); $("panel").classList.add("hidden");
};
$("load-btn").onclick = startEngine;

(async function init() {
  load(); renderAll();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) { /* önemsiz */ }
  const why = await gpuOk();
  if (why) { $("unsupported-why").textContent = why; $("unsupported").classList.remove("hidden"); status("desteklenmiyor", "err"); return; }
  let cached = false;
  try { cached = await webllm.hasModelInCache(MODEL); } catch (e) { cached = false; }
  if (cached) startEngine();
  else { $("setup").classList.remove("hidden"); status("model indirilmedi"); }
})();
