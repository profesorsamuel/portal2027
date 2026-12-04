
/* ============ CONFIGURACIÓN DE SUPABASE ============ */
const SUPABASE_URL = "https://luewrpzgetqslxqmdcxv.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx1ZXdycHpnZXRxc2x4cW1kY3h2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU1NTgzMjEsImV4cCI6MjEwMTEzNDMyMX0.iEgtUxbCZXKJYfIu1DCmrTjyD5yn_leIgc22KF8cKxQ";
const TABLE = "confirmaciones_docentes";
const REFRESH_MS = 15000;
/* ================================================== */

const GROUPS = [
  {titulo: "1. Profesores de Premedia", items: [
    {n:"Leticia de Palacios", m:"Español – 7.º A"},
    {n:"Erika Pimentel", m:"Familia y Desarrollo – 7.º B"},
    {n:"Ronald González", m:"Música – 7.º C"},
    {n:"Juana Brown", m:"Matemática – 8.º A"},
    {n:"Leonela Rivera", m:"Matemática – 8.º B"},
    {n:"Nairobys Sáenz", m:"Ciencias Naturales – 8.º C"},
    {n:"Miriam Valencia", m:"Expresión Artística – 9.º A"},
    {n:"Wendy Harren", m:"Inglés – 9.º B"},
    {n:"Samuel Ortega", m:"Ciencias Naturales – 9.º C"},
    {n:"Alexis del Mar", m:"Agropecuaria"},
    {n:"Nitzi Williams", m:"Orientación"},
    {n:"Yadira de Gracia", m:"Español"},
    {n:"Encelma Álvarez", m:"Religión y Música"},
    {n:"Faustina Rodríguez", m:"Geografía"},
    {n:"Gillian Barría", m:"Educación Física"},
    {n:"Yetzagelis Batista", m:"Educación Especial"},
    {n:"Ayllen Nieto", m:"Inglés y Religión"}
  ]},
  {titulo: "2. Docentes de Preescolar y Primaria", items: [
    {n:"Lesbia Muñoz"},{n:"Milvia Ortega"},{n:"Albertina Ortiz"},{n:"Ángela Hall"},{n:"Tilsa Garibaldi"},
    {n:"Heidi De León"},{n:"Zulma Becerra"},{n:"Ananías Benítes"},{n:"Telma Grenald"},{n:"Ana Grenard"},
    {n:"Carmen Gaitán"},{n:"Betzaida Rodríguez"},{n:"Jenifer Dean"},{n:"Telma Escobar"},{n:"Angélica Jiménez"},
    {n:"Rosa Perea"},{n:"Anabelis Gallardo"},{n:"Geraldine Magallón"},{n:"Yessenia Clark"},{n:"Elaisa Jaramillo"},
    {n:"Viodelka Goitía"},{n:"Alejandrina Salazar"}
  ]},
  {titulo: "3. Docentes de materias especiales", items: [
    {n:"Claribel Camargo", m:"Educación Especial"},
    {n:"Danisue Valdés", m:"Inglés"},
    {n:"Laura Rodríguez", m:"Inglés"},
    {n:"Patricia Reyes", m:"Inglés"},
    {n:"Arline Henry", m:"Inglés"},
    {n:"Yitzuri Vargas", m:"Inglés"},
    {n:"Magalis Rodríguez", m:"Educación Especial"},
    {n:"Berta Barreno", m:"Familia y Desarrollo"},
    {n:"Beto Correa", m:"Educación Física"},
    {n:"Isaura Góndolo", m:"Educación Física"},
    {n:"Doris Andrión", m:"Informática"}
  ]},
  {titulo: "4. Dirección y apoyo", items: [
    {n:"Teresa Atencio (Directora)", m:"Directora"},
    {n:"Nelia Velásquez (Psicóloga)", m:"Psicóloga"},
    {n:"Yisel Mariscal (Psicóloga)", m:"Psicóloga"}
  ]}
];
GROUPS.forEach(g => g.items.sort((a, b) => a.n.localeCompare(b.n, "es", {sensitivity: "base"})));
const names = GROUPS.flatMap(g => g.items.map(p => p.n));
const info = {};
GROUPS.forEach((g, gi) => g.items.forEach(p => info[p.n] = {nivel: g.titulo.replace(/^\d+\.\s*/, ""), materia: p.m || "", gi}));

const configured = !SUPABASE_URL.includes("TU-PROYECTO") && !SUPABASE_ANON_KEY.startsWith("TU_");
const HEADERS = {apikey: SUPABASE_ANON_KEY, Authorization: "Bearer " + SUPABASE_ANON_KEY, "Content-Type": "application/json"};
const $ = id => document.getElementById(id);

let data = {};          // nombre -> {a, b, t}
let openName = null;    // docente con el formulario abierto
let draft = {a: "", b: ""};
let msg = {text: "", cls: ""};
let filter = "all", query = "", saving = false;
const openGroups = new Set();   // secciones abiertas (todas empiezan cerradas)

try { openName = localStorage.getItem("jiral_nombre"); if (!names.includes(openName)) openName = null; } catch (e) { openName = null; }

/* ---------- Supabase ---------- */
async function load() {
  if (!configured) return;
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${TABLE}?select=nombre,acto_3_nov,desfile_colon,updated_at&limit=1000`, {headers: HEADERS});
  if (!r.ok) throw new Error(await r.text());
  const rows = await r.json(), fresh = {};
  rows.forEach(x => { if (names.includes(x.nombre)) fresh[x.nombre] = {a: x.acto_3_nov, b: x.desfile_colon, t: x.updated_at}; });
  data = fresh;
}

async function save(n, a, b) {
  if (!configured) throw new Error("Falta configurar Supabase: pegue SUPABASE_URL y SUPABASE_ANON_KEY al inicio del script.");
  const row = {nombre: n, acto_3_nov: a, desfile_colon: b, updated_at: new Date().toISOString()};
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${TABLE}?on_conflict=nombre`, {
    method: "POST",
    headers: {...HEADERS, Prefer: "resolution=merge-duplicates,return=minimal"},
    body: JSON.stringify(row)
  });
  if (!r.ok) throw new Error(await r.text());
  await load();   // confirma que quedó guardado leyendo de la base de datos
  if (!data[n] || data[n].a !== a || data[n].b !== b) throw new Error("No se confirmó el guardado en la base de datos (revise las políticas de la tabla).");
}

async function refresh(manual) {
  try {
    await load();
    if (configured) showBanner("", "");
    if (!saving) render();
  } catch (e) {
    showBanner("err", "No se pudieron cargar los resultados. Revise la URL/clave de Supabase y las políticas de la tabla. Detalle: " + String(e.message).slice(0, 200));
  }
}

function showBanner(kind, text) {
  const b = $("banner"); b.innerHTML = "";
  if (!text) return;
  const d = document.createElement("div"); d.className = "banner " + kind; d.textContent = text; b.append(d);
}

/* ---------- Interfaz ---------- */
function chip(label, v) {
  const s = document.createElement("span");
  s.className = "chip " + (v === "Sí" ? "yes" : v === "No" ? "no" : "none");
  s.textContent = label + ": " + (v || "Sin responder");
  return s;
}

function numBox(cls, n, label) {
  const d = document.createElement("div"); d.className = "num " + cls;
  const b = document.createElement("b"); b.textContent = n;
  const s = document.createElement("span"); s.textContent = label;
  d.append(b, s); return d;
}

function summary() {
  [["a", "sumA"], ["b", "sumB"]].forEach(([k, id]) => {
    const yes = names.filter(n => data[n]?.[k] === "Sí").length;
    const no = names.filter(n => data[n]?.[k] === "No").length;
    const box = $(id); box.innerHTML = "";
    box.append(numBox("yes", yes, "Sí asisten"), numBox("no", no, "No asisten"), numBox("none", names.length - yes - no, "Sin responder"));
  });
  const done = names.filter(n => data[n]).length;
  $("bar").style.width = Math.round(done / names.length * 100) + "%";
  $("progressTxt").textContent = done + " de " + names.length + " han respondido";
}

function radios(group, label, key) {
  const f = document.createElement("fieldset"); f.className = key === "a" ? "fa" : "fb";
  const lg = document.createElement("legend"); lg.textContent = label; f.append(lg);
  ["Sí", "No"].forEach(v => {
    const l = document.createElement("label"); l.className = v === "Sí" ? "yes" : "no";
    const i = document.createElement("input");
    i.type = "radio"; i.name = group; i.value = v; i.checked = draft[key] === v;
    i.onchange = () => { draft[key] = v; };
    l.append(i, document.createTextNode(v)); f.append(l);
  });
  return f;
}

function buildForm(n) {
  const form = document.createElement("div"); form.className = "form";
  form.append(radios("a", "Acto cívico · 3 de noviembre", "a"), radios("b", "Desfile en Colón", "b"));

  const row = document.createElement("div"); row.className = "toolbar"; row.style.margin = "0";
  const ok = document.createElement("button"); ok.className = "save"; ok.textContent = "Guardar mi confirmación";
  ok.onclick = async () => {
    if (!draft.a || !draft.b) { msg = {text: "Responda las dos actividades antes de guardar.", cls: "bad"}; render(); return; }
    saving = true; ok.disabled = true; ok.textContent = "Guardando…";
    try {
      await save(n, draft.a, draft.b);
      try { localStorage.setItem("jiral_nombre", n); } catch (e) {}
      msg = {text: "✓ ¡Listo! Su respuesta quedó guardada y ya la ven todos.", cls: "ok"};
    } catch (e) {
      msg = {text: "No se pudo guardar. Intente de nuevo. " + String(e.message).slice(0, 150), cls: "bad"};
    }
    saving = false; render();
  };
  const cancel = document.createElement("button"); cancel.className = "secondary"; cancel.textContent = "Cerrar";
  cancel.onclick = () => { openName = null; msg = {text: "", cls: ""}; render(); };
  row.append(ok, cancel);
  form.append(row);
  if (msg.text) { const m = document.createElement("div"); m.className = "msg " + msg.cls; m.textContent = msg.text; form.append(m); }
  return form;
}

function rowFor(n) {
  const div = document.createElement("div"); div.className = "teacher g" + (info[n].gi + 1) + (openName === n ? " mine" : "");
  const box = document.createElement("div");
  const nm = document.createElement("span"); nm.className = "nm"; nm.textContent = n; box.append(nm);
  if (info[n].materia) { const sb = document.createElement("div"); sb.className = "sub"; sb.textContent = info[n].materia; box.append(sb); }
  const btn = document.createElement("button"); btn.className = "secondary";
  btn.textContent = openName === n ? "✓ Seleccionado" : (data[n] ? "Editar" : "Abrir");
  btn.onclick = () => {
    openName = n; msg = {text: "", cls: ""};
    draft = {a: data[n]?.a || "", b: data[n]?.b || ""};
    render();
  };
  div.append(box, btn);
  const chips = document.createElement("div"); chips.className = "chips";
  chips.append(chip("3 de noviembre", data[n]?.a), chip("Desfile en Colón", data[n]?.b));
  div.append(chips);
  if (openName === n) div.append(buildForm(n));
  return div;
}

function render() {
  summary();
  const list = $("list"); list.innerHTML = "";
  let shown = 0;
  GROUPS.forEach((g, gi) => {
    const items = g.items
      .filter(p => (p.n + " " + (p.m || "")).toLocaleLowerCase().includes(query))
      .filter(p => filter === "done" ? data[p.n] : filter === "pending" ? !data[p.n] : true);
    if (!items.length) return;
    shown += items.length;
    const expanded = openGroups.has(g.titulo) || query !== "";   // al buscar, se abren las secciones con resultados
    const h = document.createElement("button");
    h.type = "button"; h.className = "grp g" + (gi + 1) + (expanded ? " open" : "");
    h.setAttribute("aria-expanded", expanded ? "true" : "false");
    const left = document.createElement("span");
    const t = document.createElement("span"); t.className = "gt"; t.textContent = g.titulo;
    const c = document.createElement("span"); c.className = "gc";
    c.textContent = g.items.filter(p => data[p.n]).length + " de " + g.items.length + " han respondido";
    left.append(t, c);
    const ar = document.createElement("span"); ar.className = "arrow"; ar.textContent = "▸"; ar.setAttribute("aria-hidden", "true");
    h.append(left, ar);
    h.onclick = () => { if (openGroups.has(g.titulo)) openGroups.delete(g.titulo); else openGroups.add(g.titulo); render(); };
    list.append(h);
    if (expanded) items.forEach(p => list.append(rowFor(p.n)));
  });
  if (!shown) { const p = document.createElement("p"); p.textContent = "No hay nombres para mostrar."; list.append(p); }
}

/* ---------- Eventos ---------- */

/* ---------- Inicio ---------- */
if (!configured) { console.warn("Supabase no está configurado."); showBanner("warn", "⚠ Esta página aún no está conectada a la base de datos (Supabase). Las respuestas NO se guardan ni se ven en otras páginas hasta pegar SUPABASE_URL y SUPABASE_ANON_KEY al inicio del script."); }
if (openName) { draft = {a: "", b: ""}; openGroups.add(GROUPS.find(g => g.items.some(p => p.n === openName)).titulo); }
render();
refresh().then(() => { if (openName && data[openName]) { draft = {a: data[openName].a || "", b: data[openName].b || ""}; render(); } });
setInterval(refresh, REFRESH_MS);
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
