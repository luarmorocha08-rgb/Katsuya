/* =====================================================================
   Katsuya · Painel — Visão geral (métricas), Pedidos ao vivo, Reservas
   e Restaurante (dados, horários, aviso, mesas e QR Codes).
   Recebe do admin.js: { neon, toast, esc, brl, $, pratos(), onPratosChange }
   ===================================================================== */
let C; // contexto
export function initExtras(ctx) { C = ctx; }

const $ = (s, el = document) => el.querySelector(s);
const nf = (n, d = 0) => Number(n || 0).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (a, b) => (b ? (a / b) * 100 : 0);
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const tz = "America/Sao_Paulo";
const dayLbl = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split("-"); return `${d}/${m}`; };
const ago = (t) => { const s = Math.max(0, (Date.now() - new Date(t)) / 1000); return s < 60 ? "agora" : s < 3600 ? `há ${Math.floor(s / 60)} min` : s < 86400 ? `há ${Math.floor(s / 3600)} h` : new Date(t).toLocaleDateString("pt-BR"); };

/* número que sobe até o valor final */
function countUp(el, to, fmt) {
  if (reduce) { el.textContent = fmt(to); return; }
  const t0 = performance.now(), dur = 900, from = 0;
  const step = (now) => { const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

/* ---------------------------------------------------------- tooltip */
let tip;
function tipShow(e, html) {
  if (!tip) { tip = document.createElement("div"); tip.className = "ctip"; document.body.appendChild(tip); }
  tip.innerHTML = html; tip.hidden = false;
  const r = tip.getBoundingClientRect(); let x = e.clientX + 14, y = e.clientY - r.height - 10;
  if (x + r.width > innerWidth - 8) x = e.clientX - r.width - 14; if (y < 8) y = e.clientY + 16;
  tip.style.left = x + "px"; tip.style.top = y + "px";
}
function tipHide() { if (tip) tip.hidden = true; }

/* ---------------------------------------------------------- gráficos (SVG, uma série) */
const niceMax = (v) => { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; };
const tick = (v, money) => (money ? (v >= 1000 ? "R$ " + nf(v / 1000, v % 1000 ? 1 : 0) + " mil" : "R$ " + nf(v)) : v >= 10000 ? nf(v / 1000) + " mil" : nf(v));

function columns(el, data, { money = false, label = (d) => d.x, value = (d) => d.y, tipFmt }) {
  const W = Math.max(280, el.clientWidth), H = 220, L = money ? 64 : 40, R = 8, T = 14, B = 26;
  const max = niceMax(Math.max(...data.map(value), 0)), pw = W - L - R, ph = H - T - B, n = data.length, slot = pw / n;
  const bw = Math.min(24, Math.max(3, slot * 0.62)), y = (v) => T + ph - (v / max) * ph;
  const ticks = [0, max / 2, max];
  const every = Math.ceil(n / Math.floor(pw / 46));
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img">`;
  ticks.forEach((t) => (s += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${L - 8}" y="${y(t) + 4}" class="ax" text-anchor="end">${tick(t, money)}</text>`));
  data.forEach((d, i) => {
    const v = value(d), x = L + slot * i + (slot - bw) / 2, h = Math.max(0, (v / max) * ph), r = Math.min(4, h / 2, bw / 2);
    if (h > 0) s += `<path class="bar" style="--d:${(i * 18) % 600}ms" d="M${x},${T + ph} v${-(h - r)} q0,${-r} ${r},${-r} h${bw - 2 * r} q${r},0 ${r},${r} v${h - r} z"/>`;
    s += `<rect class="hit" x="${L + slot * i}" y="${T}" width="${slot}" height="${ph}" data-i="${i}"/>`;
    if (i % every === 0) s += `<text x="${x + bw / 2}" y="${H - 8}" class="ax" text-anchor="middle">${label(d)}</text>`;
  });
  s += `<line x1="${L}" x2="${W - R}" y1="${T + ph}" y2="${T + ph}" class="base"/></svg>`;
  el.innerHTML = s;
  el.querySelectorAll(".hit").forEach((h) => { const d = data[+h.dataset.i]; h.onpointermove = (e) => tipShow(e, tipFmt(d)); h.onpointerleave = tipHide; });
}

function line(el, data, { label, value, tipFmt }) {
  const W = Math.max(280, el.clientWidth), H = 220, L = 40, R = 14, T = 14, B = 26;
  const max = niceMax(Math.max(...data.map(value), 0)), pw = W - L - R, ph = H - T - B, n = data.length;
  const x = (i) => L + (n === 1 ? pw / 2 : (pw * i) / (n - 1)), y = (v) => T + ph - (v / max) * ph;
  const pts = data.map((d, i) => [x(i), y(value(d))]);
  const path = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + "," + p[1].toFixed(1)).join("");
  const every = Math.ceil(n / Math.floor(pw / 46));
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img">`;
  [0, max / 2, max].forEach((t) => (s += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${L - 8}" y="${y(t) + 4}" class="ax" text-anchor="end">${tick(t)}</text>`));
  s += `<path class="area" d="${path}L${x(n - 1)},${T + ph}L${x(0)},${T + ph}Z"/><path class="ln" d="${path}" pathLength="1"/>`;
  const last = pts[n - 1]; s += `<circle class="dot" cx="${last[0]}" cy="${last[1]}" r="4.5"/><circle class="hov" r="5" cx="-20" cy="-20"/>`;
  data.forEach((d, i) => { if (i % every === 0) s += `<text x="${x(i)}" y="${H - 8}" class="ax" text-anchor="middle">${label(d)}</text>`; });
  s += `<line class="xh" y1="${T}" y2="${T + ph}" x1="-9" x2="-9"/><rect class="hit" x="${L}" y="${T}" width="${pw}" height="${ph}"/></svg>`;
  el.innerHTML = s;
  const svg = el.querySelector("svg"), hov = el.querySelector(".hov"), xh = el.querySelector(".xh");
  el.querySelector(".hit").onpointermove = (e) => {
    const r = svg.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(n - 1, Math.round(n === 1 ? 0 : ((px - L) / pw) * (n - 1))));
    hov.classList.add("on"); xh.classList.add("on"); hov.setAttribute("cx", pts[i][0]); hov.setAttribute("cy", pts[i][1]); xh.setAttribute("x1", pts[i][0]); xh.setAttribute("x2", pts[i][0]);
    tipShow(e, tipFmt(data[i]));
  };
  el.querySelector(".hit").onpointerleave = () => { tipHide(); hov.classList.remove("on"); xh.classList.remove("on"); hov.setAttribute("cx", -20); xh.setAttribute("x1", -9); xh.setAttribute("x2", -9); };
}

function funnel(el, steps) {
  const top = steps[0].v || 0;
  el.innerHTML = steps.map((s, i) => {
    const w = top ? Math.max(s.v ? 2 : 0, (s.v / top) * 100) : 0;
    return `<div class="fstep"><div class="flab"><span>${s.n}</span><b>${nf(s.v)}</b><small>${i ? (top ? nf(pct(s.v, top), 1) + "%" : "–") : "100%"}</small></div>
      <div class="ftrack"><i style="--w:${w}%;--d:${i * 120}ms"></i></div></div>`;
  }).join("");
}

/* ============================================================ VISÃO GERAL */
let dias = 30, ultimo = null;
export async function mountDash(root) {
  root.innerHTML = `
  <div class="pagehead"><div><div class="eyebrow">Visão geral</div><h2>Como o Katsuya está indo</h2></div>
    <div class="seg2" id="dPer">${[[1, "Hoje"], [7, "7 dias"], [30, "30 dias"], [90, "90 dias"]].map(([d, n]) => `<button data-d="${d}" class="${d === dias ? "on" : ""}">${n}</button>`).join("")}</div></div>
  <div class="kpis" id="dK">${'<div class="kpi sk"></div>'.repeat(8)}</div>
  <div class="grid2">
    <section class="card"><h3>Faturamento por dia</h3><p class="sub">Pedidos não cancelados, valores conferidos pelo banco.</p><div class="chart" id="cFat"></div></section>
    <section class="card"><h3>Visitas por dia</h3><p class="sub">Pessoas diferentes que abriram o site ou o cardápio da mesa.</p><div class="chart" id="cVis"></div></section>
  </div>
  <div class="grid2">
    <section class="card"><h3>Do clique ao pedido</h3><p class="sub">Quantas pessoas chegaram a cada etapa no período.</p><div id="cFun"></div></section>
    <section class="card"><h3>Horário dos pedidos</h3><p class="sub">Pedidos por hora do dia (horário de Brasília).</p><div class="chart" id="cHor"></div></section>
  </div>
  <section class="card"><div class="cardhead"><div><h3>Pratos</h3><p class="sub">O que mais chama atenção e o que mais vende. Toque no nome para editar.</p></div>
    <div class="seg2 sm" id="pOrd"><button data-o="receita" class="on">Receita</button><button data-o="ver_prato">Vistas</button><button data-o="abrir_ar">AR</button><button data-o="ver_video">Vídeo</button></div></div>
    <div class="tablewrap"><table class="tbl" id="tPr"></table></div></section>`;
  root.querySelector("#dPer").onclick = (e) => { const b = e.target.closest("[data-d]"); if (!b) return; dias = +b.dataset.d; root.querySelectorAll("#dPer button").forEach((x) => x.classList.toggle("on", x === b)); load(root); };
  root.querySelector("#pOrd").onclick = (e) => { const b = e.target.closest("[data-o]"); if (!b || !ultimo) return; root.querySelectorAll("#pOrd button").forEach((x) => x.classList.toggle("on", x === b)); pratosTbl(root, ultimo, b.dataset.o); };
  await load(root);
  let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => ultimo && root.isConnected && charts(root, ultimo, false), 200); });
}

async function load(root) {
  const { data, error } = await C.neon.rpc("metricas", { dias });
  if (error || !data) { root.querySelector("#dK").innerHTML = `<div class="msg err" style="grid-column:1/-1">Não foi possível carregar as métricas: ${C.esc(error?.message || "sem resposta")}</div>`; return; }
  ultimo = data; kpis(root, data); charts(root, data, true); pratosTbl(root, data, root.querySelector("#pOrd .on")?.dataset.o || "receita");
}

function kpis(root, d) {
  const a = d.kpis.atual || {}, b = d.kpis.anterior || {};
  const tk = (x) => (x.pedidos ? x.faturamento / x.pedidos : 0), cv = (x) => pct(x.pedidos, x.visitas);
  const items = [
    ["Faturamento", a.faturamento, b.faturamento, (v) => C.brl(v), "money"],
    ["Pedidos", a.pedidos, b.pedidos, (v) => nf(v)],
    ["Ticket médio", tk(a), tk(b), (v) => C.brl(v)],
    ["Visitas", a.visitas, b.visitas, (v) => nf(v)],
    ["Conversão", cv(a), cv(b), (v) => nf(v, 1) + "%", null, "pedidos ÷ visitas"],
    ["Abriram o AR", a.ar, b.ar, (v) => nf(v), null, "prato na mesa pela câmera"],
    ["Vídeos assistidos", a.videos, b.videos, (v) => nf(v)],
    ["Reservas", a.reservas, b.reservas, (v) => nf(v)]
  ];
  const per = dias === 1 ? "ontem" : `${dias} dias anteriores`;
  root.querySelector("#dK").innerHTML = items.map(([n, v, p, f, , hint], i) => {
    const dv = p ? ((v - p) / p) * 100 : null, up = dv != null && dv >= 0;
    const delta = dv == null ? `<span class="dl neu">${v ? "novo no período" : "sem dados ainda"}</span>`
      : `<span class="dl ${up ? "up" : "down"}" title="comparado com ${per}"><svg width="10" height="10" viewBox="0 0 10 10"><path d="${up ? "M5 1l4 6H1z" : "M5 9L1 3h8z"}" fill="currentColor"/></svg>${Math.abs(dv) > 999 ? "+999" : nf(Math.abs(dv), 0)}% vs ${per}</span>`;
    return `<div class="kpi" style="--d:${i * 50}ms"><span class="kn">${n}</span><b data-v="${i}">${f(0)}</b>${hint ? `<small>${hint}</small>` : ""}${delta}</div>`;
  }).join("");
  items.forEach(([, v, , f], i) => countUp(root.querySelector(`[data-v="${i}"]`), Number(v) || 0, f));
  // origem dos pedidos (mesa × WhatsApp) — números, sem gráfico de duas cores
  const tot = (a.pedidos_mesa || 0) + (a.pedidos_whatsapp || 0);
  root.querySelector("#dK").insertAdjacentHTML("beforeend", `<div class="kpi half" style="--d:400ms"><span class="kn">De onde vêm os pedidos</span>
    <div class="split"><div><b>${nf(a.pedidos_mesa || 0)}</b><small>na mesa (QR Code) · ${nf(pct(a.pedidos_mesa, tot), 0)}%</small></div><div><b>${nf(a.pedidos_whatsapp || 0)}</b><small>delivery/retirada (WhatsApp) · ${nf(pct(a.pedidos_whatsapp, tot), 0)}%</small></div></div></div>
    <div class="kpi half" style="--d:450ms"><span class="kn">Pediram rota até o restaurante</span><b data-rota>0</b><small>toques em "Como chegar" (Google Maps ou Waze)</small>${b.rotas ? `<span class="dl ${(a.rotas || 0) >= b.rotas ? "up" : "down"}">${nf(Math.abs((((a.rotas || 0) - b.rotas) / b.rotas) * 100))}% vs ${per}</span>` : `<span class="dl neu">${a.rotas ? "novo no período" : "sem dados ainda"}</span>`}</div>`);
  countUp(root.querySelector("[data-rota]"), Number(a.rotas) || 0, (v) => nf(v));
}

function charts(root, d, anim) {
  root.classList.toggle("noanim", !anim);
  const pd = d.por_dia || [];
  columns(root.querySelector("#cFat"), pd, { money: true, label: (x) => dayLbl(x.d), value: (x) => Number(x.faturamento), tipFmt: (x) => `<b>${dayLbl(x.d)}</b><br>${C.brl(x.faturamento)} · ${nf(x.pedidos)} pedido(s)` });
  line(root.querySelector("#cVis"), pd, { label: (x) => dayLbl(x.d), value: (x) => Number(x.visitas), tipFmt: (x) => `<b>${dayLbl(x.d)}</b><br>${nf(x.visitas)} visita(s)` });
  const f = d.funil || {};
  funnel(root.querySelector("#cFun"), [{ n: "Visitaram", v: f.visitas }, { n: "Abriram um prato", v: f.viu_prato }, { n: "Usaram 3D, AR ou vídeo", v: f.usou_3d }, { n: "Colocaram no pedido", v: f.carrinho }, { n: "Enviaram o pedido", v: f.pediu }]);
  const hs = (d.horas || []).filter((h) => h.h >= 10 || h.pedidos > 0);
  columns(root.querySelector("#cHor"), hs, { label: (x) => x.h + "h", value: (x) => x.pedidos, tipFmt: (x) => `<b>${x.h}h às ${x.h + 1}h</b><br>${nf(x.pedidos)} pedido(s)` });
}

function pratosTbl(root, d, ord) {
  const rows = [...(d.pratos || [])].sort((a, b) => Number(b[ord]) - Number(a[ord]) || Number(b.ver_prato) - Number(a.ver_prato));
  const mx = Math.max(1, ...rows.map((r) => Number(r[ord])));
  const fmt = (r, k) => (k === "receita" ? C.brl(r[k]) : nf(r[k]));
  root.querySelector("#tPr").innerHTML = `<thead><tr><th>Prato</th><th class="n">Vistas</th><th class="n">3D</th><th class="n">AR</th><th class="n">Vídeo</th><th class="n">No pedido</th><th class="n">Vendidos</th><th class="n">Receita</th></tr></thead><tbody>` +
    rows.map((r) => `<tr><td><button class="pname" data-edit="${C.esc(r.id)}"><span class="th">${r.img_url ? `<img src="${C.esc(C.abs(r.img_url))}" alt="">` : ""}</span><span>${C.esc(r.nome)}<i class="mbar"><i style="width:${(Number(r[ord]) / mx) * 100}%"></i></i></span></button></td>
      <td class="n">${fmt(r, "ver_prato")}</td><td class="n">${r.tem3d || r.ver_3d ? fmt(r, "ver_3d") : "–"}</td><td class="n">${r.tem3d || r.abrir_ar ? fmt(r, "abrir_ar") : "–"}</td><td class="n">${r.temvideo || r.ver_video ? fmt(r, "ver_video") : "–"}</td>
      <td class="n">${fmt(r, "add_carrinho")}</td><td class="n">${fmt(r, "vendidos")}</td><td class="n"><b>${fmt(r, "receita")}</b></td></tr>`).join("") + "</tbody>";
  root.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = () => C.editPrato(b.dataset.edit)));
}
export const metricasCache = () => ultimo;

/* ============================================================ PEDIDOS AO VIVO */
const ST = [["novo", "Novos"], ["preparando", "Preparando"], ["pronto", "Prontos"], ["entregue", "Entregues hoje"]];
const NEXT = { novo: ["preparando", "Começar a preparar"], preparando: ["pronto", "Marcar como pronto"], pronto: ["entregue", "Entregue"] };
let pedTimer = null, vistos = null, som = false, audio;
try { som = localStorage.getItem("katsuya-som") === "1"; } catch (e) {}
function beep() {
  if (!som) return;
  try { audio = audio || new AudioContext(); const t = audio.currentTime;
    [880, 1320].forEach((f, i) => { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = f; o.type = "sine"; g.gain.setValueAtTime(0.0001, t + i * 0.18); g.gain.exponentialRampToValueAtTime(0.25, t + i * 0.18 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.3); o.connect(g).connect(audio.destination); o.start(t + i * 0.18); o.stop(t + i * 0.18 + 0.32); });
  } catch (e) {}
}
export function startPedidosWatch() { // roda mesmo fora da aba de pedidos: avisa novidades
  clearInterval(pedTimer); pollPedidos(); pedTimer = setInterval(pollPedidos, 10000);
}
let pedRoot = null, pedidos = [], chamados = [], chVistos = null;
const PAG = { pix: "Pix", cartao: "Cartão", dinheiro: "Dinheiro" };
let servicoLido = false;
async function pollChamados() {
  if (!servicoLido) { servicoLido = true; const { data } = await C.neon.from("site_config").select("info").eq("id", 1).single(); if (data && data.info && data.info.servico != null) setTaxaServico(data.info.servico); }
  const { data, error } = await C.neon.from("chamados").select("*").eq("status", "aberto").order("created_at", { ascending: true }).limit(50);
  if (error) return;
  chamados = data;
  if (chVistos) { const ch = data.filter((c) => !chVistos.has(c.id + c.tipo)); if (ch.length) { beep(); const c = ch[0]; C.toast(`Mesa ${c.mesa || "?"} ${c.tipo === "conta" ? "pediu a conta" : "chamou o garçom"}`); try { if (document.hidden && Notification.permission === "granted") new Notification("Katsuya · mesa " + (c.mesa || "?"), { body: c.tipo === "conta" ? "Pediu a conta" + (c.pagamento ? " · " + PAG[c.pagamento] : "") : "Chamou o garçom", icon: "assets/img/logo.png" }); } catch (e) {} } }
  chVistos = new Set(data.map((c) => c.id + c.tipo).concat([...(chVistos || [])]));
}
async function pollPedidos() {
  await pollChamados();
  const ini = new Date(); ini.setHours(0, 0, 0, 0);
  const { data, error } = await C.neon.from("pedidos").select("*").or(`status.in.(novo,preparando,pronto),created_at.gte.${ini.toISOString()}`).order("created_at", { ascending: false }).limit(200);
  if (error) return;
  pedidos = data;
  const novos = data.filter((p) => p.status === "novo");
  if (vistos) { const chegou = novos.filter((p) => !vistos.has(p.id)); if (chegou.length) { beep(); C.toast(`${chegou.length > 1 ? chegou.length + " pedidos novos" : "Pedido novo" + (chegou[0].mesa ? " da mesa " + chegou[0].mesa : " de " + (chegou[0].cliente || "WhatsApp"))}`); try { if (document.hidden && Notification.permission === "granted") new Notification("Katsuya · pedido novo", { body: chegou.map((p) => (p.mesa ? "Mesa " + p.mesa : p.cliente || "WhatsApp") + " · " + C.brl(p.total)).join("\n"), icon: "assets/img/logo.png" }); } catch (e) {} } }
  vistos = new Set(novos.map((p) => p.id).concat([...(vistos || [])]));
  const nb = novos.length + chamados.length;
  C.badge("pedidos", nb); document.title = (nb ? `(${nb}) ` : "") + "Painel Katsuya";
  if (pedRoot && pedRoot.isConnected) renderPedidos();
}
export function mountPedidos(root) {
  pedRoot = root;
  root.innerHTML = `<div class="pagehead"><div><div class="eyebrow">Pedidos</div><h2>Pedidos de hoje, ao vivo</h2><p class="sub">Atualiza sozinho a cada 10 segundos. Pedidos da mesa chegam pelo cardápio do QR Code; os de delivery e retirada, quando o cliente toca em "Pedir pelo WhatsApp".</p></div>
    <div class="actions"><button class="btn btn-ghost btn-sm" id="pSom">${som ? "Som ligado" : "Ligar som de aviso"}</button><button class="btn btn-ghost btn-sm" id="pNot">Avisar no celular/computador</button></div></div>
    <div class="chamados" id="chs"></div>
    <div class="kanban" id="kb"></div>`;
  root.querySelector("#pSom").onclick = (e) => { som = !som; try { localStorage.setItem("katsuya-som", som ? "1" : "0"); } catch (x) {} e.target.textContent = som ? "Som ligado" : "Ligar som de aviso"; if (som) beep(); };
  const pn = root.querySelector("#pNot"); if (!("Notification" in window) || Notification.permission === "granted") pn.hidden = true;
  pn.onclick = async () => { try { const r = await Notification.requestPermission(); C.toast(r === "granted" ? "Pronto: avisaremos quando chegar pedido novo." : "O navegador não liberou os avisos."); pn.hidden = r === "granted"; } catch (e) {} };
  renderPedidos(); pollPedidos();
}
function renderChamados() {
  const el = pedRoot.querySelector("#chs"); if (!el) return;
  el.hidden = !chamados.length;
  el.innerHTML = `<header><span class="cdot chamado"></span>Mesas chamando<em>${chamados.length}</em></header><div class="chl">` + chamados.map((c) => {
    const serv = c.com_servico ? +(c.total * (taxaServico() / 100)).toFixed(2) : 0, tot = +c.total + serv;
    return `<article class="chc ${c.tipo}"><div class="chm">Mesa <b>${C.esc(c.mesa || "?")}</b></div>
      <div class="chi"><b>${c.tipo === "conta" ? "Pediu a conta" : "Chamou o garçom"}</b>
      ${c.tipo === "conta" ? `<span>${c.pagamento ? PAG[c.pagamento] + " · " : ""}${C.brl(tot)}${c.com_servico ? " c/ serviço" : " sem serviço"}${c.pessoas > 1 ? ` · ${c.pessoas} pessoas (${C.brl(tot / c.pessoas)} cada)` : ""}</span>` : `<span>${c.pedidos} pedido${c.pedidos === 1 ? "" : "s"} na comanda</span>`}
      <time>${ago(c.created_at)}</time></div>
      <div class="chb">${c.tipo === "conta" && c.mesa ? `<button class="btn btn-gold btn-sm" data-goto="${C.esc(c.mesa)}">Fechar comanda</button>` : ""}<button class="btn ${c.tipo === "conta" && c.mesa ? "btn-ghost" : "btn-gold"} btn-sm" data-ch="${c.id}">Atendido</button></div></article>`;
  }).join("") + `</div>`;
  el.querySelectorAll("[data-goto]").forEach((b) => (b.onclick = () => { abrirMesa(b.dataset.goto); C.goTab("mesas"); }));
  el.querySelectorAll("[data-ch]").forEach((b) => (b.onclick = async () => {
    b.disabled = true;
    const { error } = await C.neon.from("chamados").update({ status: "atendido" }).eq("id", +b.dataset.ch);
    if (error) { C.toast("Não foi possível atualizar: " + error.message, true); b.disabled = false; return; }
    chamados = chamados.filter((c) => c.id !== +b.dataset.ch); renderChamados(); pollPedidos();
  }));
}
let servicoCache = 10;
function taxaServico() { return servicoCache; }
export function setTaxaServico(v) { if (v >= 0 && v <= 30) servicoCache = +v; }
function renderPedidos() {
  renderChamados();
  const kb = pedRoot.querySelector("#kb"); if (!kb) return;
  kb.innerHTML = ST.map(([s, n]) => {
    const l = pedidos.filter((p) => p.status === s);
    return `<section class="col"><header><span class="cdot ${s}"></span>${n}<em>${l.length}</em></header>${l.map(card).join("") || `<p class="vazio">${s === "novo" ? "Nenhum pedido esperando." : "—"}</p>`}</section>`;
  }).join("");
  kb.querySelectorAll("[data-st]").forEach((b) => (b.onclick = () => setStatus(+b.dataset.id, b.dataset.st, b)));
}
function card(p) {
  const nx = NEXT[p.status], quem = p.origem === "mesa" ? `Mesa ${C.esc(p.mesa || "?")}` : C.esc(p.cliente || "Cliente");
  const late = p.status !== "entregue" && Date.now() - new Date(p.created_at) > 25 * 60000;
  return `<article class="pcard ${late ? "late" : ""}" style="--d:0ms">
    <div class="ph"><b>${quem}</b><span class="tag2 ${p.origem}">${p.origem === "mesa" ? "Mesa" : C.esc(p.tipo || "WhatsApp")}</span><time title="${new Date(p.created_at).toLocaleString("pt-BR")}">${ago(p.created_at)}</time></div>
    <ul>${(p.itens || []).map((i) => `<li><span>${i.qtd}×</span>${C.esc(i.nome)}</li>`).join("")}</ul>
    ${p.endereco ? `<p class="pm">Entregar em: ${C.esc(p.endereco)}</p>` : ""}${p.obs ? `<p class="pm">Obs.: ${C.esc(p.obs)}</p>` : ""}
    <div class="pf"><b>${C.brl(p.total)}</b><span>nº ${p.id}</span></div>
    <div class="pa">${nx ? `<button class="btn btn-gold btn-sm" data-id="${p.id}" data-st="${nx[0]}">${nx[1]}</button>` : ""}${p.status !== "entregue" ? `<button class="btn btn-ghost btn-sm" data-id="${p.id}" data-st="cancelado">Cancelar</button>` : ""}</div></article>`;
}
async function setStatus(id, st, btn) {
  if (st === "cancelado" && btn.dataset.sure !== "1") { btn.dataset.sure = "1"; btn.textContent = "Confirmar cancelamento"; return; }
  btn.disabled = true;
  const { error } = await C.neon.from("pedidos").update({ status: st }).eq("id", id);
  if (error) { C.toast("Não foi possível atualizar: " + error.message, true); btn.disabled = false; return; }
  const p = pedidos.find((x) => x.id === id); if (p) p.status = st; renderPedidos(); pollPedidos();
}

/* ============================================================ RESERVAS */
let resRoot = null;
export async function mountReservas(root) {
  resRoot = root;
  root.innerHTML = `<div class="pagehead"><div><div class="eyebrow">Reservas</div><h2>Reservas do site</h2><p class="sub">Feitas pelo formulário do site. Confirme pelo WhatsApp quando o cliente deixar o número.</p></div>
    <div class="seg2" id="rF"><button data-f="prox" class="on">Próximas</button><button data-f="pend">Pendentes</button><button data-f="todas">Todas</button></div></div><div id="rL" class="rlist"></div>`;
  root.querySelector("#rF").onclick = (e) => { const b = e.target.closest("[data-f]"); if (!b) return; root.querySelectorAll("#rF button").forEach((x) => x.classList.toggle("on", x === b)); renderRes(b.dataset.f); };
  await loadRes();
}
let reservas = [];
async function loadRes() {
  const { data, error } = await C.neon.from("reservas").select("*").order("data").order("hora").limit(500);
  if (error) { resRoot.querySelector("#rL").innerHTML = `<div class="msg err">Não foi possível carregar: ${C.esc(error.message)}</div>`; return; }
  reservas = data; C.badge("reservas", data.filter((r) => r.status === "pendente").length); renderRes(resRoot.querySelector("#rF .on")?.dataset.f || "prox");
}
export async function refreshResBadge() { const { data } = await C.neon.from("reservas").select("id").eq("status", "pendente"); C.badge("reservas", (data || []).length); }
function renderRes(f) {
  const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: tz });
  let l = reservas;
  if (f === "prox") l = l.filter((r) => r.data >= hoje && r.status !== "cancelada");
  if (f === "pend") l = l.filter((r) => r.status === "pendente");
  if (f === "todas") l = [...l].reverse();
  const grupos = {}; l.forEach((r) => (grupos[r.data] = grupos[r.data] || []).push(r));
  const nomeDia = (d) => { const amanha = new Date(Date.now() + 864e5).toLocaleDateString("sv-SE", { timeZone: tz }); return d === hoje ? "Hoje" : d === amanha ? "Amanhã" : new Date(d + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" }); };
  const el = resRoot.querySelector("#rL");
  el.innerHTML = Object.keys(grupos).map((d) => `<h4 class="rday">${nomeDia(d)} <span>${grupos[d].length} reserva(s) · ${grupos[d].reduce((a, r) => a + (parseInt(r.pessoas) || 0), 0)} pessoas</span></h4>` +
    grupos[d].map((r) => `<div class="ritem ${r.status}"><div class="rh"><b>${C.esc(r.hora)}</b><span>${C.esc(r.nome)}</span></div>
      <div class="rm">${C.esc(r.pessoas)} pessoa(s)${r.ocasiao && r.ocasiao !== "Nenhuma" ? " · " + C.esc(r.ocasiao) : ""}${r.telefone ? " · " + C.esc(r.telefone) : ""}</div>
      <span class="rst ${r.status}">${{ pendente: "Pendente", confirmada: "Confirmada", cancelada: "Cancelada", compareceu: "Compareceu" }[r.status]}</span>
      <div class="ra">${r.status === "pendente" ? `<button class="btn btn-gold btn-sm" data-r="${r.id}" data-s="confirmada">Confirmar</button>` : ""}
        ${r.telefone ? `<a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="https://wa.me/55${String(r.telefone).replace(/\D/g, "").replace(/^55/, "")}?text=${encodeURIComponent(`Olá, ${r.nome}! Sua reserva no Katsuya para ${dayLbl(r.data)} às ${r.hora} (${r.pessoas} pessoas) está confirmada. Até lá!`)}">WhatsApp</a>` : ""}
        ${r.status === "confirmada" ? `<button class="btn btn-ghost btn-sm" data-r="${r.id}" data-s="compareceu">Chegou</button>` : ""}
        ${r.status !== "cancelada" && r.status !== "compareceu" ? `<button class="btn btn-ghost btn-sm" data-r="${r.id}" data-s="cancelada">Cancelar</button>` : ""}</div></div>`).join("")).join("")
    || `<div class="empty">Nenhuma reserva ${f === "pend" ? "pendente" : f === "prox" ? "para os próximos dias" : "ainda"}.<br>As reservas feitas no site aparecem aqui.</div>`;
  el.querySelectorAll("[data-r]").forEach((b) => (b.onclick = async () => {
    b.disabled = true; const { error } = await C.neon.from("reservas").update({ status: b.dataset.s }).eq("id", +b.dataset.r);
    if (error) { C.toast("Não foi possível atualizar: " + error.message, true); b.disabled = false; return; }
    C.toast({ confirmada: "Reserva confirmada.", cancelada: "Reserva cancelada.", compareceu: "Marcado: cliente chegou." }[b.dataset.s]); loadRes();
  }));
}

/* ============================================================ RESTAURANTE */
const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
export async function mountRestaurante(root) {
  root.innerHTML = `<div class="pagehead"><div><div class="eyebrow">Restaurante</div><h2>Dados, horários e mesas</h2><p class="sub">O que você salvar aqui aparece no site na hora.</p></div></div><div id="rsBody"><div class="kpi sk" style="height:200px"></div></div>`;
  const { data, error } = await C.neon.from("site_config").select("*").eq("id", 1).single();
  if (error) { root.querySelector("#rsBody").innerHTML = `<div class="msg err">Não foi possível carregar: ${C.esc(error.message)}</div>`; return; }
  const i = data.info || {}, h = data.horarios || {};
  const campo = (k, n, ph = "", extra = "") => `<label class="f">${n}<input data-k="${k}" value="${C.esc(i[k] || "")}" placeholder="${ph}" ${extra}></label>`;
  root.querySelector("#rsBody").innerHTML = `
  <section class="card"><h3>Aviso no topo do site</h3><p class="sub">Para feriados, promoções do dia ou mudança de horário. Aparece numa faixa vermelha no site e no cardápio da mesa.</p>
    <label class="f">Texto do aviso<input id="avTxt" maxlength="160" value="${C.esc(data.aviso || "")}" placeholder="Ex.: Hoje fechamos às 22h. Feliz Natal!"></label>
    <label class="switch"><input type="checkbox" id="avOn" ${data.aviso_ativo ? "checked" : ""}> Mostrar o aviso no site</label>
    <div class="avprev" id="avPrev"></div></section>
  <section class="card"><h3>Dados do restaurante</h3>
    <div class="row">${campo("nome", "Nome")}${campo("telefone", "Telefone (como aparece no site)", "(13) 3379-3000")}</div>
    ${campo("endereco", "Endereço")}
    <div class="row">${campo("whatsapp", "WhatsApp para pedidos (só números, com 55 e DDD)", "5513999999999", 'inputmode="numeric"')}${campo("maps", "Link do Google Maps")}</div>
    <div class="row">${campo("instagram", "Link do Instagram")}${campo("instagramUser", "@ do Instagram")}</div></section>
  <section class="card"><h3>Horário de funcionamento</h3><p class="sub">Deixe "Fechado" nos dias sem atendimento. O site mostra "Aberto agora" ou "Fechado" sozinho.</p>
    <label class="switch"><input type="checkbox" id="hOn" ${data.horarios ? "checked" : ""}> Mostrar horários no site (desligado: o site manda consultar pelo WhatsApp)</label>
    <div class="hgrid" id="hG">${[1, 2, 3, 4, 5, 6, 0].map((d) => { const x = h[d]; return `<div class="hrow"><span>${DIAS[d]}</span>
      <label class="switch sm"><input type="checkbox" data-hd="${d}" ${x ? "checked" : ""}> Abre</label>
      <input type="time" data-ha="${d}" value="${x ? x[0] : "11:30"}"><span class="ate">até</span><input type="time" data-hf="${d}" value="${x ? x[1] : "23:00"}"></div>`; }).join("")}</div></section>
  <section class="card"><h3>Comanda e conta</h3><p class="sub">O cliente acompanha na comanda do celular o que já pediu, o que está em preparo e quanto gastou. Quando ele toca em "Pedir a conta" ou "Chamar garçom", o aviso aparece na aba Pedidos.</p>
    <div class="row"><label class="f">Taxa de serviço (%)<input type="number" id="servico" min="0" max="30" step="0.5" value="${i.servico ?? 10}"></label><p class="sub" style="align-self:end;margin:0 0 10px">Use 0 para não cobrar. O cliente pode tirar o serviço na comanda, como manda a lei.</p></div></section>
  <section class="card"><h3>Mesas e QR Codes</h3><p class="sub">Cada mesa tem um QR Code que abre o cardápio com o número da mesa. Os pedidos feitos por ele chegam aqui no painel com a mesa certa.</p>
    <div class="row" style="align-items:end"><label class="f">Quantidade de mesas<input type="number" id="nMesas" min="1" max="200" value="${data.mesas}"></label>
      <div class="actions"><button class="btn btn-ghost" id="qrGen">Ver QR Codes</button><button class="btn btn-ghost" id="qrPrint" hidden>Imprimir</button></div></div>
    <div class="qrgrid" id="qrG"></div></section>
  <div class="savebar"><span id="svState">Tudo salvo.</span><button class="btn btn-gold" id="svBtn">Salvar alterações</button></div>`;
  const R = root.querySelector("#rsBody");
  const sujo = () => { R.querySelector("#svState").textContent = "Alterações não salvas."; R.querySelector(".savebar").classList.add("dirty"); };
  R.addEventListener("input", sujo); R.addEventListener("change", sujo);
  const prev = () => { const t = R.querySelector("#avTxt").value.trim(); R.querySelector("#avPrev").innerHTML = t ? `<div class="avbar ${R.querySelector("#avOn").checked ? "" : "off"}">${C.esc(t)}</div><small>${R.querySelector("#avOn").checked ? "Prévia: é assim que aparece no site." : "Prévia: o aviso está desligado."}</small>` : ""; };
  R.querySelector("#avTxt").addEventListener("input", prev); R.querySelector("#avOn").addEventListener("change", prev); prev();
  R.querySelector("#svBtn").onclick = async () => {
    const info = { ...i }; R.querySelectorAll("[data-k]").forEach((x) => (info[x.dataset.k] = x.value.trim()));
    info.whatsapp = (info.whatsapp || "").replace(/\D/g, "");
    const sv = parseFloat(String(R.querySelector("#servico").value).replace(",", "."));
    if (!(sv >= 0 && sv <= 30)) { C.toast("A taxa de serviço vai de 0 a 30%.", true); return; }
    info.servico = sv; setTaxaServico(sv);
    if (info.whatsapp && info.whatsapp.length < 12) { C.toast("WhatsApp precisa ter 55 + DDD + número (ex.: 5513999999999).", true); return; }
    let horarios = null;
    if (R.querySelector("#hOn").checked) { horarios = {}; for (let d = 0; d < 7; d++) horarios[d] = R.querySelector(`[data-hd="${d}"]`).checked ? [R.querySelector(`[data-ha="${d}"]`).value, R.querySelector(`[data-hf="${d}"]`).value] : null; }
    const mesas = Math.min(200, Math.max(1, parseInt(R.querySelector("#nMesas").value) || 1));
    const btn = R.querySelector("#svBtn"); btn.disabled = true;
    const { error } = await C.neon.from("site_config").update({ info, horarios, mesas, aviso: R.querySelector("#avTxt").value.trim() || null, aviso_ativo: R.querySelector("#avOn").checked }).eq("id", 1);
    btn.disabled = false;
    if (error) { C.toast("Não foi possível salvar: " + error.message, true); return; }
    R.querySelector("#svState").textContent = "Tudo salvo. Já aparece no site."; R.querySelector(".savebar").classList.remove("dirty"); C.toast("Dados do restaurante salvos.");
  };
  R.querySelector("#qrGen").onclick = () => qrs(R, Math.min(200, Math.max(1, parseInt(R.querySelector("#nMesas").value) || 1)));
  R.querySelector("#qrPrint").onclick = () => print();
}
let qrLib;
async function qrs(R, n) {
  const g = R.querySelector("#qrG"); g.innerHTML = `<p class="sub">Gerando…</p>`;
  qrLib = qrLib || new Promise((ok, no) => { const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js"; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
  try { await qrLib; } catch (e) { g.innerHTML = `<div class="msg err">Não foi possível gerar os QR Codes agora.</div>`; return; }
  const base = location.origin + "/";
  g.innerHTML = Array.from({ length: n }, (_, k) => { const url = `${base}#mesa-${k + 1}`, q = qrcode(0, "M"); q.addData(url); q.make();
    return `<figure class="qr"><img src="${q.createDataURL(6, 2)}" alt="QR Code da mesa ${k + 1}"><figcaption><b>Mesa ${String(k + 1).padStart(2, "0")}</b><small>${url.replace(/^https?:\/\//, "")}</small></figcaption></figure>`; }).join("");
  R.querySelector("#qrPrint").hidden = false;
}

/* ============================================================ MESAS (controle de comandas) */
const PAG2 = { pix: "Pix", cartao: "Cartão", dinheiro: "Dinheiro", outro: "Outro" };
const STL = { novo: "Recebido", preparando: "Em preparo", pronto: "Pronto", entregue: "Entregue", cancelado: "Cancelado" };
let MS = { root: null, timer: null, n: 12, tx: 10, ped: [], fech: [], hoje: [], ch: [], filtro: "todas", aberta: null, form: {} };
let abrirMesaDepois = null;
export function abrirMesa(m) { abrirMesaDepois = String(m); }
const mins = (t) => Math.max(0, Math.round((Date.now() - new Date(t)) / 60000));
const dur = (t) => { const m = mins(t); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };
const nn = (m) => String(m).padStart(2, "0");

export async function mountMesas(root) {
  MS.root = root;
  root.innerHTML = `<div class="pagehead"><div><div class="eyebrow">Mesas</div><h2>Controle de mesas</h2><p class="sub">Cada pedido feito pelo QR Code abre a comanda da mesa. Toque numa mesa para ver o que foi pedido, fechar a conta e liberar a mesa para o próximo cliente.</p></div></div>
    <div class="msum" id="mSum"><div class="kpi sk" style="height:84px"></div></div>
    <div class="chips mfil" id="mFil"></div>
    <div class="mgrid" id="mGrid"></div>`;
  if (!document.getElementById("mDr")) document.body.insertAdjacentHTML("beforeend", `<div class="mscrim" id="mScrim"></div><aside class="mdrawer" id="mDr" aria-modal="true" role="dialog"></aside>`);
  document.getElementById("mScrim").onclick = fecharDrawer;
  root.querySelector("#mFil").onclick = (e) => { const b = e.target.closest("[data-f]"); if (b) { MS.filtro = b.dataset.f; renderMesas(); } };
  root.querySelector("#mGrid").onclick = (e) => { const b = e.target.closest("[data-mesa]"); if (b) abrirDrawer(b.dataset.mesa); };
  clearInterval(MS.timer);
  await loadMesas();
  if (abrirMesaDepois) { abrirDrawer(abrirMesaDepois); abrirMesaDepois = null; }
  MS.timer = setInterval(() => { if (!MS.root.isConnected || MS.root.hidden) { clearInterval(MS.timer); return; } if (!document.hidden) loadMesas(); }, 10000);
}
async function loadMesas() {
  const desde = new Date(Date.now() - 16 * 3600e3).toISOString(), ini = new Date(); ini.setHours(0, 0, 0, 0);
  const [cfg, ped, fech, hoje, ch] = await Promise.all([
    C.neon.from("site_config").select("mesas,info").eq("id", 1).single(),
    C.neon.from("pedidos").select("id,created_at,mesa,itens,total,status").eq("origem", "mesa").is("fechamento_id", null).gte("created_at", desde).order("created_at", { ascending: true }).limit(500),
    C.neon.from("fechamentos").select("*").is("liberada_em", null).order("created_at", { ascending: false }).limit(200),
    C.neon.from("fechamentos").select("id,total,mesa").gte("created_at", ini.toISOString()).limit(1000),
    C.neon.from("chamados").select("*").eq("status", "aberto").limit(100),
  ]);
  const err = [cfg, ped, fech, hoje, ch].find((r) => r.error);
  if (err) { MS.root.querySelector("#mGrid").innerHTML = `<div class="msg err">Não foi possível carregar as mesas: ${C.esc(err.error.message)}</div>`; return; }
  MS.n = cfg.data.mesas || 12; MS.tx = cfg.data.info && cfg.data.info.servico != null ? +cfg.data.info.servico : 10; setTaxaServico(MS.tx);
  MS.ped = ped.data; MS.fech = fech.data; MS.hoje = hoje.data; MS.ch = ch.data;
  renderMesas();
  if (MS.aberta && document.getElementById("mDr").classList.contains("show")) renderDrawer(true);
}
function estadoMesa(m) {
  const ped = MS.ped.filter((p) => String(p.mesa) === m);
  const val = ped.filter((p) => p.status !== "cancelado");
  const fech = MS.fech.find((f) => String(f.mesa) === m);
  const ch = MS.ch.filter((c) => String(c.mesa) === m);
  const conta = ch.find((c) => c.tipo === "conta"), garcom = ch.find((c) => c.tipo === "garcom");
  const consumo = val.reduce((a, p) => a + +p.total, 0);
  let st = "livre";
  if (val.length) st = conta ? "conta" : "ocupada"; else if (fech) st = "fechada";
  return { m, st, ped, val, fech, conta, garcom, consumo, desde: val[0] && val[0].created_at,
    prep: val.filter((p) => p.status === "novo" || p.status === "preparando").length, pronto: val.filter((p) => p.status === "pronto").length };
}
function listaMesas() {
  const set = new Set(Array.from({ length: MS.n }, (_, i) => String(i + 1)));
  MS.ped.forEach((p) => p.mesa && set.add(String(p.mesa))); MS.fech.forEach((f) => set.add(String(f.mesa)));
  return [...set].sort((a, b) => (parseInt(a) || 999) - (parseInt(b) || 999) || a.localeCompare(b)).map(estadoMesa);
}
const STM = { livre: "Livre", ocupada: "Ocupada", conta: "Pediu a conta", fechada: "Conta fechada" };
function renderMesas() {
  const R = MS.root, L = listaMesas();
  const c = (s) => L.filter((x) => x.st === s).length, aberto = L.reduce((a, x) => a + x.consumo, 0);
  const fechHoje = MS.hoje.reduce((a, f) => a + +f.total, 0);
  R.querySelector("#mSum").innerHTML = `
    <div class="kpi"><span class="kn">Mesas ocupadas</span><b>${c("ocupada") + c("conta")}<small> de ${L.length}</small></b><div class="mbar"><i style="width:${L.length ? ((c("ocupada") + c("conta")) / L.length) * 100 : 0}%"></i></div></div>
    <div class="kpi"><span class="kn">Pedindo a conta</span><b class="${c("conta") ? "hot" : ""}">${c("conta")}</b><span class="dl neu">${c("fechada")} aguardando liberar</span></div>
    <div class="kpi"><span class="kn">Em aberto nas mesas</span><b>${C.brl(aberto)}</b><span class="dl neu">sem serviço</span></div>
    <div class="kpi"><span class="kn">Fechado hoje</span><b>${C.brl(fechHoje)}</b><span class="dl neu">${MS.hoje.length} conta${MS.hoje.length === 1 ? "" : "s"}</span></div>`;
  const F = [["todas", "Todas", L.length], ["ocupadas", "Ocupadas", c("ocupada") + c("conta")], ["conta", "Pediram a conta", c("conta")], ["fechada", "Para liberar", c("fechada")], ["livre", "Livres", c("livre")]];
  R.querySelector("#mFil").innerHTML = F.map(([k, n, q]) => `<button class="chip ${MS.filtro === k ? "on" : ""}" data-f="${k}">${n}<em>${q}</em></button>`).join("");
  const vis = L.filter((x) => MS.filtro === "todas" || (MS.filtro === "ocupadas" ? x.st === "ocupada" || x.st === "conta" : x.st === MS.filtro));
  C.badge("mesas", c("conta") + c("fechada"));
  R.querySelector("#mGrid").innerHTML = vis.map((x, i) => `<button class="mesa ${x.st}" data-mesa="${C.esc(x.m)}" style="--d:${Math.min(i, 24) * 22}ms">
      <span class="mn"><small>Mesa</small>${C.esc(nn(x.m))}</span>
      <span class="ms">${STM[x.st]}</span>
      ${x.st === "livre" ? `<span class="mi">Pronta para receber</span>` : x.st === "fechada" ? `<span class="mi">${C.brl(x.fech.total)} · ${PAG2[x.fech.pagamento] || "—"}</span><span class="mact">Liberar mesa</span>`
        : `<span class="mv">${C.brl(x.consumo)}</span><span class="mi">há ${dur(x.desde)} · ${x.val.length} pedido${x.val.length === 1 ? "" : "s"}</span>
           <span class="mflags">${x.prep ? `<i class="f-prep">${x.prep} em preparo</i>` : ""}${x.pronto ? `<i class="f-ok">${x.pronto} pronto${x.pronto > 1 ? "s" : ""}</i>` : ""}${x.garcom ? `<i class="f-bell">chamou garçom</i>` : ""}${x.conta && x.conta.pagamento ? `<i class="f-pay">${PAG2[x.conta.pagamento]}</i>` : ""}</span>`}
    </button>`).join("") || `<p class="vazio">Nenhuma mesa neste filtro.</p>`;
}
function abrirDrawer(m) {
  MS.aberta = m; const x = estadoMesa(m);
  MS.form = { servico: x.conta ? x.conta.com_servico !== false : true, pessoas: x.conta ? x.conta.pessoas || 1 : 1, pag: x.conta ? x.conta.pagamento : null, sure: false };
  renderDrawer(); document.getElementById("mScrim").classList.add("show"); document.getElementById("mDr").classList.add("show");
}
function fecharDrawer() { document.getElementById("mScrim").classList.remove("show"); document.getElementById("mDr").classList.remove("show"); MS.aberta = null; }
function agrupar(peds) {
  const g = new Map(); peds.forEach((p) => (p.itens || []).forEach((i) => { const k = i.id + "|" + i.preco; const o = g.get(k) || { nome: i.nome, preco: +i.preco, qtd: 0 }; o.qtd += i.qtd; g.set(k, o); }));
  return [...g.values()].sort((a, b) => b.preco * b.qtd - a.preco * a.qtd);
}
function renderDrawer(refresh) {
  const D = document.getElementById("mDr"), x = estadoMesa(MS.aberta), f = MS.form;
  const head = `<header class="mdh"><span class="mn big ${x.st}"><small>Mesa</small>${C.esc(nn(x.m))}</span><div><b>${STM[x.st]}</b><span>${x.desde ? "Aberta há " + dur(x.desde) : x.st === "fechada" ? "Fechada " + ago(x.fech.created_at) : "Sem pedidos abertos"}</span></div><button class="mx" data-x aria-label="Fechar">✕</button></header>`;
  let body = "";
  if (x.st === "livre") {
    body = `<div class="mempty"><b>Mesa livre</b><p>Quando o cliente pedir pelo QR Code desta mesa, a comanda abre sozinha aqui.</p></div>`;
  } else if (x.st === "fechada") {
    const F = x.fech;
    body = `<div class="mok"><span>✓</span><div><b>Conta fechada · ${C.brl(F.total)}</b>${PAG2[F.pagamento] || "Pagamento não informado"}${F.pessoas > 1 ? ` · ${F.pessoas} pessoas (${C.brl(F.total / F.pessoas)} cada)` : ""}</div></div>
      <h4>Itens</h4><ul class="mitens">${(F.itens || []).map((i) => `<li><em>${i.qtd}×</em>${C.esc(i.nome)}<span>${C.brl(i.preco * i.qtd)}</span></li>`).join("")}</ul>
      <div class="mtot"><div><span>Consumo</span><span>${C.brl(F.consumo)}</span></div><div><span>Serviço</span><span>${C.brl(F.servico)}</span></div><div class="t"><span>Total pago</span><span>${C.brl(F.total)}</span></div></div>
      <div class="macts"><button class="btn btn-gold" data-liberar>Liberar mesa</button><button class="btn btn-ghost" data-print="f">Imprimir conta</button></div>`;
  } else {
    const it = agrupar(x.val), serv = f.servico ? Math.round(x.consumo * MS.tx) / 100 : 0, tot = x.consumo + serv;
    const pend = x.val.filter((p) => p.status !== "entregue").length;
    body = `${x.conta ? `<div class="mcall"><span>🔔</span><div><b>O cliente pediu a conta ${ago(x.conta.created_at)}</b>${x.conta.pagamento ? "Vai pagar com " + PAG2[x.conta.pagamento].toLowerCase() : "Forma de pagamento não escolhida"}${x.conta.pessoas > 1 ? ` · dividir por ${x.conta.pessoas}` : ""}</div></div>` : ""}
      ${x.garcom ? `<div class="mcall bell"><span>🛎</span><div><b>Chamou o garçom ${ago(x.garcom.created_at)}</b><button class="lnk" data-atendi="${x.garcom.id}">Marcar como atendido</button></div></div>` : ""}
      <h4>Pedidos</h4>
      <div class="mpeds">${x.ped.map((p, i) => `<div class="mped ${p.status}"><div class="mpt"><b>Pedido ${i + 1}</b><span class="pst2 ${p.status}">${STL[p.status]}</span><time>${ago(p.created_at)}</time></div>
        <ul class="mitens sm">${(p.itens || []).map((i) => `<li><em>${i.qtd}×</em>${C.esc(i.nome)}<span>${C.brl(i.preco * i.qtd)}</span></li>`).join("")}</ul></div>`).join("")}</div>
      <h4>Conta</h4>
      <ul class="mitens">${it.map((i) => `<li><em>${i.qtd}×</em>${C.esc(i.nome)}<span>${C.brl(i.preco * i.qtd)}</span></li>`).join("")}</ul>
      <div class="mtot">
        <div><span>Consumo</span><span>${C.brl(x.consumo)}</span></div>
        ${MS.tx > 0 ? `<div><label class="switch sm"><input type="checkbox" data-serv ${f.servico ? "checked" : ""}> Serviço (${String(MS.tx).replace(".", ",")}%)</label><span>${C.brl(serv)}</span></div>` : ""}
        <div class="t"><span>Total</span><span>${C.brl(tot)}</span></div>
        <div><span>Dividir por</span><span class="mstep"><button data-pp="-1" ${f.pessoas <= 1 ? "disabled" : ""}>−</button><b>${f.pessoas}</b><button data-pp="1" ${f.pessoas >= 30 ? "disabled" : ""}>+</button>${f.pessoas > 1 ? `<small>${C.brl(tot / f.pessoas)} cada</small>` : ""}</span></div>
      </div>
      <h4>Pagamento</h4>
      <div class="mpag">${Object.entries(PAG2).map(([k, n]) => `<button data-pg="${k}" class="${f.pag === k ? "on" : ""}">${n}</button>`).join("")}</div>
      ${f.sure && pend ? `<p class="mwarn">${pend} pedido${pend > 1 ? "s ainda não foram entregues" : " ainda não foi entregue"}. Ao fechar, ${pend > 1 ? "eles ficam" : "ele fica"} como entregue${pend > 1 ? "s" : ""}.</p>` : ""}
      <div class="macts"><button class="btn btn-gold" data-fechar>${f.sure && pend ? "Fechar mesmo assim" : `Fechar comanda · ${C.brl(tot)}`}</button><button class="btn btn-ghost" data-print="a">Imprimir conta</button></div>`;
  }
  const st = D.scrollTop; D.innerHTML = head + `<div class="mdb">${body}</div>`; if (refresh) D.scrollTop = st;
  D.querySelector("[data-x]").onclick = fecharDrawer;
  D.onclick = async (e) => {
    const t = e.target;
    if (t.closest("[data-pp]")) { f.pessoas = Math.min(30, Math.max(1, f.pessoas + +t.closest("[data-pp]").dataset.pp)); renderDrawer(true); }
    else if (t.closest("[data-pg]")) { f.pag = t.closest("[data-pg]").dataset.pg; renderDrawer(true); }
    else if (t.closest("[data-fechar]")) fecharComanda(t.closest("[data-fechar]"), x);
    else if (t.closest("[data-liberar]")) liberar(t.closest("[data-liberar]"), x);
    else if (t.closest("[data-print]")) imprimir(x, t.closest("[data-print]").dataset.print);
    else if (t.closest("[data-atendi]")) { const b = t.closest("[data-atendi]"); b.disabled = true; await C.neon.from("chamados").update({ status: "atendido" }).eq("id", +b.dataset.atendi); loadMesas(); }
  };
  D.onchange = (e) => { if (e.target.matches("[data-serv]")) { f.servico = e.target.checked; renderDrawer(true); } };
}
async function fecharComanda(btn, x) {
  const f = MS.form, pend = x.val.filter((p) => p.status !== "entregue").length;
  if (!f.pag) { C.toast("Escolha a forma de pagamento.", true); document.querySelector(".mpag").animate([{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "translateX(0)" }], { duration: 300 }); return; }
  if (pend && !f.sure) { f.sure = true; renderDrawer(true); return; }
  btn.disabled = true; btn.textContent = "Fechando…";
  const { data, error } = await C.neon.rpc("fechar_comanda", { p_mesa: x.m, p_pagamento: f.pag, p_servico: !!f.servico, p_pessoas: f.pessoas });
  if (error) { C.toast("Não foi possível fechar: " + error.message, true); btn.disabled = false; renderDrawer(true); return; }
  C.toast(`Mesa ${nn(x.m)} fechada · ${C.brl(data.total)}. Agora é só liberar quando o cliente sair.`);
  await loadMesas(); if (MS.aberta) renderDrawer(); pollPedidos();
}
async function liberar(btn, x) {
  btn.disabled = true; btn.textContent = "Liberando…";
  const { error } = await C.neon.rpc("liberar_mesa", { p_mesa: x.m });
  if (error) { C.toast("Não foi possível liberar: " + error.message, true); btn.disabled = false; btn.textContent = "Liberar mesa"; return; }
  C.toast(`Mesa ${nn(x.m)} liberada. Pronta para o próximo cliente.`);
  fecharDrawer(); loadMesas();
}
function imprimir(x, modo) {
  const f = MS.form, F = modo === "f" ? x.fech : null;
  const itens = F ? F.itens : agrupar(x.val), cons = F ? +F.consumo : x.consumo, serv = F ? +F.servico : f.servico ? Math.round(x.consumo * MS.tx) / 100 : 0, tot = cons + serv, pes = F ? F.pessoas : f.pessoas, pag = F ? F.pagamento : f.pag;
  let el = document.getElementById("recibo"); if (!el) { el = document.createElement("div"); el.id = "recibo"; document.body.appendChild(el); }
  el.innerHTML = `<h1>Katsuya Sushi</h1><p class="c">Mesa ${C.esc(nn(x.m))} · ${new Date().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</p><hr>
    <table>${itens.map((i) => `<tr><td>${i.qtd}× ${C.esc(i.nome)}</td><td>${C.brl(i.preco * i.qtd)}</td></tr>`).join("")}</table><hr>
    <table><tr><td>Consumo</td><td>${C.brl(cons)}</td></tr>${serv ? `<tr><td>Serviço (opcional)</td><td>${C.brl(serv)}</td></tr>` : ""}<tr class="t"><td>Total</td><td>${C.brl(tot)}</td></tr>
    ${pes > 1 ? `<tr><td>Por pessoa (${pes})</td><td>${C.brl(tot / pes)}</td></tr>` : ""}${pag ? `<tr><td>Pagamento</td><td>${PAG2[pag]}</td></tr>` : ""}</table><hr><p class="c">${F ? "Conta paga. " : ""}Obrigado pela visita!</p>`;
  document.body.classList.add("pr-recibo"); setTimeout(() => { print(); document.body.classList.remove("pr-recibo"); }, 60);
}
