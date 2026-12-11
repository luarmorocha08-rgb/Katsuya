/* Repasse do login do painel para o Neon (Managed Better Auth), pelo próprio domínio do site.
   Motivo: o Safari do iPhone bloqueia o cookie de sessão quando ele é de outro domínio
   (neon.tech). Passando por aqui, o cookie é do site e a sessão não some.
   Só repassa os cabeçalhos necessários (o Neon recusa o x-forwarded-host da Vercel). */
export const config = { runtime: "edge" };

const NEON_AUTH = "https://ep-icy-moon-avsejqbj.neonauth.c-11.us-east-1.aws.neon.tech/neondb/auth";
const PASS = ["content-type", "cookie", "authorization", "accept", "accept-language", "user-agent", "origin", "referer"];

export default async function handler(req) {
  const url = new URL(req.url);
  // caminho original (/api/neon-auth/sign-in/email) ou o que a regra do vercel.json passou em __p
  let path = url.pathname.startsWith("/api/neon-auth/") ? url.pathname.slice("/api/neon-auth".length) : "/" + (url.searchParams.get("__p") || "");
  url.searchParams.delete("__p");
  path = path.replace(/\/{2,}/g, "/");
  const headers = new Headers();
  for (const k of PASS) { const v = req.headers.get(k); if (v) headers.set(k, v); }
  if (!headers.has("origin")) headers.set("origin", url.origin);

  const r = await fetch(NEON_AUTH + path + (url.searchParams.toString() ? "?" + url.searchParams : ""), {
    method: req.method,
    headers,
    body: req.method === "GET" || req.method === "HEAD" ? undefined : await req.arrayBuffer(),
    redirect: "manual",
  });

  const out = new Headers();
  for (const [k, v] of r.headers) {
    if (["set-cookie", "content-encoding", "content-length", "transfer-encoding", "connection"].includes(k)) continue;
    if (k.startsWith("access-control-")) continue; // mesma origem: CORS não é necessário
    out.set(k, v);
  }
  // cookie de 1ª parte: sem "Partitioned" (o Safari não precisa e alguns navegadores recusam)
  const cookies = typeof r.headers.getSetCookie === "function" ? r.headers.getSetCookie() : [r.headers.get("set-cookie")].filter(Boolean);
  for (const c of cookies) out.append("set-cookie", c.replace(/;\s*Partitioned/gi, ""));
  out.set("cache-control", "no-store");
  return new Response(r.body, { status: r.status, headers: out });
}
