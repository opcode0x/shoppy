import type { RequestHandler } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { auth } from "./auth.js";

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

const page = (title: string, body: string, script: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · Shoppy</title><style>
body{font:16px system-ui,sans-serif;background:#f6f7f4;color:#20271f;display:grid;min-height:100vh;place-items:center;margin:0;padding:20px;box-sizing:border-box}
main{background:white;padding:28px;border-radius:18px;box-shadow:0 8px 32px #0001;width:min(100%,400px)}h1{font-size:24px;margin:0 0 12px}p{line-height:1.5}label{display:block;margin:16px 0 6px}input{box-sizing:border-box;width:100%;padding:12px;border:1px solid #adb8aa;border-radius:8px;font:inherit}button{padding:12px 18px;border:0;border-radius:8px;background:#305c3a;color:white;font:inherit;cursor:pointer}button.secondary{background:#e8ede6;color:#20271f}form{margin-top:20px}.actions{display:flex;gap:10px}.error{color:#a42020;min-height:1.5em}
</style></head><body><main>${body}</main><script>${script}</script></body></html>`;

async function signedQuery(req: Parameters<RequestHandler>[0]) {
  const query = req.originalUrl.split("?")[1] ?? "";
  const { secret } = await auth.$context;
  return query && await verifyOAuthQueryParams(query, secret) ? query : null;
}

export const signInPage: RequestHandler = async (req, res, next) => {
  try {
    const query = await signedQuery(req);
    if (!query) { res.status(400).send("Invalid or expired authorization request"); return; }
    const html = page("Sign in", `<h1>Sign in to Shoppy</h1><p>Use your Shoppy account to connect your shopping lists.</p>
<form id="login"><label for="email">Email</label><input id="email" type="email" autocomplete="email" required>
<label for="password">Password</label><input id="password" type="password" autocomplete="current-password" required>
<p class="error" id="error" role="alert"></p><button type="submit">Continue</button></form>`,
`const query=${JSON.stringify(query)};document.getElementById('login').addEventListener('submit',async e=>{e.preventDefault();const error=document.getElementById('error');error.textContent='';try{const response=await fetch('/api/auth/sign-in/email',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({email:document.getElementById('email').value,password:document.getElementById('password').value,oauth_query:query})});const data=await response.json();if(!response.ok)throw Error(data.message||'Sign in failed');if(data.redirect_uri||data.url)location.assign(data.redirect_uri||data.url);else location.assign('/api/auth/oauth2/authorize?'+query)}catch(ex){error.textContent=ex.message||'Sign in failed'}});`);
    res.set("Cache-Control", "no-store").type("html").send(html);
  } catch (error) { next(error); }
};

export const consentPage: RequestHandler = async (req, res, next) => {
  try {
    const query = await signedQuery(req);
    if (!query) { res.status(400).send("Invalid or expired authorization request"); return; }
    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session) { res.redirect(`/oauth/sign-in?${query}`); return; }
    const params = new URLSearchParams(query);
    const client = escapeHtml(params.get("client_id") ?? "This app");
    const html = page("Connect", `<h1>Connect Shoppy</h1><p><strong>${client}</strong> wants access to your shopping lists as ${escapeHtml(session.user.email)}.</p>
<p>It can read and change lists, items, and sharing. You can disconnect it later.</p>
<form id="consent"><p class="error" id="error" role="alert"></p><div class="actions"><button type="submit" value="true">Allow access</button><button type="submit" value="false" class="secondary">Deny</button></div></form>`,
`const query=${JSON.stringify(query)};document.querySelectorAll('button[type=submit]').forEach(button=>button.addEventListener('click',()=>document.getElementById('consent').dataset.accept=button.value));document.getElementById('consent').addEventListener('submit',async e=>{e.preventDefault();const error=document.getElementById('error');error.textContent='';try{const response=await fetch('/api/auth/oauth2/consent',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({accept:e.currentTarget.dataset.accept!=='false',oauth_query:query})});const data=await response.json();if(!response.ok)throw Error(data.message||'Authorization failed');if(!data.redirect_uri&&!data.url)throw Error('Missing redirect');location.assign(data.redirect_uri||data.url)}catch(ex){error.textContent=ex.message||'Authorization failed'}});`);
    res.set("Cache-Control", "no-store").type("html").send(html);
  } catch (error) { next(error); }
};
