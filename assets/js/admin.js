/* =====================================================================
   Katsuya · Painel do cardápio
   - Login gerenciado do Neon (Better Auth). Só e-mails da tabela public.admins editam.
   - Pratos: nome, preço, categoria, textos, visibilidade e ordem.
   - Foto, vídeo de marketing e modelo 3D escaneado de cada prato.
   - Editor do scan: gira, ajusta ao tamanho real, corta a mesa que vem
     junto no scan e gera GLB (Android/Web), USDZ (iPhone) e a foto.
   ===================================================================== */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { USDZExporter } from "three/addons/exporters/USDZExporter.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { unzipSync, zipSync, strFromU8, strToU8 } from "three/addons/libs/fflate.module.js";

import { createClient } from "./vendor/neon-js-0.10.2.mjs";
import { startKoi } from "./koi.js";
import { initExtras, mountDash, mountPedidos, mountReservas, mountRestaurante, mountMesas, startPedidosWatch, refreshResBadge, metricasCache } from "./admin-extra.js";

const CFG = window.KATSUYA_CFG;
// Login pelo próprio site (cookie de 1ª parte, funciona no Safari/iPhone) + Data API do Neon.
// Fora da Vercel (ex.: localhost) não há o repasse, então fala direto com o Neon.
const viaSite = /\.vercel\.app$|katsuya/.test(location.hostname) && !/^localhost$|^127\./.test(location.hostname);
const neon = createClient({ auth: { url: viaSite ? location.origin + CFG.authProxy : CFG.authUrl }, dataApi: { url: CFG.dataApiUrl } });
const CATS = [["entradas", "Entradas"], ["sushi", "Sushi & Sashimi"], ["quentes", "Pratos quentes"], ["lamen", "Lámen"], ["sobremesas", "Sobremesas"], ["bebidas", "Bebidas"]];
const P3D = [["", "Nenhum (só foto)"], ["guioza", "Guioza"], ["karaage", "Karaage"], ["edamame", "Edamame"], ["sunomono", "Sunomono"], ["sashimi", "Sashimi"], ["uramaki", "Uramaki"], ["temaki", "Temaki"], ["yakisoba", "Yakisoba"], ["salmao", "Salmão grelhado"], ["misso", "Lámen de missô"], ["harumaki", "Harumaki"], ["mochi", "Mochi"], ["lata", "Lata"], ["cha", "Chá gelado"], ["saque", "Saquê"], ["generico", "Prato com tampa"]];
const MAX_VIDEO = 100 * 1024 * 1024; // Neon Object Storage (5 GB no plano grátis)

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const mb = (n) => (n / 1048576).toFixed(1).replace(".", ",") + " MB";
let tt; function toast(m, err = false) { const t = $("#toast"); t.textContent = m; t.classList.toggle("err", err); t.classList.add("show"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("show"), err ? 5000 : 2600); }
const show = (id) => ["vLogin", "vNoAccess", "vApp"].forEach((v) => ($("#" + v).hidden = v !== id));
const absUrl = (u) => (!u ? "" : /^(https?:|blob:|data:)/.test(u) ? u : new URL(u, location.href).href);

/* ============================================================ LOGIN */
// entrar | criar | codigo (confirmar e-mail) | esqueci (código + nova senha)
let mode = "entrar"; const pend = { email: "", password: "" };
const errText = (e) => String(e?.code || e?.error?.code || "") + " " + String(e?.message || e?.error?.message || e || "");
function setMode(m) {
  mode = m;
  const T = { entrar: ["Painel do Katsuya", "Entre para editar o cardápio, os modelos 3D e os vídeos dos pratos.", "Entrar"],
              criar: ["Primeiro acesso", "Crie a senha do painel. Depois você recebe um código no e-mail para confirmar.", "Criar senha"],
              codigo: ["Confirme seu e-mail", "Digite o código de 6 números que enviamos para o seu e-mail.", "Confirmar e entrar"],
              esqueci: ["Nova senha", "Digite o código que enviamos para o seu e-mail e a nova senha.", "Salvar nova senha"] }[m];
  $("#lTitle").textContent = T[0]; $("#lSub").textContent = T[1]; $("#lGo").textContent = T[2];
  $("#lEmailWrap").hidden = m === "codigo"; $("#lEmail").required = m !== "codigo";
  $("#lCodeWrap").hidden = !(m === "codigo" || m === "esqueci"); $("#lCode").required = !$("#lCodeWrap").hidden; $("#lCode").value = "";
  $("#lPassWrap").hidden = m === "codigo"; $("#lPass").required = m !== "codigo";
  $("#lPassLabel").textContent = m === "esqueci" ? "Nova senha" : "Senha";
  $("#lMode").textContent = m === "entrar" ? "Primeiro acesso? Criar minha senha" : "Voltar para entrar";
  $("#lForgot").hidden = m !== "entrar";
  $("#lResend").hidden = !(m === "codigo" || m === "esqueci");
  $("#lPass").autocomplete = m === "entrar" ? "current-password" : "new-password";
  msg("");
}
function msg(t, kind = "info") { const m = $("#lMsg"); m.hidden = !t; m.className = "msg " + kind; m.textContent = t; }
$("#lMode").onclick = () => setMode(mode === "entrar" ? "criar" : "entrar");
$("#lResend").onclick = async () => {
  const email = pend.email || $("#lEmail").value.trim(); if (!email) return;
  try { await neon.auth.emailOtp.sendVerificationOtp({ email, type: mode === "esqueci" ? "forget-password" : "email-verification" }); msg(`Enviamos um código novo para ${email}.`, "ok"); }
  catch (e) { msg("Não foi possível reenviar agora. Espere 1 minuto e tente de novo.", "err"); }
};
$("#lForgot").onclick = async () => {
  const email = $("#lEmail").value.trim(); if (!email) { msg("Digite seu e-mail acima e toque de novo em Esqueci a senha.", "err"); $("#lEmail").focus(); return; }
  try {
    await neon.auth.emailOtp.sendVerificationOtp({ email, type: "forget-password" });
    pend.email = email; setMode("esqueci"); $("#lEmail").value = email;
    msg(`Enviamos um código para ${email}. Ele chega em até 1 minuto (confira o spam).`, "ok");
  } catch (e) { msg("Não foi possível enviar o código. Tente de novo em alguns minutos.", "err"); }
};
async function entrar(email, password) {
  await neon.auth.signIn.email({ email, password });
  await boot();
}
$("#loginForm").onsubmit = async (e) => {
  e.preventDefault(); $("#lGo").disabled = true;
  const email = $("#lEmail").value.trim(), password = $("#lPass").value, otp = $("#lCode").value.trim();
  try {
    if (mode === "entrar") {
      try { await entrar(email, password); }
      catch (err) {
        if (/verif/i.test(errText(err))) { // e-mail ainda não confirmado: o Neon manda um código novo
          Object.assign(pend, { email, password }); setMode("codigo");
          msg(`Falta confirmar o e-mail. Enviamos um código para ${email}.`, "info");
        } else msg("E-mail ou senha incorretos.", "err");
      }
    } else if (mode === "criar") {
      try {
        await neon.auth.signUp.email({ email, password, name: "Admin Katsuya" });
        Object.assign(pend, { email, password }); setMode("codigo");
        msg(`Enviamos um código de confirmação para ${email}. Ele chega em até 1 minuto (confira o spam).`, "ok");
      } catch (err) {
        const t = errText(err);
        msg(/exist|already/i.test(t) ? "Este e-mail já tem senha. Use Entrar ou Esqueci a senha." : /password/i.test(t) ? "Use uma senha com pelo menos 8 caracteres." : "Não foi possível criar: " + t.trim(), "err");
      }
    } else if (mode === "codigo") {
      let falhou = null;
      try { await neon.auth.emailOtp.verifyEmail({ email: pend.email, otp }); } catch (err) { falhou = err; }
      // mesmo que a confirmação responda com erro, tenta entrar: se o e-mail já foi confirmado, o login passa
      try { await entrar(pend.email, pend.password); return; }
      catch (err) {
        if (falhou) msg("Código incorreto ou vencido. Confira o último e-mail que chegou, ou toque em Reenviar código.", "err");
        else { setMode("entrar"); $("#lEmail").value = pend.email; msg("E-mail confirmado! Agora entre com a sua senha.", "ok"); }
      }
    } else if (mode === "esqueci") {
      try { await neon.auth.emailOtp.resetPassword({ email: pend.email || email, otp, password }); }
      catch (err) { msg(/password/i.test(errText(err)) && !/otp|code/i.test(errText(err)) ? "Use uma senha com pelo menos 8 caracteres." : "Código incorreto ou vencido. Peça um novo em Esqueci a senha.", "err"); return; }
      try { await entrar(pend.email || email, password); } catch (err) { setMode("entrar"); msg("Senha trocada. Agora entre com a nova senha.", "ok"); }
    }
  } finally { $("#lGo").disabled = false; }
};
$("#naRetry").onclick = () => { booted = null; boot(); };
$("#naOut").onclick = $("#out").onclick = async () => { try { await neon.auth.signOut(); } catch (e) {} booted = null; boot(); };

/* JWT da sessão (vai para a Function de envio de arquivos) */
async function jwt() {
  const { data } = await neon.auth.getSession();
  const t = data?.session?.token;
  if (!t) throw new Error("sessão expirada, entre de novo");
  return t;
}

let booted = null, koiTop = null;
/* ---------- abas do painel ---------- */
const TABS = { visao: mountDash, pedidos: mountPedidos, mesas: mountMesas, reservas: mountReservas, cardapio: null, restaurante: mountRestaurante };
let tabAtual = null;
function goTab(k) {
  if (!(k in TABS)) k = "visao";
  document.querySelectorAll("#mDr.show,#mScrim.show").forEach((e) => e.classList.remove("show"));
  document.querySelectorAll("#nav [data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === k));
  document.querySelectorAll("[data-tabsec]").forEach((t) => (t.hidden = t.dataset.tabsec !== k));
  if (tabAtual !== k) { const sec = $("#tab-" + k); sec.style.animation = "none"; void sec.offsetWidth; sec.style.animation = ""; window.scrollTo(0, 0); }
  tabAtual = k; if (TABS[k]) TABS[k]($("#tab-" + k));
  if (location.hash.slice(1) !== k) history.replaceState(null, "", "#" + k);
}
$("#nav").onclick = (e) => { const b = e.target.closest("[data-tab]"); if (b) goTab(b.dataset.tab); };
addEventListener("hashchange", () => { const k = location.hash.slice(1); if (booted && k in TABS && k !== tabAtual) goTab(k); });
function badge(k, n) { const el = document.querySelector(`[data-badge="${k}"]`); if (!el) return; const was = el.textContent; el.hidden = !n; el.textContent = n > 99 ? "99+" : String(n || ""); if (n && was !== el.textContent) { el.style.animation = "none"; void el.offsetWidth; el.style.animation = ""; } }
async function boot() {
  let data = null; try { ({ data } = await neon.auth.getSession()); } catch (e) {}
  const user = data?.user;
  if (!user) { booted = null; show("vLogin"); if (mode !== "codigo" && mode !== "esqueci") setMode("entrar"); return; }
  if (booted === user.id) return;
  // logo após confirmar a conta o Neon às vezes leva alguns segundos para reconhecer o admin: tenta de novo antes de recusar
  let ok = false, error = null;
  for (let i = 0; i < 5 && ok !== true; i++) {
    if (i) await new Promise((r) => setTimeout(r, 600 * i));
    ({ data: ok, error } = await neon.rpc("is_admin"));
  }
  if (error || ok !== true) { show("vNoAccess"); $("#naText").textContent = `O e-mail ${user.email} não está liberado para editar o cardápio.`; return; }
  booted = user.id; $("#who").textContent = user.email; show("vApp");
  if (!koiTop) koiTop = startKoi($("#koiTop"), { pond: false });
  initExtras({ neon, toast, esc, brl, $, abs: absUrl, badge, goTab: (k) => goTab(k), editPrato: (id) => { goTab("cardapio"); const p = pratos.find((x) => x.id === id); if (p) openEditor(p); } });
  await loadPratos(); startPedidosWatch(); refreshResBadge();
  goTab((location.hash.slice(1) in TABS) ? location.hash.slice(1) : "visao");
}

/* ============================================================ LISTA */
let pratos = [], sel = null, catF = "", q = "";
async function loadPratos() {
  const { data, error } = await neon.from("pratos").select("*").order("ordem").order("nome");
  if (error) { toast("Não foi possível carregar o cardápio: " + error.message, true); return; }
  pratos = data; renderList(); if (sel) { const p = pratos.find((x) => x.id === sel); if (p) openEditor(p); }
}
$("#catsel").innerHTML = [["", "Todos"], ...CATS].map(([id, n]) => `<button class="chip ${id === "" ? "on" : ""}" data-c="${id}">${n}</button>`).join("");
$("#catsel").onclick = (e) => { const b = e.target.closest("[data-c]"); if (!b) return; catF = b.dataset.c; $("#catsel").querySelectorAll(".chip").forEach((c) => c.classList.toggle("on", c === b)); renderList(); };
$("#busca").oninput = (e) => { q = e.target.value.trim().toLowerCase(); renderList(); };
function renderList() {
  const l = pratos.filter((p) => (!catF || p.cat === catF) && (!q || p.nome.toLowerCase().includes(q)));
  $("#lista").innerHTML = l.map((p) => `<button class="li ${p.id === sel ? "on" : ""}" data-id="${esc(p.id)}">
    <span class="th">${p.img_url ? `<img src="${esc(absUrl(p.img_url))}" alt="" loading="lazy">` : esc(p.kj || p.nome[0])}</span>
    <span class="tx"><b>${esc(p.nome)}</b><span>${p.preco_promo != null ? `<s style="opacity:.6">${brl(p.preco)}</s> ${brl(p.preco_promo)}` : brl(p.preco)} · ${esc((CATS.find((c) => c[0] === p.cat) || ["", p.cat])[1])}</span>
    <span class="pills">${p.disponivel === false ? '<span class="pill out">Esgotado</span>' : ""}${p.preco_promo != null ? '<span class="pill promo">Promoção</span>' : ""}${p.destaque ? '<span class="pill g">Destaque</span>' : ""}${p.model_url ? '<span class="pill g">3D escaneado</span>' : p.p3d ? '<span class="pill">3D desenhado</span>' : ""}${p.video_url ? '<span class="pill r">Vídeo</span>' : ""}${p.visivel ? "" : '<span class="pill off">Oculto</span>'}</span></span>
    <span class="quick" title="${p.disponivel === false ? "Esgotado hoje: toque para voltar a vender" : "Disponível hoje: toque para marcar como esgotado"}"><span class="tgl ${p.disponivel === false ? "" : "on"}" data-tgl="${esc(p.id)}" role="switch" aria-checked="${p.disponivel !== false}" aria-label="Disponível hoje"></span></span></button>`).join("") || `<p class="help" style="color:var(--mute)">Nenhum prato encontrado.</p>`;
}
$("#lista").onclick = async (e) => {
  const t = e.target.closest("[data-tgl]");
  if (t) { // esgotado hoje / disponível, sem abrir o prato
    e.stopPropagation(); const p = pratos.find((x) => x.id === t.dataset.tgl); const novo = p.disponivel === false;
    t.classList.toggle("on", novo);
    const { error } = await neon.from("pratos").update({ disponivel: novo }).eq("id", p.id);
    if (error) { t.classList.toggle("on", !novo); toast("Não foi possível alterar: " + error.message, true); return; }
    p.disponivel = novo; if (cur && cur.id === p.id) cur.disponivel = novo; renderList();
    toast(novo ? `${p.nome} voltou ao cardápio.` : `${p.nome} marcado como esgotado hoje.`); return;
  }
  const b = e.target.closest("[data-id]"); if (b) { const p = pratos.find((x) => x.id === b.dataset.id); openEditor(p); }
};
$("#novo").onclick = () => openEditor(null);

/* ============================================================ EDITOR */
const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
let cur = null; // prato em edição
function openEditor(p) {
  disposeScan();
  cur = p ? { ...p } : { id: null, nome: "", cat: catF || "quentes", preco: 0, sub: "", curto: "", descricao: "", kj: "", tags: [], ingredientes: [], visivel: true, ordem: (pratos.at(-1)?.ordem || 0) + 10, p3d: "" };
  sel = cur.id; renderList(); document.body.classList.add("editing"); window.scrollTo(0, 0);
  const novo = !cur.id;
  $("#ed").innerHTML = `
  <div class="edh"><button class="btn btn-ghost btn-sm back" id="voltar">← Pratos</button><h2>${novo ? "Novo prato" : esc(cur.nome)}</h2>
    ${novo ? "" : `<a class="btn btn-ghost btn-sm" href="./#cardapio" target="_blank" rel="noopener">Ver no cardápio</a>`}</div>
  ${novo ? "" : statsHTML(cur.id)}

  <form class="box" id="fInfo">
    <h3>Informações</h3>
    <div class="row3"><label class="f">Nome do prato<input id="fNome" required value="${esc(cur.nome)}" placeholder="Ex.: Combinado Katsuya"></label>
      <label class="f">Preço (R$)<input id="fPreco" inputmode="decimal" required value="${String(cur.preco ?? "").replace(".", ",")}"></label>
      <label class="f">Categoria<select id="fCat">${CATS.map(([id, n]) => `<option value="${id}" ${id === cur.cat ? "selected" : ""}>${n}</option>`).join("")}</select></label></div>
    <div class="row3"><label class="f">Subtítulo<input id="fSub" value="${esc(cur.sub)}" placeholder="Ex.: 12 peças"></label>
      <label class="f">Preço promocional<input id="fPromo" inputmode="decimal" value="${cur.preco_promo != null ? String(cur.preco_promo).replace(".", ",") : ""}" placeholder="vazio = sem promoção"></label>
      <label class="f">Ideograma (sem foto)<input id="fKj" value="${esc(cur.kj)}" maxlength="4" placeholder="Ex.: 餃子"></label></div>
    <label class="f">Descrição curta (lista do cardápio)<input id="fCurto" value="${esc(cur.curto)}" maxlength="140"></label>
    <label class="f">Descrição completa (detalhe do prato)<textarea id="fDesc">${esc(cur.descricao)}</textarea></label>
    <div class="row"><label class="f">Ingredientes (separe por vírgula)<input id="fIng" value="${esc((cur.ingredientes || []).join(", "))}"></label>
      <label class="f">Selos (separe por vírgula)<input id="fTags" value="${esc((cur.tags || []).join(", "))}" placeholder="Mais pedido, Vegetariano"></label></div>
    <div class="row"><label class="f">Ordem no cardápio (menor aparece antes)<input id="fOrdem" type="number" value="${cur.ordem ?? 100}"></label>
      <label class="f">Modelo 3D desenhado (usado na Mesa 3D se não houver scan)<select id="fP3d">${P3D.map(([v, n]) => `<option value="${v}" ${v === (cur.p3d || "") ? "selected" : ""}>${n}</option>`).join("")}</select></label></div>
    <label class="switch"><input type="checkbox" id="fVis" ${cur.visivel ? "checked" : ""}> Mostrar no cardápio para os clientes</label>
    <label class="switch"><input type="checkbox" id="fDisp" ${cur.disponivel !== false ? "checked" : ""}> Disponível hoje (desligado: aparece como "Esgotado hoje")</label>
    <label class="switch"><input type="checkbox" id="fDest" ${cur.destaque ? "checked" : ""}> Destaque no topo do cardápio</label>
    <div class="actions"><button class="btn btn-gold" type="submit">${novo ? "Criar prato" : "Salvar informações"}</button>
      ${novo ? "" : `<button class="btn btn-red" type="button" id="apagar">Excluir prato</button>`}</div>
  </form>
  ${novo ? `<p class="help" style="color:var(--mute)">Depois de criar o prato você poderá enviar a foto, o vídeo e o modelo 3D escaneado.</p>` : midiaHTML()}`;
  $("#voltar").onclick = () => { document.body.classList.remove("editing"); disposeScan(); };
  $("#fInfo").onsubmit = saveInfo;
  if (!novo) { $("#apagar").onclick = apagar; wireMidia(); }
}

function statsHTML(id) {
  const m = metricasCache(); const r = m && (m.pratos || []).find((x) => x.id === id);
  if (!r) return "";
  const nfx = (v) => Number(v || 0).toLocaleString("pt-BR");
  return `<section class="box"><h3>Desempenho <span class="n">últimos ${m.dias} dia(s), da Visão geral</span></h3><div class="pstats">
    <span><b>${nfx(r.ver_prato)}</b>vezes aberto</span><span><b>${nfx(r.ver_3d)}</b>vistas em 3D</span><span><b>${nfx(r.abrir_ar)}</b>na mesa (AR)</span>
    <span><b>${nfx(r.ver_video)}</b>vídeos vistos</span><span><b>${nfx(r.add_carrinho)}</b>colocado no pedido</span><span><b>${nfx(r.vendidos)}</b>vendidos</span><span><b>${brl(r.receita)}</b>receita</span></div></section>`;
}

async function saveInfo(e) {
  e.preventDefault();
  const preco = parseFloat($("#fPreco").value.replace(/\./g, "").replace(",", "."));
  if (isNaN(preco)) { toast("Preço inválido. Use por exemplo 49,90", true); $("#fPreco").focus(); return; }
  const list = (v) => v.split(",").map((s) => s.trim()).filter(Boolean);
  const row = { nome: $("#fNome").value.trim(), preco, cat: $("#fCat").value, sub: $("#fSub").value.trim() || null, kj: $("#fKj").value.trim() || null,
    curto: $("#fCurto").value.trim() || null, descricao: $("#fDesc").value.trim() || null, ingredientes: list($("#fIng").value), tags: list($("#fTags").value),
    ordem: parseInt($("#fOrdem").value || "100", 10), p3d: $("#fP3d").value || null, visivel: $("#fVis").checked,
    disponivel: $("#fDisp").checked, destaque: $("#fDest").checked, preco_promo: null };
  const pr = $("#fPromo").value.trim();
  if (pr) { const v = parseFloat(pr.replace(/\./g, "").replace(",", ".")); if (isNaN(v) || v <= 0 || v >= preco) { toast("O preço promocional precisa ser menor que o preço normal.", true); $("#fPromo").focus(); return; } row.preco_promo = v; }
  let res;
  if (!cur.id) { row.id = slug(row.nome) + "-" + Math.random().toString(36).slice(2, 6); res = await neon.from("pratos").insert(row).select().single(); }
  else res = await neon.from("pratos").update(row).eq("id", cur.id).select().single();
  if (res.error) { toast("Não foi possível salvar: " + res.error.message, true); return; }
  toast(cur.id ? "Informações salvas. Já aparecem no cardápio." : "Prato criado. Agora envie a foto, o vídeo e o modelo 3D.");
  sel = res.data.id; await loadPratos();
}
async function apagar() {
  const b = $("#apagar");
  if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Toque de novo para excluir de vez"; setTimeout(() => { b.dataset.sure = ""; b.textContent = "Excluir prato"; }, 4000); return; }
  const { error } = await neon.from("pratos").delete().eq("id", cur.id);
  if (error) { toast("Não foi possível excluir: " + error.message, true); return; }
  await removeFolder(cur.id);
  toast("Prato excluído."); sel = null; $("#ed").innerHTML = `<div class="empty">Prato excluído.</div>`; document.body.classList.remove("editing"); await loadPratos();
}

/* ------------------------------------------------ armazenamento (Neon Object Storage) */
async function midiaFn(body) {
  const r = await fetch(CFG.midiaFn, { method: "POST", headers: { Authorization: "Bearer " + (await jwt()), "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "falha " + r.status);
  return j;
}
const safeName = (n) => n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "-").slice(-80);
async function upload(file, name, type, onProg) {
  const key = `pratos/${cur.id}/${Date.now()}-${safeName(name)}`;
  const { url, publicUrl, headers } = await midiaFn({ action: "presign", key, contentType: type });
  await new Promise((ok, no) => { // XHR para mostrar o progresso de vídeos grandes
    const x = new XMLHttpRequest(); x.open("PUT", url);
    Object.entries(headers || {}).forEach(([k, v]) => x.setRequestHeader(k, v));
    x.upload.onprogress = (e) => e.lengthComputable && onProg && onProg(e.loaded / e.total);
    x.onload = () => (x.status >= 200 && x.status < 300 ? ok() : no(new Error("o armazenamento recusou o arquivo (" + x.status + ")")));
    x.onerror = () => no(new Error("conexão caiu durante o envio")); x.send(file);
  });
  onProg && onProg(1);
  return publicUrl;
}
const ownKey = (url) => (url && url.startsWith(CFG.storageBase) ? decodeURIComponent(url.slice(CFG.storageBase.length)) : null);
async function removeFiles(...urls) { const keys = urls.map(ownKey).filter(Boolean); if (keys.length) try { await midiaFn({ action: "delete", keys }); } catch (e) { console.warn(e); } }
async function removeFolder(id) { try { await midiaFn({ action: "deletePrefix", prefix: `pratos/${id}/` }); } catch (e) { console.warn(e); } }
async function patch(fields) {
  const { data, error } = await neon.from("pratos").update(fields).eq("id", cur.id).select().single();
  if (error) throw new Error(error.message);
  Object.assign(cur, data); const i = pratos.findIndex((p) => p.id === cur.id); if (i >= 0) pratos[i] = { ...data }; renderList(); return data;
}

/* ------------------------------------------------ foto, vídeo, 3D */
function midiaHTML() {
  return `
  <section class="box">
    <h3>Foto do prato <span class="n">aparece no cardápio e na lista</span></h3>
    <div class="media"><div class="prev" id="phPrev">${cur.img_url ? `<img src="${esc(absUrl(cur.img_url))}" alt="">` : "Sem foto"}</div>
      <div style="display:grid;gap:10px"><label class="drop" id="phDrop"><input type="file" accept="image/*" id="phIn"><b>Escolher foto</b>JPG, PNG ou WEBP. Fundo transparente (PNG) fica mais bonito no cardápio.</label>
      <p class="help">Quando você publica um modelo escaneado, o painel pode gerar a foto automaticamente a partir dele.</p>
      ${cur.img_url ? `<div class="actions"><button class="btn btn-ghost btn-sm" id="phDel">Remover foto</button></div>` : ""}</div></div>
  </section>

  <section class="box">
    <h3>Vídeo de marketing <span class="n">o cliente assiste no detalhe do prato</span></h3>
    <div class="media"><div class="prev wide" id="vdPrev" style="aspect-ratio:9/16;max-height:360px">${cur.video_url ? `<video src="${esc(absUrl(cur.video_url))}" poster="${esc(absUrl(cur.video_poster_url))}" controls playsinline muted preload="metadata"></video>` : "Sem vídeo"}</div>
      <div style="display:grid;gap:10px;align-content:start"><label class="drop" id="vdDrop"><input type="file" accept="video/mp4,video/webm,video/quicktime" id="vdIn"><b>Escolher vídeo</b>MP4 (recomendado), MOV ou WEBM, até 100 MB.<br>Vertical (9:16) ou horizontal funcionam.</label>
      <div class="bar" id="vdBar" hidden><i></i></div><div class="msg info" id="vdMsg" hidden></div>
      <p class="help">Dica: exporte em 1080p, 15 a 30 segundos, sem áudio importante (no cardápio o vídeo começa sem som; o cliente pode ligar). No CapCut: Exportar → 1080p, 30 fps.</p>
      ${cur.video_url ? `<div class="actions"><button class="btn btn-ghost btn-sm" id="vdDel">Remover vídeo</button></div>` : ""}</div></div>
  </section>

  <section class="box" id="sc">
    <h3>Modelo 3D escaneado <span class="n">aparece em 3D, na Mesa 3D e na câmera (AR)</span></h3>
    <details class="how"><summary>Como escanear um prato (5 minutos)</summary><ol>
      <li>Instale um app de escaneamento 3D no celular: <b>Polycam</b>, <b>KIRI Engine</b>, <b>Scaniverse</b> ou <b>Luma AI</b> (todos têm versão grátis).</li>
      <li>Monte o prato do jeito que sai da cozinha, numa mesa lisa e com <b>luz clara e sem sombra forte</b> (perto de uma janela, sem sol direto). Evite mesa da mesma cor do prato.</li>
      <li>Escolha o modo <b>Objeto / Photo mode</b>. Dê <b>3 voltas</b> em volta do prato: uma baixa, uma na altura de 45° e uma de cima. Não mexa no prato durante o scan.</li>
      <li>Molho e caldo brilhante às vezes saem com falhas: escaneie com o prato recém-montado e sem vapor.</li>
      <li>Quando terminar o processamento, <b>exporte em GLB</b> (às vezes chamado glTF binário). Prefira a qualidade média: até uns 30 MB.</li>
      <li>Envie o arquivo aqui embaixo, ajuste o tamanho real e corte a mesa que veio junto. O painel gera sozinho as versões para iPhone e Android.</li></ol></details>
    <div class="media" id="scCur"><div class="prev">${cur.model_url ? `<model-viewer class="mvprev" src="${esc(absUrl(cur.model_url))}" alt="Modelo 3D publicado" camera-controls auto-rotate rotation-per-second="18deg" shadow-intensity="1" environment-image="neutral" interaction-prompt="none" touch-action="pan-y"></model-viewer>` : "Sem modelo escaneado"}</div>
      <div style="display:grid;gap:10px;align-content:start">
        <p class="help">${cur.model_url ? `Este prato tem um modelo 3D publicado${cur.ios_url ? " (Android e iPhone)" : ""}. Envie um novo scan para substituir, ou abra o atual para ajustar.` : cur.p3d ? "Hoje este prato usa o modelo 3D desenhado. Ao publicar um scan, ele passa a usar o scan." : "Este prato ainda não tem 3D."}</p>
        <label class="drop" id="scDrop"><input type="file" accept=".glb,model/gltf-binary" id="scIn"><b>Escolher arquivo do scan (.glb)</b>Arraste aqui ou toque para escolher.</label>
        <div class="actions">${cur.model_url ? `<button class="btn btn-ghost btn-sm" id="scEdit">Ajustar o modelo atual</button><button class="btn btn-ghost btn-sm" id="scDel">Remover modelo</button>` : ""}</div>
      </div></div>
    <div id="scEditor" hidden></div>
  </section>`;
}
function wireMidia() {
  dropZone($("#phDrop"), $("#phIn"), onFoto);
  dropZone($("#vdDrop"), $("#vdIn"), onVideo);
  dropZone($("#scDrop"), $("#scIn"), (f) => openScan(f));
  $("#phDel") && ($("#phDel").onclick = async () => { await removeFiles(cur.img_url); await patch({ img_url: null }); toast("Foto removida."); openEditor(cur); });
  $("#vdDel") && ($("#vdDel").onclick = async () => { await removeFiles(cur.video_url, cur.video_poster_url); await patch({ video_url: null, video_poster_url: null }); toast("Vídeo removido."); openEditor(cur); });
  $("#scDel") && ($("#scDel").onclick = async (e) => {
    const b = e.target; if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Toque de novo para remover"; return; }
    await removeFiles(cur.model_url, cur.ios_url); await patch({ model_url: null, ios_url: null }); toast(cur.p3d ? "Modelo removido. O prato volta a usar o 3D desenhado." : "Modelo removido."); openEditor(cur);
  });
  $("#scEdit") && ($("#scEdit").onclick = () => openScan(absUrl(cur.model_url)));
}
function dropZone(zone, input, fn) {
  input.onchange = () => input.files[0] && fn(input.files[0]);
  zone.ondragover = (e) => { e.preventDefault(); zone.classList.add("over"); };
  zone.ondragleave = () => zone.classList.remove("over");
  zone.ondrop = (e) => { e.preventDefault(); zone.classList.remove("over"); const f = e.dataTransfer.files[0]; f && fn(f); };
}

/* foto: reduz para 1000 px mantendo transparência */
async function shrinkImage(file, max = 1000) {
  const bmp = await createImageBitmap(file); const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  let blob = await new Promise((r) => c.toBlob(r, "image/webp", 0.86));
  if (!blob || blob.type !== "image/webp") blob = await new Promise((r) => c.toBlob(r, file.type === "image/jpeg" ? "image/jpeg" : "image/png", 0.88));
  return blob;
}
async function onFoto(file) {
  if (!file.type.startsWith("image/")) { toast("Escolha uma imagem (JPG, PNG ou WEBP).", true); return; }
  try {
    $("#phPrev").innerHTML = "Enviando…";
    const blob = await shrinkImage(file); const ext = blob.type.split("/")[1];
    const old = cur.img_url; const url = await upload(blob, "foto." + ext, blob.type);
    await patch({ img_url: url }); if (old && old !== url) removeFiles(old);
    toast("Foto publicada no cardápio."); openEditor(cur);
  } catch (e) { toast("Não foi possível enviar a foto: " + e.message, true); openEditor(cur); }
}

/* vídeo: confere tamanho, tira um quadro para capa e envia */
function videoPoster(file) {
  return new Promise((res) => {
    const v = document.createElement("video"); v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = URL.createObjectURL(file);
    const done = (b) => { URL.revokeObjectURL(v.src); res(b); };
    v.onloadedmetadata = () => { v.currentTime = Math.min(1.2, (v.duration || 2) / 3); };
    v.onseeked = () => { try { const c = document.createElement("canvas"), k = Math.min(1, 1080 / Math.max(v.videoWidth, v.videoHeight)); c.width = v.videoWidth * k; c.height = v.videoHeight * k; c.getContext("2d").drawImage(v, 0, 0, c.width, c.height); c.toBlob((b) => done({ blob: b, w: v.videoWidth, h: v.videoHeight, dur: v.duration }), "image/jpeg", 0.85); } catch (e) { done(null); } };
    v.onerror = () => done(null); setTimeout(() => done(null), 15000);
  });
}
async function onVideo(file) {
  const m = $("#vdMsg"), bar = $("#vdBar");
  if (!file.type.startsWith("video/")) { toast("Escolha um arquivo de vídeo (MP4, MOV ou WEBM).", true); return; }
  if (file.size > MAX_VIDEO) { m.hidden = false; m.className = "msg err"; m.textContent = `Este vídeo tem ${mb(file.size)}. O limite é 100 MB. Exporte de novo em 1080p (no CapCut: Exportar → 1080p, 30 fps) ou encurte para até 30 segundos.`; return; }
  m.hidden = false; m.className = "msg info"; m.textContent = `Enviando ${file.name} (${mb(file.size)})… não feche esta página.`; bar.hidden = false; bar.firstElementChild.style.width = "8%";
  try {
    const pos = await videoPoster(file);
    const type = /^video\/(mp4|webm|quicktime)$/.test(file.type) ? file.type : "video/mp4", ext = (file.name.split(".").pop() || "mp4").toLowerCase();
    const old = [cur.video_url, cur.video_poster_url];
    const url = await upload(file, "video." + ext, type, (p) => { bar.firstElementChild.style.width = Math.max(8, p * 96) + "%"; m.textContent = `Enviando ${file.name}: ${Math.round(p * 100)}% de ${mb(file.size)}… não feche esta página.`; });
    const purl = pos && pos.blob ? await upload(pos.blob, "capa-video.jpg", "image/jpeg") : null;
    await patch({ video_url: url, video_poster_url: purl }); removeFiles(...old);
    toast("Vídeo publicado. Já aparece no detalhe do prato."); openEditor(cur);
  } catch (e) { bar.hidden = true; m.className = "msg err"; m.textContent = "Não foi possível enviar o vídeo: " + e.message; }
}

/* ============================================================ EDITOR DO SCAN */
let SC = null; // estado do editor 3D
function disposeScan() { if (SC) { SC.stop(); SC = null; } }

const loader = new GLTFLoader();
const draco = new DRACOLoader(); draco.setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/");
loader.setDRACOLoader(draco); loader.setMeshoptDecoder(MeshoptDecoder);

async function openScan(src) {
  disposeScan();
  const box = $("#scEditor"); box.hidden = false;
  box.innerHTML = `<div class="msg info">Abrindo o modelo…</div>`;
  let buf, name = "scan.glb";
  try {
    if (typeof src === "string") { const r = await fetch(src); if (!r.ok) throw new Error("download " + r.status); buf = await r.arrayBuffer(); }
    else {
      name = src.name; if (!/\.glb$/i.test(name)) throw new Error("o arquivo precisa ser .glb. No app de scan, exporte em GLB (glTF binário).");
      if (src.size > 120 * 1048576) throw new Error(`o arquivo tem ${mb(src.size)}. Exporte o scan em qualidade média (até uns 30 MB).`);
      buf = await src.arrayBuffer();
    }
    const gltf = await loader.parseAsync(buf, "");
    SC = scanEditor(box, gltf.scene, { fromCurrent: typeof src === "string", bytes: buf.byteLength });
  } catch (e) { box.innerHTML = `<div class="msg err">Não foi possível abrir o modelo: ${esc(e.message)}</div>`; }
}

function scanEditor(box, original, { fromCurrent }) {
  box.innerHTML = `
    <div class="v3d" id="scView"><canvas></canvas><div class="hud" id="scHud"></div></div>
    <div class="ctrls">
      <div class="ctrl"><div class="lab">Girar o modelo (se veio deitado ou de cabeça para baixo)</div>
        <div class="rotbtns"><button class="btn btn-ghost btn-sm" data-r="x">↻ Frente/trás</button><button class="btn btn-ghost btn-sm" data-r="z">↻ Lados</button><button class="btn btn-ghost btn-sm" data-r="flip">Virar de ponta-cabeça</button></div></div>
      <label class="ctrl"><div class="lab">Girar em cima da mesa <b id="vRy">0°</b></div><input type="range" id="cRy" min="0" max="359" value="0"></label>
      <label class="ctrl"><div class="lab">Tamanho real: maior largura do prato <b id="vW">–</b></div><input type="range" id="cW" min="5" max="60" step="0.5"></label>
      <label class="ctrl"><div class="lab">Cortar a mesa por baixo <b id="vCut">0 mm</b></div><input type="range" id="cCut" min="0" max="40" step="0.5" value="0"></label>
      <label class="ctrl"><div class="lab">Cortar o que está em volta (raio) <b id="vRad">sem corte</b></div><input type="range" id="cRad" min="4" max="60" step="0.5" value="60"></label>
      <label class="ctrl"><div class="lab">Brilho úmido (molho, peixe, caldo) <b id="vGl">20%</b></div><input type="range" id="cGl" min="0" max="100" value="20"></label>
    </div>
    <label class="switch"><input type="checkbox" id="cFoto" ${cur.img_url ? "" : "checked"}> Usar uma imagem deste modelo como foto do cardápio</label>
    <div class="msg info" id="scMsg" hidden></div>
    <div class="actions"><button class="btn btn-gold" id="scPub">Publicar modelo no cardápio</button><button class="btn btn-ghost" id="scCancel">Cancelar</button></div>`;
  const canvas = $("#scView canvas"), hud = $("#scHud");

  /* cena */
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  const key = new THREE.DirectionalLight(0xfff2e0, 1.6); key.position.set(0.4, 1, 0.5); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -0.5, right: 0.5, top: 0.5, bottom: -0.5, near: 0.1, far: 3 }); scene.add(key);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.ShadowMaterial({ opacity: 0.35 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const grid = new THREE.GridHelper(1, 20, 0x8a6a2a, 0x3a3128); grid.position.y = 0.0005; scene.add(grid); // quadrados de 5 cm
  const camera = new THREE.PerspectiveCamera(35, 1, 0.005, 20); camera.position.set(0.35, 0.3, 0.45);
  const controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.target.set(0, 0.03, 0);

  /* estado */
  const st = { rx: 0, rz: 0, ry: 0, width: null, cut: 0, rad: 60, gloss: 0.2 };
  // achata a hierarquia em malhas com a transformação já aplicada
  original.updateMatrixWorld(true);
  const base = [];
  original.traverse((o) => {
    if (!o.isMesh) return;
    let m = o.material;
    const fix = (mt) => { // material sem luz (scan "unlit") vira PBR para reagir à luz da mesa e do AR
      if (mt.isMeshBasicMaterial) { const s = new THREE.MeshStandardMaterial({ map: mt.map, color: mt.color, roughness: 0.75, transparent: mt.transparent, alphaTest: mt.alphaTest, side: mt.side }); s.name = mt.name; return s; }
      return mt;
    };
    m = Array.isArray(m) ? m.map(fix) : fix(m);
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    const label = [].concat(m).some((mt) => /^(lbl_|line$)/.test(mt.name || "")); // etiquetas flutuantes dos modelos do site
    base.push({ geo: g, mat: m, label });
  });
  let tris = 0; base.filter((b) => !b.label).forEach(({ geo }) => (tris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3));
  const model = new THREE.Group(); scene.add(model);
  // tamanho original (para sugerir a largura real)
  const b0 = new THREE.Box3(); base.filter((b) => !b.label).forEach(({ geo }) => { geo.computeBoundingBox(); b0.union(geo.boundingBox); });
  const s0 = b0.getSize(new THREE.Vector3()), w0 = Math.max(s0.x, s0.z) * 100;
  st.width = w0 >= 4 && w0 <= 60 ? Math.round(w0 * 2) / 2 : 25; // scans com LiDAR já vêm em metros

  const rotM = () => new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(st.ry)).multiply(new THREE.Matrix4().makeRotationZ(st.rz)).multiply(new THREE.Matrix4().makeRotationX(st.rx));
  let built = [];
  function rebuild() {
    built.forEach((m) => m.geometry.dispose()); model.clear(); built = [];
    // 1) orienta
    const R = rotM(); const geos = base.map(({ geo, mat, label }) => ({ geo: geo.clone().applyMatrix4(R), mat, label }));
    // 2) apoia na mesa, centraliza e escala pela largura atual
    const fit = () => { const b = new THREE.Box3(); geos.filter((g) => !g.label).forEach(({ geo }) => { geo.computeBoundingBox(); b.union(geo.boundingBox); }); return b; };
    let b = fit(), sz = b.getSize(new THREE.Vector3()), k = st.width / 100 / Math.max(sz.x, sz.z, 1e-6);
    const T = (bb, kk) => new THREE.Matrix4().makeScale(kk, kk, kk).multiply(new THREE.Matrix4().makeTranslation(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2));
    geos.forEach(({ geo }) => geo.applyMatrix4(T(b, k)));
    // 3) corta a mesa (abaixo de cut) e o entorno (fora do raio)
    const cut = st.cut / 1000, rad = st.rad >= 60 ? Infinity : st.rad / 100;
    if (cut > 0 || rad < Infinity) geos.forEach((g) => { if (!g.label) g.geo = crop(g.geo, cut, rad); });
    // 4) depois do corte, ajusta de novo à largura pedida e apoia na mesa
    b = fit(); if (!b.isEmpty()) { sz = b.getSize(new THREE.Vector3()); k = st.width / 100 / Math.max(sz.x, sz.z, 1e-6); geos.forEach(({ geo }) => geo.applyMatrix4(T(b, k))); }
    geos.forEach(({ geo, mat, label }) => {
      if (!geo.attributes.normal) geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, label ? mat : glossy(mat)); m.castShadow = !label; m.receiveShadow = !label; m.userData.label = label; model.add(m); built.push(m);
    });
    const bf = fit(), s = bf.isEmpty() ? new THREE.Vector3() : bf.getSize(new THREE.Vector3());
    hud.innerHTML = `<b>${(s.x * 100).toFixed(1)} × ${(s.z * 100).toFixed(1)} cm</b>, altura ${(s.y * 100).toFixed(1)} cm<br>cada quadrado = 5 cm · ${Math.round(tris).toLocaleString("pt-BR")} triângulos`;
    controls.target.set(0, Math.min(0.06, s.y / 2), 0);
  }
  const glossCache = new Map();
  function glossy(mat) {
    if (Array.isArray(mat)) return mat.map(glossy);
    let p = glossCache.get(mat);
    if (!p) { p = new THREE.MeshPhysicalMaterial(); THREE.MeshStandardMaterial.prototype.copy.call(p, mat); p.name = mat.name; glossCache.set(mat, p); }
    p.clearcoat = st.gloss; p.clearcoatRoughness = 0.25; p.needsUpdate = true; return p;
  }
  function crop(geo, cut, rad) {
    const pos = geo.attributes.position, idx = geo.index ? geo.index.array : null, n = idx ? idx.length : pos.count;
    const keep = []; const r2 = rad * rad;
    const out = (i) => { const y = pos.getY(i), x = pos.getX(i), z = pos.getZ(i); return y < cut || x * x + z * z > r2; };
    for (let t = 0; t < n; t += 3) {
      const a = idx ? idx[t] : t, b = idx ? idx[t + 1] : t + 1, c = idx ? idx[t + 2] : t + 2;
      if (out(a) && out(b) && out(c)) continue; keep.push(a, b, c);
    }
    const g = geo.clone(); g.setIndex(keep); return g;
  }

  /* controles */
  const upd = () => {
    $("#vRy").textContent = st.ry + "°"; $("#vW").textContent = st.width.toFixed(1).replace(".", ",") + " cm";
    $("#vCut").textContent = st.cut.toFixed(1).replace(".", ",") + " mm"; $("#vRad").textContent = st.rad >= 60 ? "sem corte" : st.rad.toFixed(1).replace(".", ",") + " cm";
    $("#vGl").textContent = Math.round(st.gloss * 100) + "%";
  };
  $("#cW").value = st.width; upd();
  let rt; const later = () => { clearTimeout(rt); rt = setTimeout(rebuild, 60); };
  $("#cRy").oninput = (e) => { st.ry = +e.target.value; upd(); later(); };
  $("#cW").oninput = (e) => { st.width = +e.target.value; upd(); later(); };
  $("#cCut").oninput = (e) => { st.cut = +e.target.value; upd(); later(); };
  $("#cRad").oninput = (e) => { st.rad = +e.target.value; upd(); later(); };
  $("#cGl").oninput = (e) => { st.gloss = e.target.value / 100; upd(); built.forEach((m) => !m.userData.label && glossy(m.material)); };
  box.querySelectorAll("[data-r]").forEach((b) => (b.onclick = () => { const r = b.dataset.r; if (r === "x") st.rx += Math.PI / 2; else if (r === "z") st.rz += Math.PI / 2; else st.rx += Math.PI; rebuild(); }));
  $("#scCancel").onclick = () => { disposeScan(); box.hidden = true; box.innerHTML = ""; };
  $("#scPub").onclick = () => publish();

  /* render */
  let raf = 0, alive = true;
  const loop = () => { if (!alive) return; const w = canvas.clientWidth, h = canvas.clientHeight; if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
    controls.update(); renderer.render(scene, camera); raf = requestAnimationFrame(loop); };
  rebuild(); loop();

  /* foto do cardápio: renderiza o modelo com fundo transparente */
  async function posterBlob() {
    const W = 900, prev = [renderer.getPixelRatio(), canvas.width, canvas.height];
    grid.visible = false; floor.material.opacity = 0.28; built.forEach((m) => m.userData.label && (m.visible = false));
    const cam = new THREE.PerspectiveCamera(30, 1, 0.005, 20); const bb = new THREE.Box3(); built.forEach((m) => !m.userData.label && bb.expandByObject(m)); const s = bb.getSize(new THREE.Vector3()), r = Math.max(s.x, s.z, s.y) * 0.62;
    const d = r / Math.tan(THREE.MathUtils.degToRad(15)); cam.position.set(0, s.y * 0.4 + d * Math.sin(0.62), d * Math.cos(0.62)); cam.lookAt(0, s.y * 0.35, 0);
    renderer.setPixelRatio(1); renderer.setSize(W, W, false); renderer.setClearColor(0x000000, 0); renderer.render(scene, cam);
    const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
    grid.visible = true; floor.material.opacity = 0.35; built.forEach((m) => (m.visible = true)); renderer.setPixelRatio(prev[0]); renderer.setSize(canvas.clientWidth, canvas.clientHeight, false); camera.updateProjectionMatrix();
    return blob;
  }

  async function publish() {
    const m = $("#scMsg"), btn = $("#scPub"); btn.disabled = true; m.hidden = false; m.className = "msg info";
    const step = (t) => (m.textContent = t);
    try {
      if (!built.length || new THREE.Box3().setFromObject(model).isEmpty()) throw new Error("o corte removeu o modelo inteiro. Diminua os cortes.");
      const out = new THREE.Group(); out.name = cur.nome;
      built.forEach((b) => { const mm = new THREE.Mesh(b.geometry, b.material); mm.name = cur.nome; out.add(mm); });
      // texturas de foto em JPEG (bem menores)
      out.traverse((o) => { if (o.isMesh) [].concat(o.material).forEach((mt) => ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap", "emissiveMap"].forEach((k) => { if (mt[k] && !mt.transparent) mt[k].userData.mimeType = "image/jpeg"; })); });
      step("Gerando a versão para Android e site (GLB)…");
      const glb = await new GLTFExporter().parseAsync(out, { binary: true, maxTextureSize: 2048 });
      step("Gerando a versão para iPhone (USDZ)…");
      const usdz = await jpegUsdz(await new USDZExporter().parseAsync(out, { quickLookCompatible: true, maxTextureSize: 2048 }));
      const foto = $("#cFoto").checked ? await posterBlob() : null;
      step(`Enviando (${mb(glb.byteLength + usdz.byteLength + (foto ? foto.size : 0))})…`);
      const base = slug(cur.nome) || "prato";
      const old = [cur.model_url, cur.ios_url];
      const gUrl = await upload(new Blob([glb], { type: "model/gltf-binary" }), base + ".glb", "model/gltf-binary");
      const uUrl = await upload(new Blob([usdz], { type: "model/vnd.usdz+zip" }), base + ".usdz", "model/vnd.usdz+zip");
      const fields = { model_url: gUrl, ios_url: uUrl };
      if (foto) { const fUrl = await upload(foto, base + "-foto.png", "image/png"); if (cur.img_url) old.push(cur.img_url); fields.img_url = fUrl; }
      await patch(fields);
      removeFiles(...old.filter((u) => u && !Object.values(fields).includes(u)));
      m.className = "msg ok"; step("Modelo publicado! Já aparece no cardápio, na Mesa 3D e no botão Ver na mesa.");
      toast("Modelo 3D publicado.");
      setTimeout(() => openEditor(cur), 1600);
    } catch (e) { m.className = "msg err"; step("Não foi possível publicar: " + e.message); }
    finally { btn.disabled = false; }
  }

  return { stop() { alive = false; cancelAnimationFrame(raf); controls.dispose(); renderer.dispose(); built.forEach((m) => m.geometry.dispose()); } };
}

/* USDZ com texturas JPEG e alinhamento de 64 bytes (exigido pelo iPhone) */
async function jpegUsdz(u8) {
  const files = unzipSync(u8), renames = {}, out = [];
  for (const [name, data] of Object.entries(files)) {
    if (/\.png$/i.test(name)) {
      try {
        const bmp = await createImageBitmap(new Blob([data], { type: "image/png" }));
        const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height; const g = c.getContext("2d"); g.drawImage(bmp, 0, 0);
        const px = g.getImageData(0, 0, c.width, c.height).data; let alpha = false; for (let i = 3; i < px.length; i += 4 * 97) if (px[i] < 250) { alpha = true; break; }
        if (!alpha) {
          const jb = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.88));
          const nn = name.replace(/\.png$/i, ".jpg"); renames[name] = nn; out.push([nn, new Uint8Array(await jb.arrayBuffer())]); continue;
        }
      } catch (e) { /* mantém PNG */ }
    }
    out.push([name, data]);
  }
  const fixed = out.map(([n, d]) => /\.usda$/i.test(n) ? [n, strToU8(Object.entries(renames).reduce((t, [a, b]) => t.split(a).join(b), strFromU8(d)))] : [n, d]);
  fixed.sort((a, b) => (a[0] === "model.usda" ? -1 : b[0] === "model.usda" ? 1 : 0));
  const zipped = {}; let offset = 0; const enc = new TextEncoder();
  for (const [name, data] of fixed) {
    const header = 30 + enc.encode(name).length + 4; // cabeçalho local + campo extra
    const pad = (64 - ((offset + header) % 64)) % 64;
    zipped[name] = [data, { extra: { 12345: new Uint8Array(pad) } }];
    offset += header + pad + data.length;
  }
  return zipSync(zipped, { level: 0 });
}

/* ============================================================ INÍCIO */
setMode("entrar"); boot();
startKoi($("#koiLogin"), { pond: false });
