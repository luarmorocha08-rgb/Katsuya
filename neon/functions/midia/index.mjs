/* Katsuya · Function "midia" (Neon Functions, Node 24, sem dependências)
   Libera envio/remoção de arquivos no bucket público "midia" — só para admins.
   POST { action:"presign", key, contentType } -> { url, publicUrl, headers }
   POST { action:"delete", keys:[...] }        -> { ok, removed }
   POST { action:"deletePrefix", prefix }      -> { ok, removed }
   Authorization: Bearer <JWT do login do painel>. A Data API valida o token
   e a função SQL public.is_admin() diz se o e-mail é administrador. */
import { createHmac, createHash } from "node:crypto";

const BUCKET = "midia";
const ORIGINS = (process.env.ALLOWED_ORIGINS || "https://katsuya-ochre.vercel.app").split(",").map((s) => s.trim());
const KEY_RE = /^pratos\/[a-z0-9-]{1,60}\/[A-Za-z0-9._-]{1,120}$/;
const TYPE_RE = /^(image\/(png|jpeg|webp)|video\/(mp4|webm|quicktime)|model\/(gltf-binary|vnd\.usdz\+zip))$/;
const END = (process.env.AWS_ENDPOINT_URL_S3 || "").replace(/\/$/, "");
const REGION = process.env.AWS_REGION || "us-east-1";

const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
const hmac = (k, s) => createHmac("sha256", k).update(s).digest();
const sha = (s) => createHash("sha256").update(s).digest("hex");

/* URL pré-assinada (AWS SigV4, assinatura na query) para PUT/DELETE/GET */
function presign(method, key, query = {}, expires = 900) {
  const u = new URL(END), host = u.host;
  const now = new Date(), amzDate = now.toISOString().replace(/[-:]|\.\d{3}/g, ""), day = amzDate.slice(0, 8);
  const scope = `${day}/${REGION}/s3/aws4_request`;
  const path = `/${BUCKET}/` + (key ? key.split("/").map(enc).join("/") : "");
  const q = { ...query, "X-Amz-Algorithm": "AWS4-HMAC-SHA256", "X-Amz-Credential": `${process.env.AWS_ACCESS_KEY_ID}/${scope}`,
    "X-Amz-Date": amzDate, "X-Amz-Expires": String(expires), "X-Amz-SignedHeaders": "host", "X-Amz-Content-Sha256": "UNSIGNED-PAYLOAD" };
  if (process.env.AWS_SESSION_TOKEN) q["X-Amz-Security-Token"] = process.env.AWS_SESSION_TOKEN;
  const qs = Object.keys(q).sort().map((k) => `${enc(k)}=${enc(q[k])}`).join("&");
  const canon = [method, path, qs, `host:${host}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha(canon)].join("\n");
  const kSig = hmac(hmac(hmac(hmac("AWS4" + process.env.AWS_SECRET_ACCESS_KEY, day), REGION), "s3"), "aws4_request");
  return `${u.origin}${path}?${qs}&X-Amz-Signature=${createHmac("sha256", kSig).update(toSign).digest("hex")}`;
}
const publicUrl = (key) => `${END}/${BUCKET}/${key.split("/").map(enc).join("/")}`;

function cors(req) {
  const o = req.headers.get("origin") || "";
  const ok = ORIGINS.includes(o) || /^http:\/\/localhost(:\d+)?$/.test(o);
  return { "Access-Control-Allow-Origin": ok ? o : ORIGINS[0], "Access-Control-Allow-Headers": "authorization, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS", Vary: "Origin" };
}
const json = (req, body, status = 200) => Response.json(body, { status, headers: cors(req) });

async function isAdmin(authHeader) {
  const r = await fetch(`${process.env.NEON_DATA_API_URL.replace(/\/$/, "")}/rpc/is_admin`, {
    method: "POST", headers: { Authorization: authHeader, "Content-Type": "application/json" }, body: "{}" });
  if (r.status === 401) return null;
  return r.ok && (await r.json()) === true;
}
async function removeKeys(keys) {
  let n = 0;
  for (const k of keys) { const r = await fetch(presign("DELETE", k, { "x-id": "DeleteObject" }), { method: "DELETE" }); if (r.ok || r.status === 404) n++; }
  return n;
}

export default {
  async fetch(req) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
    if (req.method !== "POST") return json(req, { error: "use POST" }, 405);
    const auth = req.headers.get("authorization") || "";
    if (!/^bearer\s+\S+/i.test(auth)) return json(req, { error: "faça login no painel" }, 401);
    const adm = await isAdmin(auth);
    if (adm === null) return json(req, { error: "sessão expirada, entre de novo" }, 401);
    if (!adm) return json(req, { error: "este login não pode alterar o cardápio" }, 403);

    let body; try { body = await req.json(); } catch { return json(req, { error: "JSON inválido" }, 400); }
    if (body.action === "presign") {
      const { key, contentType } = body;
      if (!KEY_RE.test(key || "")) return json(req, { error: "nome de arquivo inválido" }, 400);
      if (!TYPE_RE.test(contentType || "")) return json(req, { error: "tipo de arquivo não aceito" }, 400);
      return json(req, { url: presign("PUT", key, { "x-id": "PutObject" }), publicUrl: publicUrl(key),
        headers: { "Content-Type": contentType, "Cache-Control": "public, max-age=31536000, immutable" } });
    }
    if (body.action === "delete") {
      const keys = (body.keys || []).filter((k) => KEY_RE.test(k)).slice(0, 100);
      return json(req, { ok: true, removed: await removeKeys(keys) });
    }
    if (body.action === "deletePrefix") {
      const prefix = String(body.prefix || "");
      if (!/^pratos\/[a-z0-9-]{1,60}\/$/.test(prefix)) return json(req, { error: "pasta inválida" }, 400);
      const xml = await (await fetch(presign("GET", "", { "list-type": "2", prefix, "max-keys": "1000" }))).text();
      const keys = [...xml.matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => m[1].replace(/&amp;/g, "&")).filter((k) => KEY_RE.test(k));
      return json(req, { ok: true, removed: await removeKeys(keys) });
    }
    return json(req, { error: "ação desconhecida" }, 400);
  },
};
