/* Carpas yin-yang do logo Katsuya (mesma animação do site), em qualquer <svg>.
   startKoi(svg, { pond: true }) desenha e anima; devolve stop(). */
const NS = "http://www.w3.org/2000/svg";
let uid = 0;
export function startKoi(svg, { pond = true, speed = 1 } = {}) {
  const id = "k" + ++uid, R = 104, N = 46, SWEEP = 2.75;
  svg.setAttribute("viewBox", "-200 -200 400 400");
  svg.innerHTML = `<defs>
    <radialGradient id="${id}r" cx="0" cy="0" r="120" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ff5a3c"/><stop offset=".6" stop-color="#e42227"/><stop offset="1" stop-color="#a5121a"/></radialGradient>
    <radialGradient id="${id}y" cx="0" cy="0" r="120" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffd76a"/><stop offset=".6" stop-color="#f8b222"/><stop offset="1" stop-color="#e2850f"/></radialGradient>
    <radialGradient id="${id}p" cx="0" cy="0" r="200" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#1d1414"/><stop offset=".7" stop-color="#121010"/><stop offset="1" stop-color="#101010" stop-opacity="0"/></radialGradient></defs>
    ${pond ? `<circle r="190" fill="url(#${id}p)"/><circle r="150" fill="none" stroke="rgba(248,178,34,.14)"/>` : ""}
    <g class="rot"><g class="a"></g><g class="b" transform="rotate(180)"></g></g>`;
  const mk = (g, tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); g.appendChild(e); return e; };
  const build = (g, grad, fin) => ({
    tail: mk(g, "path", { fill: fin, opacity: 0.9 }), finL: mk(g, "path", { fill: fin, opacity: 0.85 }), finR: mk(g, "path", { fill: fin, opacity: 0.85 }),
    pelL: mk(g, "path", { fill: fin, opacity: 0.75 }), pelR: mk(g, "path", { fill: fin, opacity: 0.75 }),
    body: mk(g, "path", { fill: `url(#${grad})`, stroke: "rgba(0,0,0,.25)", "stroke-width": 1 }),
    dorsal: mk(g, "path", { fill: "none", stroke: "rgba(255,255,255,.28)", "stroke-width": 3, "stroke-linecap": "round" }),
    eyeL: mk(g, "circle", { r: 3.2, fill: "#141414" }), eyeR: mk(g, "circle", { r: 3.2, fill: "#141414" })
  });
  const A = build(svg.querySelector(".a"), id + "r", "#ff6a4a"), B = build(svg.querySelector(".b"), id + "y", "#ffc95a");
  const rot = (v, a) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)];
  const add = (p, v, k = 1) => [p[0] + v[0] * k, p[1] + v[1] * k];
  const f = (p) => p[0].toFixed(1) + " " + p[1].toFixed(1);
  const width = (s) => 44 * (s < 0.16 ? Math.sqrt(s / 0.16) * 0.85 + 0.15 : 1 - Math.pow((s - 0.16) / 0.84, 1.25) * 0.9);
  function fish(F, t, ph) {
    const sp = [], tg = [], nm = [];
    for (let i = 0; i < N; i++) { const s = i / (N - 1), phi = -Math.PI / 2 - s * SWEEP, r = R * (1 - 0.52 * s); sp.push([r * Math.cos(phi), r * Math.sin(phi)]); }
    for (let i = 0; i < N; i++) { const a = sp[Math.max(0, i - 1)], b = sp[Math.min(N - 1, i + 1)]; let d = [b[0] - a[0], b[1] - a[1]]; const l = Math.hypot(...d); d = [d[0] / l, d[1] / l]; tg.push(d); nm.push([-d[1], d[0]]); }
    const P = sp.map((p, i) => { const s = i / (N - 1); return add(p, nm[i], 9 * Math.pow(s, 1.4) * Math.sin(2 * Math.PI * 1.25 * s - t * 4.2 + ph)); });
    const L = [], Rr = []; P.forEach((p, i) => { const w = width(i / (N - 1)) / 2; L.push(add(p, nm[i], w)); Rr.push(add(p, nm[i], -w)); });
    F.body.setAttribute("d", "M" + L.concat(Rr.reverse()).map(f).join(" L") + "Z");
    F.dorsal.setAttribute("d", "M" + P.slice(3, Math.floor(N * 0.78)).map(f).join(" L"));
    const E = P[N - 1], d = tg[N - 1], fl = 0.38 * Math.sin(-t * 4.2 + ph + 2 * Math.PI * 1.25), Lt = 40;
    const t1 = add(E, rot(d, 0.55 + fl), Lt), t2 = add(E, rot(d, -0.55 + fl), Lt), nt = add(E, rot(d, fl), Lt * 0.5);
    F.tail.setAttribute("d", `M${f(E)} Q${f(add(E, rot(d, 0.75 + fl), Lt * 0.55))} ${f(t1)} Q${f(add(E, rot(d, 0.2 + fl), Lt * 0.62))} ${f(nt)} Q${f(add(E, rot(d, -0.2 + fl), Lt * 0.62))} ${f(t2)} Q${f(add(E, rot(d, -0.75 + fl), Lt * 0.55))} ${f(E)}Z`);
    const finAt = (el, s, side, len, flap) => { const i = Math.round(s * (N - 1)), w = width(s) / 2, base = add(P[i], nm[i], side * w * 0.85), dir = rot(tg[i], side * (1.05 + flap)), tip = add(base, dir, len);
      el.setAttribute("d", `M${f(base)} Q${f(add(add(base, dir, len * 0.5), nm[i], side * len * 0.35))} ${f(tip)} Q${f(add(add(base, dir, len * 0.6), tg[i], len * 0.25))} ${f(add(base, tg[i], len * 0.35))}Z`); };
    const fp = 0.25 * Math.sin(t * 3 + ph);
    finAt(F.finL, 0.2, 1, 24, fp); finAt(F.finR, 0.2, -1, 24, -fp); finAt(F.pelL, 0.48, 1, 13, fp * 0.6); finAt(F.pelR, 0.48, -1, 13, -fp * 0.6);
    const ei = Math.round(0.06 * (N - 1)), ew = (width(0.06) / 2) * 0.55, eL = add(P[ei], nm[ei], ew), eR = add(P[ei], nm[ei], -ew);
    F.eyeL.setAttribute("cx", eL[0]); F.eyeL.setAttribute("cy", eL[1]); F.eyeR.setAttribute("cx", eR[0]); F.eyeR.setAttribute("cy", eR[1]);
  }
  const rotG = svg.querySelector(".rot"), reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let t0 = performance.now(), alive = true, vis = true;
  const io = new IntersectionObserver((es) => (vis = es[0].isIntersecting)); io.observe(svg);
  const frame = (now) => {
    if (!alive) return;
    const t = reduce ? 0 : ((now - t0) / 1000) * speed;
    if (vis && !document.hidden) { rotG.setAttribute("transform", `rotate(${(t * 16) % 360})`); fish(A, t, 0); fish(B, t, Math.PI); }
    if (!reduce) requestAnimationFrame(frame);
  };
  frame(performance.now()); if (!reduce) requestAnimationFrame(frame);
  return () => { alive = false; io.disconnect(); };
}
