import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const sb = createClient(window.SB_URL, window.SB_ANON);
const BUCKET = "homework-files", T = "homework_tasks";
const KIDS = { adam: "אדם", tom: "טום" };
const SUBJ = { adam: ["מתמטיקה","אנגלית","מדעים","מדמ\"ח","ספרות","הבעה","ערבית","היסטוריה","תנ\"ך","פיזיקה","גאוגרפיה","חינוך"], tom: ["חשבון","אנגלית","מדעים","שפה","תרבות יהודית-ישראלית","תנ\"ך","מולדת","הבמה שלי"] };
const DAYS = ["א׳","ב׳","ג׳","ד׳","ה׳","ו׳","שבת"];
const $ = s => document.querySelector(s);
const qp = new URLSearchParams(location.search).get("kid");
let kid = KIDS[qp] ? qp : (localStorage.getItem("hw_kid") || "adam");
let tasks = [], editing = null, attachFor = null, detailing = null;

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
const toast = m => { const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 2500); };
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
const dayDiff = s => Math.round((new Date(s + "T12:00") - new Date(todayStr() + "T12:00")) / 864e5);
function dueLabel(s) {
  const d = new Date(s + "T12:00"), n = dayDiff(s);
  let base = `יום ${DAYS[d.getDay()]} ${d.getDate()}.${d.getMonth()+1}` + (d.getFullYear() !== new Date().getFullYear() ? `.${d.getFullYear()}` : "");
  const rel = n < 0 ? ` · באיחור ${-n === 1 ? "יום" : -n + " ימים"}` : n === 0 ? " · היום" : n === 1 ? " · מחר" : "";
  return "📅 " + base + rel;
}
function whenLabel(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("he-IL", { day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
const sortKey = t => [t.due_date || "9999-12-31", t.created_at];
const cmp = (a, b) => { const x = sortKey(a), y = sortKey(b); return x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] < y[1] ? -1 : 1; };
const pubUrl = (p, dl) => sb.storage.from(BUCKET).getPublicUrl(p, dl ? { download: dl } : undefined).data.publicUrl;

async function load() {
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

function card(t) {
  const n = t.due_date ? dayDiff(t.due_date) : null;
  const cls = ["card"]; if (t.done) cls.push("isdone"); else if (n !== null && n < 0) cls.push("overdue"); else if (n === 0) cls.push("today");
  const atts = attsHtml(t);
  let acts;
  if (t.deleted) acts = `<button data-act="restore" title="שחזר">♻️</button>`;
  else acts = `<button data-act="attach" title="צרף קובץ">📎</button><button data-act="edit" title="ערוך">✏️</button><button data-act="delete" title="מחק">🗑</button>`;
  return `<div class="${cls.join(" ")}" data-id="${t.id}">
    ${t.deleted ? "" : `<button class="chk" data-act="toggle" aria-label="בוצע">${t.done ? "✓" : ""}</button>`}
    <div class="body">
      <div class="body-tap" data-act="details" role="button" tabindex="0" aria-label="פרטים על ${esc(t.subject)}">
        <div class="subj">${esc(t.subject)}</div>${t.description ? `<div class="desc">${esc(t.description)}</div>` : ""}
        <div class="meta">${t.due_date ? `<span class="chip due">${dueLabel(t.due_date)}</span>` : ""}<span class="chip">${esc(t.source)}</span>${t.done && t.done_at ? `<span class="chip">בוצע ${new Date(t.done_at).toLocaleDateString("he-IL")}</span>` : ""}</div>
        <div class="hint">פרטים ›</div>
      </div>
      ${atts ? `<div class="atts">${atts}</div>` : ""}
    </div><div class="acts">${acts}</div></div>`;
}

function kv(label, value, cls) {
  if (value == null || value === "") return "";
  return `<div class="item"><dt>${esc(label)}</dt><dd${cls ? ` class="${cls}"` : ""}>${value}</dd></div>`;
}

function openDetails(t) {
  detailing = t;
  $("#dTitle").textContent = t.subject || "פרטי משימה";
  const src = [t.source, t.origin].filter(Boolean).join(" · ");
  const due = t.due_date ? esc(dueLabel(t.due_date)) : `<span class="muted">לא צוין תאריך הגשה</span>`;
  const atts = attsHtml(t);
  $("#dBody").innerHTML = `<dl class="kv">
    ${kv("תיאור", t.description ? esc(t.description) : "")}
    ${kv("פרטים", t.details ? esc(t.details) : "")}
    ${kv("ילד", esc(KIDS[t.kid] || t.kid))}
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
  const mine = tasks.filter(t => t.kid === kid);
  const open = mine.filter(t => !t.deleted && !t.done).sort(cmp);
  const done = mine.filter(t => !t.deleted && t.done).sort((a, b) => (b.done_at || "") < (a.done_at || "") ? -1 : 1);
  const del = mine.filter(t => t.deleted).sort((a, b) => (b.deleted_at || "") < (a.deleted_at || "") ? -1 : 1);
  $("#open").innerHTML = open.length ? open.map(card).join("") : `<div class="empty">🎉 אין משימות פתוחות ל${KIDS[kid]}</div>`;
  $("#done").innerHTML = done.map(card).join("") || `<div class="empty">אין</div>`;
  $("#del").innerHTML = del.map(card).join("") || `<div class="empty">אין</div>`;
  $("#doneCnt").textContent = `(${done.length})`; $("#delCnt").textContent = `(${del.length})`;
  $("#subjects").innerHTML = [...new Set([...SUBJ[kid], ...mine.map(t => t.subject)])].map(s => `<option value="${esc(s)}">`).join("");
  document.title = `שיעורי בית — ${KIDS[kid]}`;
}

async function update(id, patch, msg) {
  const t = tasks.find(x => x.id === id); Object.assign(t, patch); render();
  if (detailing && detailing.id === id) openDetails(t);
  const { error } = await sb.from(T).update(patch).eq("id", id);
  if (error) { toast("שגיאה בשמירה: " + error.message); return load(); }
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

function openForm(t) {
  editing = t || null; const f = $("#form"); f.reset();
  $("#fTitle").textContent = t ? "עריכת משימה" : `משימה חדשה ל${KIDS[kid]}`;
  if (t) {
    f.subject.value = t.subject;
    f.description.value = t.description;
    f.details.value = t.details || "";
    f.due_date.value = t.due_date || "";
  }
  $("#modal").classList.remove("hidden"); setTimeout(() => f.subject.focus(), 50);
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
  if (editing) { await update(editing.id, row, "נשמר"); await uploadFiles(editing, files); return; }
  const { data, error } = await sb.from(T).insert({ ...row, kid, source: "ידני" }).select().single();
  if (error) return toast("שגיאה: " + error.message);
  tasks.push(data); render(); toast("נוסף ✓"); await uploadFiles(data, files);
};
$("#addBtn").onclick = () => openForm();
document.querySelectorAll(".kids button").forEach(b => b.onclick = () => { kid = b.dataset.kid; localStorage.setItem("hw_kid", kid); history.replaceState(null, "", "?kid=" + kid); render(); });
$("#attachInput").onchange = async e => { const files = [...e.target.files]; e.target.value = ""; if (attachFor) await uploadFiles(attachFor, files); };

document.body.addEventListener("click", e => {
  const v = e.target.closest("[data-view]");
  if (v) { const [id, i] = v.dataset.view.split(":"); const a = tasks.find(t => t.id === id).attachments[+i];
    $("#vImg").src = pubUrl(a.path); $("#vDl").href = pubUrl(a.path, a.name); $("#viewer").classList.remove("hidden"); return; }
  const b = e.target.closest("[data-act]"); if (!b) return;
  const t = tasks.find(x => x.id === b.closest(".card").dataset.id); const now = new Date().toISOString();
  switch (b.dataset.act) {
    case "toggle": return update(t.id, { done: !t.done, done_at: t.done ? null : now }, t.done ? "הוחזר לרשימה" : "כל הכבוד! ✓");
    case "delete": return update(t.id, { deleted: true, deleted_at: now }, "הועבר לנמחקו");
    case "restore": return update(t.id, { deleted: false, deleted_at: null }, "שוחזר ♻️");
    case "edit": return openForm(t);
    case "attach": attachFor = t; return $("#attachInput").click();
    case "details": return openDetails(t);
  }
});
document.body.addEventListener("keydown", e => {
  if (e.key !== "Enter" && e.key !== " ") return;
  const b = e.target.closest("[data-act=details]"); if (!b) return;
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

sb.channel("hw").on("postgres_changes", { event: "*", schema: "public", table: T }, () => { clearTimeout(window._rl); window._rl = setTimeout(load, 300); }).subscribe();
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
render(); load();
