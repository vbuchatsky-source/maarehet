import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const sb = createClient(window.SB_URL, window.SB_ANON);
const BUCKET = "homework-files", T = "homework_tasks";
const KIDS = { adam: "אדם", tom: "טום" };
const SUBJ = { adam: ["מתמטיקה","אנגלית","מדעים","מדמ\"ח","ספרות","הבעה","ערבית","היסטוריה","תנ\"ך","פיזיקה","גאוגרפיה","חינוך"], tom: ["חשבון","אנגלית","מדעים","שפה","תרבות יהודית-ישראלית","תנ\"ך","מולדת","הבמה שלי"] };
const DAYS = ["א׳","ב׳","ג׳","ד׳","ה׳","ו׳","שבת"];
const $ = s => document.querySelector(s);
const qp = new URLSearchParams(location.search).get("kid");
let kid = KIDS[qp] ? qp : (localStorage.getItem("hw_kid") || "adam");
let noteMode = false, justRestored = null;
let tasks = [], editing = null, attachFor = null, detailing = null;

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
const toast = m => { const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 2500); };
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
const dayDiff = s => Math.round((new Date(s + "T12:00") - new Date(todayStr() + "T12:00")) / 864e5);
function dueLabel(s) {
  const d = new Date(s + "T12:00"), n = dayDiff(s);
  let base = `יום ${DAYS[d.getDay()]} ${d.getDate()}.${d.getMonth()+1}` + (d.getFullYear() !== new Date().getFullYear() ? `.${d.getFullYear()}` : "");
  const rel = n < 0 ? ` · באיחור ${-n === 1 ? "יום" : -n + " ימים"}` : n === 0 ? " · היום" : n === 1 ? " · מחר" : "";
  return base + rel;
}
function whenLabel(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("he-IL", { day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
const sortKey = t => [t.due_date || "9999-12-31", t.created_at];
const cmp = (a, b) => { const x = sortKey(a), y = sortKey(b); return x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] < y[1] ? -1 : 1; };
// Manual order (sort_order) first; nulls (legacy) last; then the old due-date / created order.
const soVal = t => t.sort_order == null ? Infinity : t.sort_order;
const cmpOpen = (a, b) => { const x = soVal(a), y = soVal(b); return x !== y ? (x < y ? -1 : 1) : cmp(a, b); };
const openList = k => tasks.filter(t => t.kid === k && !t.deleted && !t.done).sort(cmpOpen);
const pubUrl = (p, dl) => sb.storage.from(BUCKET).getPublicUrl(p, dl ? { download: dl } : undefined).data.publicUrl;

async function load() {
  if (drag) { reloadPending = true; return; }
  const { data, error } = await sb.from(T).select("*").order("created_at");
  if (error) { $("#status").textContent = "שגיאה בטעינה: " + error.message; return; }
  tasks = data; render();
  if (detailing) {
    const t = tasks.find(x => x.id === detailing.id);
    if (t) openDetails(t); else closeDetails();
  }
  $("#status").textContent = "עודכן " + new Date().toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" });
}

function attsHtml(t) {
  return (t.attachments || []).map((a, i) => (a.type || "").startsWith("image/")
    ? `<img src="${esc(pubUrl(a.path))}" loading="lazy" data-view="${t.id}:${i}" alt="${esc(a.name)}">`
    : `<a class="doc" href="${esc(pubUrl(a.path))}" target="_blank" rel="noopener">📄 ${esc(a.name)}</a>`).join("");
}

// ---------- Folders (one per subject) ----------
const normSubj = s => String(s || "").replace(/[״”“]/g, '"').replace(/[׳’`]/g, "'").replace(/\s+/g, " ").trim() || "כללי";
const ICONS = [
  [/מדמ"?ח|מחשב|תכנות|תוכנה|פייתון|python/i, "💻"],
  [/ערבית|arab/i, "<span class='ic-ar'>ع</span>"],
  [/אנגלית|english/i, "🇺🇸"],
  [/פיזיקה|פיסיקה/, "⚛️"],
  [/כימיה/, "🧪"],
  [/ביולוגיה/, "🧬"],
  [/מדע|טכנולוגיה/, "🔭"],
  [/מתמטיקה|חשבון|גאומטריה|גיאומטריה|אלגברה/, "<span class='ic-math'>÷×<br>+−</span>"],
  [/תנ"?ך|תורה|מקרא/, "📜"],
  [/היסטוריה/, "🏛️"],
  [/גאוגרפיה|גיאוגרפיה|מולדת/, "🌍"],
  [/ספרות/, "📖"],
  [/הבעה|עברית|לשון|שפה/, "<span class='ic-he'>א</span>"],
  [/ספורט|חנ"?ג|חינוך גופני/, "⚽"],
  [/אומנות|אמנות|ציור/, "🎨"],
  [/מוזיקה|מוסיקה|גיטרה/, "🎵"],
  [/במה|תיאטרון|דרמה/, "🎭"],
  [/חנוכ|חג/, "🕎"],
  [/תרבות|מורשת|יהדות/, "🕯️"],
  [/אזרחות|חינוך/, "🍎"],
];
const iconFor = s => { if (s === "*") return "🗂️"; const n = normSubj(s); for (const [re, ic] of ICONS) if (re.test(n)) return ic; return "📁"; };
const hash = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
let selByKid = {}; try { selByKid = JSON.parse(localStorage.getItem("hw_folder") || "{}"); } catch {}
const curSel = () => selByKid[kid] || "*";
function setSel(k) { selByKid[kid] = k; localStorage.setItem("hw_folder", JSON.stringify(selByKid)); }
function folderList() {
  const recent = Date.now() - 14 * 864e5, m = new Map();
  for (const t of tasks) {
    if (t.kid !== kid || t.deleted) continue;
    if (t.done && !(t.done_at && new Date(t.done_at).getTime() > recent)) continue;
    const k = normSubj(t.subject);
    if (!m.has(k)) m.set(k, { key: k, name: t.subject || k, open: 0 });
    if (!t.done) m.get(k).open++;
  }
  const order = (SUBJ[kid] || []).map(normSubj);
  const idx = k => { const i = order.indexOf(k); return i < 0 ? 999 : i; };
  return [...m.values()].sort((a, b) => (b.open > 0) - (a.open > 0) || idx(a.key) - idx(b.key) || a.key.localeCompare(b.key, "he"));
}
function folderHtml(f, on) {
  return `<button type="button" class="folder${on ? " on" : ""}${f.open ? "" : " empty"}" role="tab" aria-selected="${on}" data-folder="${esc(f.key)}" title="${esc(f.name)}">
    <span class="ftab">${esc(f.name)}</span><span class="fic" aria-hidden="true">${iconFor(f.key)}</span>${f.open ? `<span class="badge">${f.open}</span>` : ""}</button>`;
}

// ---------- Notes ----------
function card(t) {
  const n = t.due_date ? dayDiff(t.due_date) : null;
  const cls = ["card", "note"];
  cls.push(t.by_kid ? "mine" : "c" + (hash(normSubj(t.subject)) % 4));
  if (t.done) cls.push("isdone"); else if (n !== null && n < 0) cls.push("overdue"); else if (n === 0) cls.push("today");
  if (justRestored === t.id) cls.push("pop");
  const atts = attsHtml(t);
  let acts;
  if (t.deleted) acts = `<button data-act="restore" title="שחזר">♻️</button>`;
  else acts = `<button data-act="attach" title="צרף קובץ" aria-label="צרף קובץ">📎</button><button data-act="edit" title="ערוך" aria-label="ערוך">✏️</button><button data-act="delete" title="מחק" aria-label="מחק">🗑</button>`;
  const handle = (!t.deleted && !t.done) ? `<button type="button" class="drag-handle" aria-label="גרור לשינוי סדר" title="גרור לשינוי סדר">⋮⋮</button>` : "";
  const showSubj = curSel() === "*" || t.deleted;
  const who = [t.origin || (t.by_kid ? "" : t.source), t.teacher ? "👩‍🏫 " + t.teacher : ""].filter(Boolean);
  const rot = ((hash(t.id) % 5) - 2) * 0.45;
  return `<article class="${cls.join(" ")}" data-id="${t.id}" style="--r:${rot}deg">
    <span class="tape" aria-hidden="true"></span>
    ${t.deleted ? "" : `<button class="chk tear" data-act="toggle" aria-label="תלוש את הפתק — בוצע" title="תלוש — בוצע!"><span class="box"></span><small>תלוש</small></button>`}
    <div class="body">
      <div class="body-tap" data-act="details" role="button" tabindex="0" aria-label="פרטים על ${esc(t.subject)}">
        ${showSubj || t.by_kid ? `<div class="ntop">${showSubj ? `<span class="subj"><span class="sic">${iconFor(t.subject)}</span> ${esc(t.subject)}</span>` : ""}${t.by_kid ? `<span class="mine-tag">✍️ שלי</span>` : ""}</div>` : ""}
        <div class="desc">${esc(t.description || t.subject)}</div>
        ${t.due_date ? `<div class="due">📅 מועד אחרון: ${esc(dueLabel(t.due_date))}</div>` : ""}
        ${who.length ? `<div class="meta">${who.map(w => `<span class="chip">${esc(w)}</span>`).join("")}</div>` : ""}
        <div class="hint">פרטים ›</div>
      </div>
      ${atts ? `<div class="atts">${atts}</div>` : ""}
    </div><div class="acts">${acts}</div>${handle}</article>`;
}
function trayNote(t) {
  const rot = ((hash(t.id) % 7) - 3) * 1.6;
  return `<div class="card crumple${t.by_kid ? " mine" : ""}" data-id="${t.id}" style="--r:${rot}deg">
    <button type="button" class="tray-note" data-act="untear" title="החזר לתיקייה">
      <span class="tn-subj">${esc(t.subject)}</span><span class="tn-desc">${esc(t.description || "")}</span><span class="tn-ok">✓</span></button>
    <button type="button" class="tn-info" data-act="details" aria-label="פרטים">ⓘ</button></div>`;
}

function kv(label, value, cls) {
  if (value == null || value === "") return "";
  return `<div class="item"><dt>${esc(label)}</dt><dd${cls ? ` class="${cls}"` : ""}>${value}</dd></div>`;
}

function openDetails(t) {
  detailing = t;
  $("#dTitle").textContent = t.subject || "פרטי משימה";
  const src = [t.source, t.origin].filter(Boolean).join(" · ");
  const due = t.due_date ? esc("📅 " + dueLabel(t.due_date)) : `<span class="muted">לא צוין תאריך הגשה</span>`;
  const atts = attsHtml(t);
  $("#dBody").innerHTML = `<dl class="kv">
    ${kv("תיאור", t.description ? esc(t.description) : "")}
    ${kv("פרטים", t.details ? esc(t.details) : "")}
    ${kv("ילד", esc(KIDS[t.kid] || t.kid))}
    ${kv("סוג", t.by_kid ? "✍️ פתק שלי (נוסף על ידי הילד)" : "")}
    ${kv("מקור", esc(src))}
    ${kv("מורה", t.teacher ? esc(t.teacher) : "")}
    ${kv("פורסם", t.posted_at ? esc(whenLabel(t.posted_at)) : "")}
    <div class="item"><dt>תאריך הגשה</dt><dd>${due}</dd></div>
    ${kv("נוסף לאפליקציה", t.created_at ? esc(whenLabel(t.created_at)) : "")}
    ${atts ? `<div class="item"><dt>קבצים מצורפים</dt><dd><div class="atts">${atts}</div></dd></div>` : ""}
  </dl>`;
  $("#detail").classList.remove("hidden");
  $("#dClose").focus();
}
function closeDetails() { detailing = null; $("#detail").classList.add("hidden"); }

function render() {
  document.querySelectorAll(".kids button").forEach(b => b.classList.toggle("on", b.dataset.kid === kid));
  for (const k of Object.keys(KIDS)) {
    const c = tasks.filter(t => t.kid === k && !t.deleted && !t.done).length;
    $("#cnt-" + k).textContent = c || "";
  }
  $("#hello").textContent = `שלום ${KIDS[kid]}! 💛`;
  const mine = tasks.filter(t => t.kid === kid);
  const folders = folderList();
  let sel = curSel();
  if (sel !== "*" && !folders.some(f => f.key === sel)) { sel = "*"; }
  const all = { key: "*", name: "הכל", open: openList(kid).length };
  $("#folders").innerHTML = [all, ...folders].map(f => folderHtml(f, f.key === sel)).join("");
  const selF = sel === "*" ? all : folders.find(f => f.key === sel);
  $("#ofTab").innerHTML = `<span class="sic">${iconFor(sel)}</span> ${esc(selF.name)}`;
  $("#paperTitle").textContent = sel === "*" ? "שיעורי בית — הכל" : `שיעורי בית — ${selF.name}`;
  const open = openList(kid).filter(t => sel === "*" || normSubj(t.subject) === sel);
  const done = mine.filter(t => !t.deleted && t.done).sort((a, b) => (b.done_at || "") < (a.done_at || "") ? -1 : 1);
  const del = mine.filter(t => t.deleted).sort((a, b) => (b.deleted_at || "") < (a.deleted_at || "") ? -1 : 1);
  $("#open").innerHTML = open.length ? open.map(card).join("") : `<div class="empty">🎉 אין משימות פתוחות${sel === "*" ? ` ל${KIDS[kid]}` : " בתיקייה הזו"}</div>`;
  const TRAY_MAX = 24;
  $("#done").innerHTML = done.length ? done.slice(0, TRAY_MAX).map(trayNote).join("") + (done.length > TRAY_MAX ? `<div class="tray-more">ועוד ${done.length - TRAY_MAX} פתקים…</div>` : "") : `<div class="empty small">עוד אין פתקים תלושים</div>`;
  $("#del").innerHTML = del.map(card).join("") || `<div class="empty">אין</div>`;
  $("#doneCnt").textContent = done.length ? `(${done.length})` : ""; $("#delCnt").textContent = `(${del.length})`;
  $("#subjects").innerHTML = [...new Set([...SUBJ[kid], ...mine.map(t => t.subject)])].map(s => `<option value="${esc(s)}">`).join("");
  document.title = `שיעורי בית — ${KIDS[kid]}`;
  justRestored = null;
}

// Tear-off animation: the note peels off and flies into the "נעשה!" tray.
async function tear(t, el) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (el && !reduce && el.animate) {
    const r = el.getBoundingClientRect(), tr = $("#done").getBoundingClientRect();
    const ghost = el.cloneNode(true); ghost.classList.add("ghost"); ghost.classList.remove("pop");
    Object.assign(ghost.style, { position: "fixed", left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px", margin: "0", zIndex: 60, pointerEvents: "none" });
    document.body.appendChild(ghost); el.style.visibility = "hidden";
    const tx = (tr.left + tr.width / 2) - (r.left + r.width / 2);
    const targetY = tr.top > innerHeight - 40 ? innerHeight + 60 : tr.top + Math.min(tr.height, 160) / 2;
    const ty = targetY - (r.top + r.height / 2);
    const a = ghost.animate([
      { transform: "translate(0,0) rotate(0deg) scale(1)", transformOrigin: "100% 0", offset: 0 },
      { transform: "translate(0,-14px) rotate(-7deg) scale(1.02)", transformOrigin: "100% 0", offset: .22 },
      { transform: `translate(${tx * .45}px,${ty * .45 - 90}px) rotate(12deg) scale(.72)`, offset: .58 },
      { transform: `translate(${tx}px,${ty}px) rotate(32deg) scale(.28)`, opacity: .55, offset: 1 }
    ], { duration: 820, easing: "cubic-bezier(.45,.05,.55,.95)" });
    await a.finished.catch(() => {}); ghost.remove();
    const tray = document.querySelector(".tray"); tray.classList.remove("got"); void tray.offsetWidth; tray.classList.add("got");
  }
  await update(t.id, { done: true, done_at: new Date().toISOString() }, "נתלש! כל הכבוד ✓", "תלישת פתק");
}

function openForm(t, asNote) {
  editing = t || null; noteMode = t ? !!t.by_kid : !!asNote;
  const f = $("#form"); f.reset();
  $("#fTitle").textContent = t ? (t.by_kid ? "עריכת הפתק שלי" : "עריכת משימה") : noteMode ? `✍️ פתק חדש של ${KIDS[kid]}` : `משימה חדשה ל${KIDS[kid]}`;
  $("#form").classList.toggle("note-mode", noteMode);
  $("#fMore").open = !noteMode || !!(t && (t.details));
  if (t) {
    f.subject.value = t.subject;
    f.description.value = t.description;
    f.details.value = t.details || "";
    f.due_date.value = t.due_date || "";
  } else if (curSel() !== "*") {
    const fo = folderList().find(x => x.key === curSel()); if (fo) f.subject.value = fo.name;
  }
  $("#modal").classList.remove("hidden"); setTimeout(() => (f.subject.value ? f.description : f.subject).focus(), 50);
}
function closeForm() { $("#modal").classList.add("hidden"); }
$("#fCancel").onclick = closeForm;
$("#modal").onclick = e => { if (e.target.id === "modal") closeForm(); };
$("#dClose").onclick = closeDetails;
$("#detail").onclick = e => { if (e.target.id === "detail") closeDetails(); };
$("#form").onsubmit = async e => {
  e.preventDefault(); const f = e.target, files = [...f.files.files];
  const row = {
    subject: f.subject.value.trim(),
    description: f.description.value.trim(),
    details: f.details.value.trim() || null,
    due_date: f.due_date.value || null
  };
  if (!row.subject) return;
  closeForm();
  if (editing) { await update(editing.id, row, "נשמר", "עריכה"); await uploadFiles(editing, files); return; }
  const ins = { ...row, kid, source: noteMode ? "פתק אישי" : "ידני", by_kid: noteMode };
  const { data, error } = await sb.from(T).insert(ins).select().single();
  if (error) return toast("שגיאה: " + error.message);
  pushUndo({ label: noteMode ? "הוספת פתק" : "הוספת משימה", ops: [{ type: "update", id: data.id, patch: { deleted: true, deleted_at: new Date().toISOString() } }] });
  tasks.push(data); justRestored = data.id; render(); toast(noteMode ? "הפתק נוסף ✍️" : "נוסף ✓"); await uploadFiles(data, files);
};
$("#addBtn").onclick = () => openForm(null, true);
$("#addTaskBtn").onclick = () => openForm(null, false);
document.querySelectorAll(".kids button").forEach(b => b.onclick = () => { kid = b.dataset.kid; localStorage.setItem("hw_kid", kid); history.replaceState(null, "", "?kid=" + kid); render(); });
$("#attachInput").onchange = async e => { const files = [...e.target.files]; e.target.value = ""; if (attachFor) await uploadFiles(attachFor, files); };

document.body.addEventListener("click", e => {
  const fo = e.target.closest("[data-folder]");
  if (fo) { setSel(fo.dataset.folder); render(); const on = $("#folders .folder.on"); on?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" }); return; }
  const v = e.target.closest("[data-view]");
  if (v) { const [id, i] = v.dataset.view.split(":"); const a = tasks.find(t => t.id === id).attachments[+i];
    $("#vImg").src = pubUrl(a.path); $("#vDl").href = pubUrl(a.path, a.name); $("#viewer").classList.remove("hidden"); return; }
  const b = e.target.closest("[data-act]"); if (!b) return;
  const el = b.closest(".card"); if (!el) return;
  const t = tasks.find(x => x.id === el.dataset.id); if (!t) return; const now = new Date().toISOString();
  switch (b.dataset.act) {
    case "toggle": return t.done ? update(t.id, { done: false, done_at: null }, "הוחזר לרשימה", "סימון כלא בוצע") : tear(t, el);
    case "untear": justRestored = t.id; return update(t.id, { done: false, done_at: null }, "הפתק חזר לתיקייה ↩", "החזרת פתק");
    case "delete": return update(t.id, { deleted: true, deleted_at: now }, "הועבר לנמחקו", "מחיקה");
    case "restore": return update(t.id, { deleted: false, deleted_at: null }, "שוחזר ♻️", "שחזור");
    case "edit": return openForm(t);
    case "attach": attachFor = t; return $("#attachInput").click();
    case "details": return openDetails(t);
  }
});
document.body.addEventListener("keydown", e => {
  if (e.key !== "Enter" && e.key !== " ") return;
  const b = e.target.closest("[data-act=details]"); if (!b || b.tagName === "BUTTON") return;
  e.preventDefault();
  const t = tasks.find(x => x.id === b.closest(".card").dataset.id);
  if (t) openDetails(t);
});
document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  if (!$("#viewer").classList.contains("hidden")) return $("#viewer").classList.add("hidden");
  if (!$("#modal").classList.contains("hidden")) return closeForm();
  if (!$("#detail").classList.contains("hidden")) return closeDetails();
});
$("#vClose").onclick = () => $("#viewer").classList.add("hidden");
$("#viewer").onclick = e => { if (e.target.id === "viewer") $("#viewer").classList.add("hidden"); };

async function update(id, patch, msg, undoLabel) {
  const t = tasks.find(x => x.id === id);
  let prevRow = null;
  if (undoLabel) {
    prevRow = pick(t, Object.keys(patch));
    try { const { data } = await sb.from(T).select("*").eq("id", id).single(); if (data) prevRow = pick(data, Object.keys(patch)); } catch {}
  }
  Object.assign(t, patch); render();
  if (detailing && detailing.id === id) openDetails(t);
  const { error } = await sb.from(T).update(patch).eq("id", id);
  if (error) { toast("שגיאה בשמירה: " + error.message); return load(); }
  if (undoLabel) pushUndo({ label: undoLabel, ops: [{ type: "update", id, patch: prevRow }] });
  if (msg) toast(msg);
}

async function shrink(file) {
  if (!file.type.startsWith("image/") || file.size < 1.5e6 || file.type === "image/gif") return file;
  try {
    const bmp = await createImageBitmap(file); const s = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = bmp.width * s; c.height = bmp.height * s;
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.85));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch { return file; }
}

async function uploadFiles(task, files) {
  if (!files?.length) return;
  toast("מעלה קבצים…");
  const add = [];
  for (let f of files) {
    f = await shrink(f);
    const ext = (f.name.match(/\.[A-Za-z0-9]{1,6}$/) || [""])[0].toLowerCase();
    const path = `${task.kid}/${task.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
    const { error } = await sb.storage.from(BUCKET).upload(path, f, { contentType: f.type || "application/octet-stream" });
    if (error) { toast("העלאה נכשלה: " + error.message); continue; }
    add.push({ name: f.name, path, type: f.type || "", size: f.size, added_at: new Date().toISOString() });
  }
  if (add.length) {
    const { data } = await sb.from(T).select("attachments").eq("id", task.id).single();
    await update(task.id, { attachments: [...(data?.attachments || task.attachments || []), ...add] }, `צורפו ${add.length} קבצים`);
  }
}

// ---------- Undo (session-only stack; each undo is saved to Supabase) ----------
const undoStack = [];
const pick = (o, keys) => Object.fromEntries(keys.filter(k => k in (o || {})).map(k => [k, o[k]]));
function pushUndo(entry) { undoStack.push(entry); if (undoStack.length > 50) undoStack.shift(); syncUndoBtn(); }
function syncUndoBtn() {
  const b = $("#undoBtn"); if (!b) return;
  b.disabled = undoStack.length === 0;
  b.title = undoStack.length ? `בטל: ${undoStack[undoStack.length - 1].label} (Ctrl+Z)` : "אין פעולה לביטול";
}
let undoing = false;
async function undo() {
  if (undoing) return;
  if (!undoStack.length) return toast("אין פעולה לביטול");
  undoing = true;
  const entry = undoStack.pop(); syncUndoBtn();
  let failed = null;
  for (const op of entry.ops) {
    const { error } = await sb.from(T).update(op.patch).eq("id", op.id);
    if (error) { failed = error; break; }
    const t = tasks.find(x => x.id === op.id); if (t) Object.assign(t, op.patch);
  }
  undoing = false;
  if (failed) { undoStack.push(entry); syncUndoBtn(); return toast("הביטול נכשל: " + failed.message); }
  render();
  if (detailing) { const t = tasks.find(x => x.id === detailing.id); if (t && !t.deleted) openDetails(t); else closeDetails(); }
  toast("בוטל: " + entry.label);
  load();
}
$("#undoBtn").onclick = () => undo();
document.addEventListener("keydown", e => {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
  if (e.code !== "KeyZ" && e.key !== "z" && e.key !== "Z" && e.key !== "ז") return;
  const el = e.target, typing = el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !["checkbox","radio","button","file"].includes(el.type)) || el.isContentEditable);
  if (typing && !$("#modal").classList.contains("hidden")) return; // native text undo inside the form
  e.preventDefault(); undo();
});

// ---------- Drag to reorder (open list, via the ⋮⋮ handle; mouse + touch) ----------
let drag = null, reloadPending = false;
const openBox = $("#open");
function autoScroll() {
  if (!drag) return;
  const hdr = document.querySelector("header").getBoundingClientRect().bottom, edge = 70;
  let dy = 0;
  if (drag.y < hdr + edge) dy = -Math.ceil((hdr + edge - drag.y) / 5);
  else if (drag.y > innerHeight - edge) dy = Math.ceil((drag.y - (innerHeight - edge)) / 5);
  if (dy) { window.scrollBy(0, dy); reorderAtPointer(); positionDragged(); }
  drag.raf = requestAnimationFrame(autoScroll);
}
function positionDragged() {
  const c = drag.card;
  c.style.transform = "none";
  const top = c.getBoundingClientRect().top;
  c.style.transform = `translateY(${drag.y - drag.grabDY - top}px)`;
}
function reorderAtPointer() {
  const c = drag.card;
  const others = [...openBox.querySelectorAll(".card")].filter(x => x !== c);
  let next = null;
  for (const o of others) { const r = o.getBoundingClientRect(); if (drag.y < r.top + r.height / 2) { next = o; break; } }
  if (next) { if (c.nextElementSibling !== next) openBox.insertBefore(c, next); }
  else if (openBox.lastElementChild !== c) openBox.appendChild(c);
}
openBox.addEventListener("pointerdown", e => {
  const h = e.target.closest(".drag-handle"); if (!h || drag) return;
  if (e.pointerType === "mouse" && e.button !== 0) return;
  const card = h.closest(".card"); if (!card) return;
  e.preventDefault();
  const r = card.getBoundingClientRect();
  drag = { card, handle: h, pointerId: e.pointerId, y: e.clientY, grabDY: e.clientY - r.top, kid,
    before: [...openBox.querySelectorAll(".card")].map(x => x.dataset.id), raf: 0 };
  card.classList.add("dragging"); document.body.classList.add("is-dragging");
  drag.raf = requestAnimationFrame(autoScroll);
});
window.addEventListener("pointermove", e => {
  if (!drag || e.pointerId !== drag.pointerId) return;
  e.preventDefault();
  drag.y = e.clientY; reorderAtPointer(); positionDragged();
});
async function endDrag(e, cancelled) {
  if (!drag || (e && e.pointerId !== drag.pointerId)) return;
  const d = drag; drag = null;
  cancelAnimationFrame(d.raf);
  d.card.classList.remove("dragging"); d.card.style.transform = ""; document.body.classList.remove("is-dragging");
  const after = [...openBox.querySelectorAll(".card")].map(x => x.dataset.id);
  if (d.kid !== kid) cancelled = true;
  if (cancelled || after.join() === d.before.join()) { render(); if (reloadPending) { reloadPending = false; load(); } return; }
  await saveOrder(d.before, after);
  if (reloadPending) { reloadPending = false; load(); }
}
window.addEventListener("pointerup", e => endDrag(e, false));
window.addEventListener("blur", () => endDrag(null, true));
window.addEventListener("pointercancel", e => endDrag(e, true));

// Permute the open cards' existing sort_order values into the new visual order,
// so done/deleted items keep their positions and nothing else shifts.
async function saveOrder(before, after) {
  const list = after.map(id => tasks.find(t => t.id === id)).filter(Boolean);
  const vals = before.map(id => tasks.find(t => t.id === id)).filter(Boolean).map(soVal).sort((a, b) => a - b);
  let prev = -Infinity;
  const assigned = list.map((t, i) => { let v = vals[i]; if (!isFinite(v) || v <= prev) v = isFinite(prev) ? prev + 10 : (i + 1) * 10; prev = v; return v; });
  const changes = [], undoOps = [];
  list.forEach((t, i) => {
    if (t.sort_order !== assigned[i]) { undoOps.push({ type: "update", id: t.id, patch: { sort_order: t.sort_order } }); changes.push({ id: t.id, sort_order: assigned[i] }); t.sort_order = assigned[i]; }
  });
  render();
  if (!changes.length) return;
  const res = await Promise.all(changes.map(c => sb.from(T).update({ sort_order: c.sort_order }).eq("id", c.id)));
  const err = res.find(r => r.error);
  if (err) { toast("שגיאה בשמירת הסדר: " + err.error.message); return load(); }
  pushUndo({ label: "שינוי סדר", ops: undoOps });
  toast("הסדר נשמר ✓");
}

sb.channel("hw").on("postgres_changes", { event: "*", schema: "public", table: T }, () => { clearTimeout(window._rl); window._rl = setTimeout(load, 300); }).subscribe();
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
render(); load();
