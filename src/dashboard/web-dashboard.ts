import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { JsonPersistence } from "../persistence/json.persistence.js";
import type { StateRepository } from "../persistence/persistence.types.js";
import { SessionAuth } from "./session-auth.js";
import { DashboardService } from "./dashboard.service.js";

const loginHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>Sign in · Dev Team</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f5f5f4;color:#171717;font:14px system-ui}main{width:min(360px,calc(100% - 32px));padding:28px;background:white;border:1px solid #dededc;border-radius:6px}h1{font-size:20px;margin:0 0 7px}p{color:#737373;font-size:12px;margin:0 0 20px}label{display:block;font-size:12px;margin:14px 0 5px}input{box-sizing:border-box;width:100%;padding:10px;border:1px solid #ccc;border-radius:4px;font:inherit}button{margin-top:18px;padding:10px 14px;background:#171717;color:white;border:0;border-radius:4px;cursor:pointer}#error{color:#b42318;min-height:18px;margin-top:12px}</style></head><body><main><h1>Sign in</h1><p>Sign in to your Dev Team dashboard.</p><form id="login"><label for="username">Username</label><input id="username" autocomplete="username" required><label for="password">Password</label><input id="password" type="password" autocomplete="current-password" required><button>Sign in</button><div id="error" role="alert"></div></form></main><script>document.getElementById('login').addEventListener('submit',async e=>{e.preventDefault();const b=e.currentTarget.querySelector('button');b.disabled=true;try{const r=await fetch('/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:document.getElementById('username').value,password:document.getElementById('password').value})});const d=await r.json();if(!r.ok)throw Error(d.error||'Sign in failed');location.assign('/')}catch(e){document.getElementById('error').textContent=e.message}finally{b.disabled=false}})</script></body></html>`;

const brandedLoginHtml = loginHtml.replace(
  "</form></main>",
  `</form><section class="about"><h2>What Dev Team does</h2><p>Dev Team helps turn a software idea into organized, reviewable development work. Describe a project, and the system creates a task plan, routes tasks to specialist AI agents, and tracks results and approvals in one dashboard.</p><p>People remain in control: tasks wait for human approval before agents execute them, and the dashboard shows progress and decisions as work is saved.</p></section><p class="invite-link"><a href="/signup">Create an account</a></p></main>`,
).replace(
  "<style>body{",
  "<style>.about{margin-top:25px;padding-top:17px;border-top:1px solid #dededc}.about h2{font-size:14px;margin:0 0 9px}.about p{font-size:12px;line-height:1.65;margin:0 0 9px}.invite-link{margin:18px 0 0!important}.invite-link a{color:inherit;font-weight:600}body{",
);

const signupHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>Create account · Dev Team</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f5f5f4;color:#171717;font:14px system-ui}main{width:min(460px,calc(100% - 32px));padding:28px;background:white;border:1px solid #dededc;border-radius:6px}h1{font-size:20px;margin:0 0 8px}h2{font-size:14px;margin:22px 0 8px}p{color:#626262;font-size:12px;line-height:1.65;margin:0 0 12px}label{display:block;font-size:12px;margin:14px 0 5px}input{box-sizing:border-box;width:100%;padding:10px;border:1px solid #ccc;border-radius:4px;font:inherit}button{margin-top:18px;padding:10px 14px;background:#171717;color:white;border:0;border-radius:4px;cursor:pointer}a{color:inherit}#error{color:#b42318;min-height:18px;margin-top:12px}.shared{padding:11px;background:#f5f5f4;border-radius:4px}</style></head><body><main><h1>Create your Dev Team account</h1><p>Dev Team turns software ideas into organized development work. Describe a project, review its task plan, approve agent execution, and follow progress and results in one dashboard.</p><p class="shared">Anyone can create an account. Accounts currently share the same dashboard and can view projects and make approval decisions.</p><form id="signup"><label for="username">Username</label><input id="username" autocomplete="username" minlength="3" maxlength="32" required><label for="password">Password</label><input id="password" type="password" autocomplete="new-password" minlength="12" maxlength="256" required><button>Create account</button><div id="error" role="alert"></div></form><p><a href="/">Back to sign in</a></p></main><script>document.getElementById('signup').addEventListener('submit',async e=>{e.preventDefault();const b=e.currentTarget.querySelector('button');b.disabled=true;try{const r=await fetch('/api/signup',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:document.getElementById('username').value,password:document.getElementById('password').value})});const d=await r.json();if(!r.ok)throw Error(d.error||'Sign-up failed');location.assign('/')}catch(e){document.getElementById('error').textContent=e.message}finally{b.disabled=false}})</script></body></html>`;

const accountSignupHtml = signupHtml.replace(
  "Accounts currently share the same dashboard and can view projects and make approval decisions.",
  "Each member can view and approve only the projects they create. The configured admin account can see all projects.",
);

const dashboardHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>Dev Team Dashboard</title>
  <style>
    :root{color-scheme:light;--page:#f5f5f4;--surface:#fff;--ink:#171717;--muted:#737373;--line:#dededc;--soft:#f0f0ee;--button:#fff;--button-hover:#ededeb;--shadow:0 1px 2px #00000008;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;font-synthesis:none}
    :root[data-theme="dark"]{color-scheme:dark;--page:#111;--surface:#191919;--ink:#f3f3f3;--muted:#a3a3a3;--line:#333;--soft:#222;--button:#202020;--button-hover:#303030;--shadow:none}
    *{box-sizing:border-box}body{margin:0;background:var(--page);color:var(--ink);transition:background-color .18s,color .18s}.shell{max-width:1240px;margin:auto;padding:42px 30px 68px}
    header{display:flex;justify-content:space-between;align-items:center;gap:24px;margin-bottom:32px;padding-bottom:24px;border-bottom:1px solid var(--line)}
    h1{font-size:25px;line-height:1.2;letter-spacing:-.035em;font-weight:620;margin:0}.eyebrow{font-size:10px;font-weight:650;letter-spacing:.13em;color:var(--muted);margin:0 0 10px}.sub{color:var(--muted);font-size:13px;margin-top:7px}
    .header-actions{display:flex;align-items:center;gap:16px}.refresh-label{font-size:11px;color:var(--muted)}
    .stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:18px}
    .card,.panel{background:var(--surface);border:1px solid var(--line);border-radius:5px;box-shadow:var(--shadow)}
    .card{padding:16px 18px}.label{font-size:11px;color:var(--muted);letter-spacing:.025em}.value{font-size:25px;font-weight:590;letter-spacing:-.04em;margin-top:8px}
    .columns{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(300px,.9fr);gap:14px}.panel{padding:19px;min-width:0}
    h2{font-size:13px;letter-spacing:-.01em;font-weight:620;margin:0 0 14px}.section-head{display:flex;justify-content:space-between;align-items:baseline}
    .muted{color:var(--muted);font-size:11px}table{width:100%;border-collapse:collapse;font-size:12px}
    th{text-align:left;color:var(--muted);font-weight:560;font-size:10px;text-transform:uppercase;letter-spacing:.08em;padding:9px 8px;border-bottom:1px solid var(--line)}
    td{padding:12px 8px;border-bottom:1px solid var(--line);vertical-align:top}tr:last-child td{border:0}td strong{font-weight:580}
    .status{display:inline-block;border:1px solid var(--line);border-radius:3px;padding:3px 6px;background:var(--soft);color:var(--ink);font-size:10px;white-space:nowrap}
    .approval{padding:13px 0;border-bottom:1px solid var(--line)}.approval:last-child{border:0}
    .approval-title{font-size:12px;line-height:1.55;overflow-wrap:anywhere}.approval-title strong{font-weight:620}.actions{display:flex;gap:7px;margin-top:10px}
    button{border:1px solid var(--line);color:var(--ink);background:var(--button);border-radius:4px;padding:7px 10px;cursor:pointer;font:inherit;font-size:11px;transition:background .15s}
    button:hover{background:var(--button-hover)}button:focus-visible{outline:2px solid var(--ink);outline-offset:2px}button:disabled{opacity:.55;cursor:wait}
    .approve{background:var(--ink);color:var(--surface);border-color:var(--ink)}.approve:hover{background:#444;color:#fff}:root[data-theme="dark"] .approve:hover{background:#ccc;color:#111}.reject{background:transparent}
    .empty{color:var(--muted);text-align:center;padding:24px 8px;font-size:12px}.project{margin:0 0 13px;padding:0 0 13px;border-bottom:1px solid var(--line)}
    .project:last-child{border:0;padding:0;margin:0}.project-name{font-weight:590;font-size:12px;display:flex;justify-content:space-between;align-items:center;gap:10px}.project-description{color:var(--muted);font-size:11px;line-height:1.55;margin-top:6px}
    #notice{position:fixed;right:22px;bottom:22px;background:var(--surface);color:var(--ink);border:1px solid var(--line);box-shadow:var(--shadow);padding:11px 14px;border-radius:4px;display:none;font-size:12px}
    .field-label{display:block;color:var(--muted);font-size:11px;font-weight:560;margin:13px 0 5px}.field-label .muted{font-weight:400}input,textarea{width:100%;border:1px solid var(--line);border-radius:4px;padding:9px 10px;background:var(--surface);color:var(--ink);font:inherit;font-size:12px;resize:vertical}input:focus,textarea:focus{outline:2px solid var(--ink);outline-offset:1px}.save-project{margin-top:13px}.form-note{color:var(--muted);font-size:10px;line-height:1.5;margin:9px 0 0}.form-note code{color:var(--ink)}.project-list{margin-top:16px}
    .activity-panel{margin-bottom:14px}.activity-item{padding:13px 0;border-bottom:1px solid var(--line)}.activity-item:last-child{border:0}.activity-meta{display:flex;justify-content:space-between;gap:12px;font-size:11px}.activity-meta strong{font-weight:600}.activity-message{font-size:12px;margin-top:5px}.activity-item details{margin-top:8px}.activity-item summary{font-size:10px;color:var(--muted);cursor:pointer}.activity-item ol{margin:7px 0;padding-left:20px;color:var(--muted);font-size:10px;line-height:1.7}.task-output{white-space:pre-wrap;overflow-wrap:anywhere;max-height:180px;overflow:auto;border:1px solid var(--line);padding:9px;background:var(--soft);font:11px/1.5 ui-monospace,monospace}.task-description{font-size:11px;color:var(--muted);line-height:1.5;margin:7px 0}
    @media(max-width:1000px){.stats{grid-template-columns:repeat(3,minmax(0,1fr))}}
    @media(max-width:800px){.columns{grid-template-columns:1fr}.stats{grid-template-columns:repeat(2,minmax(0,1fr))}.shell{padding:25px 15px}.refresh-label{display:none}}
    @media(max-width:480px){header{align-items:flex-start}.header-actions{gap:8px}h1{font-size:22px}.panel{padding:14px}.stats{gap:8px}.card{padding:13px}}
  </style>
</head>
<body><main class="shell">
  <header><div><p class="eyebrow">DEV TEAM / OPERATIONS</p><h1>Project dashboard</h1><div class="sub">Progress, task status, and approval queue</div></div><div class="header-actions"><span class="refresh-label">Refreshes every 5 seconds</span><button id="theme-toggle" type="button" aria-pressed="false">Dark mode</button><button id="logout" type="button" hidden>Sign out</button></div></header>
  <section class="stats" id="stats"></section>
  <section class="panel activity-panel"><div class="section-head"><h2>Agent activity</h2><span id="activity-count" class="muted">Updates as work is saved</span></div><div id="agent-activity"></div></section>
  <section class="columns">
    <div class="panel"><div class="section-head"><h2>Tasks</h2><span id="task-count" class="muted"></span></div><div id="tasks"></div></div>
    <div>
      <div class="panel" style="margin-bottom:16px"><div class="section-head"><h2>Approvals</h2><span id="approval-count" class="muted"></span></div><div id="approvals"></div></div>
      <div class="panel"><h2>Tell the agents about a project</h2><form id="project-form">
        <label class="field-label" for="project-name">Project name</label><input id="project-name" name="name" maxlength="120" required placeholder="Inventory management app">
        <label class="field-label" for="project-description">What should the agents build?</label><textarea id="project-description" name="description" maxlength="5000" required rows="3" placeholder="Describe the product, its users, and intended outcome."></textarea>
        <label class="field-label" for="project-requirements">Requirements <span class="muted">one per line</span></label><textarea id="project-requirements" name="requirements" rows="3" placeholder="Users can search products&#10;Managers can update stock"></textarea>
        <label class="field-label" for="project-stack">Technology stack <span class="muted">comma separated</span></label><input id="project-stack" name="techStack" placeholder="React, TypeScript, PostgreSQL">
        <label class="field-label" for="project-workspace">Workspace folder <span class="muted">optional; generated from project name</span></label><input id="project-workspace" name="workspacePath" placeholder="./workspaces/your-project">
        <button class="approve save-project" type="submit">Start project</button>
        <p class="form-note">Start project queues automatic planning when the background worker is online. The worker is deployed once for the service; you do not start it for each project. Planned tasks still wait for your approval before agents execute them.</p>
      </form><div class="project-list" id="projects"></div></div>
    </div>
  </section>
</main><div id="notice" role="status"></div>
<script>
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let csrfToken='local';
const badge=s=>'<span class="status '+esc(s)+'">'+esc(String(s||'unknown').replaceAll('_',' '))+'</span>';
const themeButton=document.getElementById('theme-toggle');
function setTheme(theme,save=true){document.documentElement.dataset.theme=theme;themeButton.textContent=theme==='dark'?'Light mode':'Dark mode';themeButton.setAttribute('aria-pressed',String(theme==='dark'));if(save){try{localStorage.setItem('dev-team-theme',theme)}catch{}}}
let initialTheme='light';try{initialTheme=localStorage.getItem('dev-team-theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}catch{}
setTheme(initialTheme,false);
themeButton.addEventListener('click',()=>setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark'));
function render(state){
 const tasks=state.tasks||[], approvals=state.approvals||[], projects=state.projects||[];
 const count=(s)=>tasks.filter(t=>t.status===s).length;
 document.getElementById('stats').innerHTML=[['Projects',projects.length],['Total tasks',tasks.length],['Pending',count('pending')],['Assigned',count('assigned')],['In progress',count('in_progress')],['Awaiting approval',count('awaiting_approval')],['Completed',count('completed')],['Failed',count('failed')]].map(([k,v])=>'<div class="card"><div class="label">'+k+'</div><div class="value">'+v+'</div></div>').join('');
 document.getElementById('task-count').textContent=tasks.length+' total';
 const recent=tasks.filter(t=>t.assignedAgent||t.activity?.length).sort((a,b)=>String(b.activity?.at(-1)?.at||'').localeCompare(String(a.activity?.at(-1)?.at||''))).slice(0,20);
 document.getElementById('activity-count').textContent=recent.length+' task updates';
 document.getElementById('agent-activity').innerHTML=recent.length?recent.map(t=>{const history=t.activity||[];const latest=history.at(-1);const report=t.error||t.result;const fallbacks={pending:'Waiting for its dependencies to complete.',assigned:'Assigned and ready for approval.',awaiting_approval:'Waiting for approval to start.',in_progress:'Agent is working. Activity will appear as it uses tools.',completed:'Completed; no older activity was recorded.',failed:'Failed; no older activity was recorded.',cancelled:'Cancelled.'};return '<article class="activity-item"><div class="activity-meta"><span><strong>'+esc(t.assignedAgent||'Unassigned')+'</strong> - '+esc(t.title)+'</span>'+badge(t.status)+'</div><div class="activity-message">'+esc(latest?.message||fallbacks[t.status]||'No activity recorded yet.')+'</div><div class="muted" style="margin-top:4px">'+esc(t.id)+' · attempt '+(t.attempts||0)+(latest?' · '+esc(new Date(latest.at).toLocaleString()):'')+'</div>'+(t.description||report||history.length?'<details><summary>Task details and activity history</summary><p class="task-description">'+esc(t.description)+'</p>'+(report?'<pre class="task-output">'+esc(report)+'</pre>':'')+(history.length?'<ol>'+history.slice().reverse().map(a=>'<li>'+esc(a.message)+' <span class="muted">('+esc(new Date(a.at).toLocaleTimeString())+')</span></li>').join('')+'</ol>':'')+'</details>':'')+'</article>'}).join(''):'<div class="empty">Agent updates appear here after tasks are assigned.</div>';
 document.getElementById('tasks').innerHTML=tasks.length?'<table><thead><tr><th>Task</th><th>Agent</th><th>Status</th></tr></thead><tbody>'+tasks.map(t=>'<tr><td><strong>'+esc(t.title)+'</strong><div class="muted" style="margin-top:5px">'+esc(t.id)+'</div></td><td>'+esc(t.assignedAgent||'-')+'</td><td>'+badge(t.status)+'</td></tr>').join('')+'</tbody></table>':'<div class="empty">No tasks yet</div>';
 const pending=approvals.filter(a=>a.status==='pending');
 document.getElementById('approval-count').textContent=pending.length+' pending';
 document.getElementById('approvals').innerHTML=pending.length?pending.map(a=>'<article class="approval"><div class="approval-title"><strong>'+esc(a.action)+'</strong><br>'+esc(a.description)+'</div><div class="actions"><button class="approve" data-id="'+esc(a.id)+'" data-decision="approve">Approve and queue task</button><button class="reject" data-id="'+esc(a.id)+'" data-decision="reject">Reject</button></div></article>').join(''):'<div class="empty">Nothing needs approval</div>';
 document.getElementById('projects').innerHTML=projects.length?projects.map(p=>'<article class="project"><div class="project-name">'+esc(p.name)+' '+badge(p.status)+'</div><div class="project-description">'+esc(p.description)+'</div></article>').join(''):'<div class="empty">No projects saved</div>';
}
async function refresh(){try{const r=await fetch('/api/state',{cache:'no-store'});if(!r.ok)throw Error('Dashboard request failed');render(await r.json())}catch(e){show(e.message)}}
let noticeTimer;function show(message){const n=document.getElementById('notice');n.textContent=message;n.style.display='block';clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>n.style.display='none',3200)}
document.addEventListener('click',async e=>{const b=e.target.closest('button[data-decision]');if(!b)return;b.disabled=true;try{const r=await fetch('/api/approvals/'+encodeURIComponent(b.dataset.id)+'/'+b.dataset.decision,{method:'POST',headers:{'content-type':'application/json','x-csrf-token':csrfToken},body:'{}'});const v=await r.json();if(!r.ok)throw Error(v.error||'Decision failed');show(b.dataset.decision==='approve'?'Approved and queued for the worker.':'Approval rejected.');render(v.state)}catch(err){show(err.message)}finally{b.disabled=false}});
document.getElementById('project-form').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget;const data=new FormData(form);const split=value=>String(value||'').split(/[\\n,]/).map(s=>s.trim()).filter(Boolean);const button=form.querySelector('button[type="submit"]');button.disabled=true;try{const r=await fetch('/api/projects',{method:'POST',headers:{'content-type':'application/json','x-csrf-token':csrfToken},body:JSON.stringify({name:data.get('name'),description:data.get('description'),requirements:split(data.get('requirements')),techStack:split(data.get('techStack')),workspacePath:data.get('workspacePath')||undefined})});const v=await r.json();if(!r.ok)throw Error(v.error||'Project could not be started');form.reset();show(v.queued?'Project queued. Processing starts when the background worker is online.':'Project saved, but no background worker is connected.');render(v.state)}catch(err){show(err.message)}finally{button.disabled=false}});
document.getElementById('logout').addEventListener('click',async()=>{await fetch('/api/logout',{method:'POST',headers:{'x-csrf-token':csrfToken}});location.assign('/')});
async function initialize(){const r=await fetch('/api/session',{cache:'no-store'});const session=await r.json();csrfToken=session.csrfToken||'local';document.getElementById('logout').hidden=!session.authenticated||session.username===undefined;await refresh();setInterval(refresh,5000)}
initialize().catch(e=>show(e.message));
</script></body></html>`;

function isLoopback(address: string | undefined): boolean {
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

function sendJson(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  response.end(JSON.stringify(value));
}

function requestIsLocal(request: IncomingMessage, port: number): boolean {
  if (!isLoopback(request.socket.remoteAddress)) return false;
  const host = request.headers.host;
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}` && host !== `[::1]:${port}`) return false;
  const origin = request.headers.origin;
  if (!origin) return true;
  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.protocol === "http:" &&
      [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`].includes(parsedOrigin.host);
  } catch {
    return false;
  }
}

async function readRequestBody(request: IncomingMessage): Promise<unknown> {
  const parsedBody = (request as IncomingMessage & { body?: unknown }).body;
  if (parsedBody !== undefined) return parsedBody;
  let body = "";
  for await (const chunk of request) {
    body += chunk.toString();
    if (body.length > 64 * 1024) throw new Error("Request body is too large.");
  }
  if (!body) return {};
  return JSON.parse(body) as unknown;
}

export interface WebDashboardOptions {
  statePath: string;
  port?: number;
  host?: string;
  repository?: StateRepository;
  enqueueProject?: (projectId: string) => Promise<void>;
  auth?: { redisUrl: string; username: string; passwordHash: string; sessionSecret: string; secureCookies?: boolean };
  remoteBinding?: boolean;
  getBoundPort?: () => number;
}

export function createDashboardRequestHandler(options: WebDashboardOptions): {
  handle: (request: IncomingMessage, response: ServerResponse) => Promise<void>;
  close: () => Promise<void>;
} {
  const port = options.port ?? 4173;
  const host = options.host ?? "127.0.0.1";
  const remoteBinding = options.remoteBinding ?? !["127.0.0.1", "localhost", "::1"].includes(host);
  if (remoteBinding && !options.auth) {
    throw new Error("Refusing remote dashboard binding without Redis-backed login authentication.");
  }
  const auth = options.auth ? new SessionAuth(options.auth.redisUrl, options.auth.username, options.auth.passwordHash, options.auth.sessionSecret) : undefined;
  const dashboard = new DashboardService(options.repository ?? new JsonPersistence(options.statePath), options.enqueueProject);
  const handle = async (request: IncomingMessage, response: ServerResponse) => {
    response.setHeader("x-content-type-options", "nosniff");
    response.setHeader("x-frame-options", "DENY");
    response.setHeader("referrer-policy", "no-referrer");
    response.setHeader("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");

    if (!remoteBinding && !requestIsLocal(request, options.getBoundPort?.() ?? port)) {
      sendJson(response, 403, { error: "Local dashboard access only." });
      return;
    }

    const url = new URL(request.url ?? "/", `http://127.0.0.1:${port}`);
    try {
      if (request.method === "GET" && url.pathname === "/healthz") {
        sendJson(response, 200, { status: "ok" });
        return;
      }
      const cookieHeader = request.headers.cookie ?? "";
      const sessionCookie = cookieHeader.split(";").map((part) => part.trim()).find((part) => part.startsWith("dev_team_session="))?.slice("dev_team_session=".length);
      if (request.method === "GET" && (url.pathname === "/signup" || url.pathname === "/api/signup-page")) {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
        response.end(accountSignupHtml);
        return;
      }
      if (request.method === "GET" && url.pathname === "/api/session") {
        const session = auth ? await auth.readSession(sessionCookie) : undefined;
        sendJson(response, 200, auth ? { authenticated: Boolean(session), username: session?.username, csrfToken: session?.csrfToken } : { authenticated: true, csrfToken: "local" });
        return;
      }
      if (request.method === "POST" && url.pathname === "/api/signup" && auth) {
        if (!/^application\/json(?:\s*;|$)/i.test(request.headers["content-type"] ?? "")) {
          sendJson(response, 415, { error: "Expected application/json." });
          return;
        }
        const origin = request.headers.origin;
        let sameOrigin = false;
        try {
          const parsed = origin ? new URL(origin) : undefined;
          sameOrigin = Boolean(parsed && (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.host === request.headers.host);
        } catch {
          sameOrigin = false;
        }
        if (!origin || (remoteBinding && !sameOrigin)) {
          sendJson(response, 403, { error: "Cross-origin sign-up is not allowed." });
          return;
        }
        const input = await readRequestBody(request) as { username?: unknown; password?: unknown };
        if (typeof input.username !== "string" || typeof input.password !== "string") {
          sendJson(response, 400, { error: "Username and password are required." });
          return;
        }
        const identity = await auth.register(input.username, input.password, request.socket.remoteAddress ?? "unknown");
        response.setHeader("set-cookie", `dev_team_session=${identity.sessionToken}; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200${options.auth?.secureCookies ? "; Secure" : ""}`);
        sendJson(response, 201, { authenticated: true, csrfToken: identity.csrfToken });
        return;
      }
      if (request.method === "POST" && url.pathname === "/api/login" && auth) {
        if (!/^application\/json(?:\s*;|$)/i.test(request.headers["content-type"] ?? "")) {
          sendJson(response, 415, { error: "Expected application/json." });
          return;
        }
        const origin = request.headers.origin;
        let sameOrigin = false;
        try {
          const parsed = origin ? new URL(origin) : undefined;
          sameOrigin = Boolean(parsed && (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.host === request.headers.host);
        } catch {
          sameOrigin = false;
        }
        if (!origin || (remoteBinding && !sameOrigin)) {
          sendJson(response, 403, { error: "Cross-origin login is not allowed." });
          return;
        }
        const input = await readRequestBody(request) as { username?: unknown; password?: unknown };
        if (typeof input.username !== "string" || typeof input.password !== "string" || input.password.length > 1024) {
          sendJson(response, 400, { error: "Username and password are required." });
          return;
        }
        const identity = await auth.login(input.username, input.password, request.socket.remoteAddress ?? "unknown");
        response.setHeader("set-cookie", `dev_team_session=${identity.sessionToken}; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200${options.auth?.secureCookies ? "; Secure" : ""}`);
        sendJson(response, 200, { authenticated: true, csrfToken: identity.csrfToken });
        return;
      }
      const session = auth ? await auth.readSession(sessionCookie) : undefined;
      const actor = session
        ? { userId: session.userId, role: session.role }
        : { userId: "local", role: "admin" as const };
      if (auth && request.method === "POST" && url.pathname === "/api/logout" && session) {
        if (request.headers["x-csrf-token"] !== session.csrfToken) {
          sendJson(response, 403, { error: "Invalid CSRF token." });
          return;
        }
        await auth.logout(sessionCookie);
        response.setHeader("set-cookie", `dev_team_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${options.auth?.secureCookies ? "; Secure" : ""}`);
        sendJson(response, 200, { authenticated: false });
        return;
      }
      if (auth && !session) {
        if (request.method === "GET" && url.pathname === "/") {
          response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
          response.end(brandedLoginHtml);
        } else {
          sendJson(response, 401, { error: "Sign in is required." });
        }
        return;
      }
      if (auth && request.method === "POST" && request.headers["x-csrf-token"] !== session?.csrfToken) {
        sendJson(response, 403, { error: "Invalid CSRF token." });
        return;
      }
      if (request.method === "GET" && url.pathname === "/") {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
        response.end(dashboardHtml);
        return;
      }
      if (request.method === "GET" && url.pathname === "/api/state") {
        sendJson(response, 200, await dashboard.getSnapshot(actor));
        return;
      }
      if (request.method === "POST" && url.pathname === "/api/projects") {
        if (!/^application\/json(?:\s*;|$)/i.test(request.headers["content-type"] ?? "")) {
          sendJson(response, 415, { error: "Expected application/json." });
          return;
        }
        const input = await readRequestBody(request);
        const state = await dashboard.createProject(input, actor);
        sendJson(response, 201, { state, queued: Boolean(options.enqueueProject) });
        return;
      }
      const approvalMatch = url.pathname.match(/^\/api\/approvals\/([^/]+)\/(approve|reject)$/);
      if (request.method === "POST" && approvalMatch) {
        if (!/^application\/json(?:\s*;|$)/i.test(request.headers["content-type"] ?? "")) {
          sendJson(response, 415, { error: "Expected application/json." });
          return;
        }
        await readRequestBody(request);
        const state = await dashboard.decide(decodeURIComponent(approvalMatch[1] ?? ""), approvalMatch[2] as "approve" | "reject", actor);
        sendJson(response, 200, { state });
        return;
      }
      sendJson(response, 404, { error: "Not found." });
    } catch (error: unknown) {
      sendJson(response, 400, { error: error instanceof Error ? error.message : "Request failed." });
    }
  };
  return { handle, close: async () => { await auth?.close(); } };
}

export function startWebDashboard(options: WebDashboardOptions): Promise<{ close: () => Promise<void>; port: number }> {
  const port = options.port ?? 4173;
  const host = options.host ?? "127.0.0.1";
  let boundPort = port;
  const routes = createDashboardRequestHandler({ ...options, getBoundPort: () => boundPort });
  const server = createServer(routes.handle);
  return new Promise((resolve, reject) => {
    server.once("error", (error) => {
      void routes.close();
      reject(error);
    });
    server.listen(port, host, () => {
      server.removeListener("error", reject);
      const address = server.address();
      const actualPort = address && typeof address === "object" ? address.port : port;
      boundPort = actualPort;
      resolve({
        port: actualPort,
        close: async () => {
          await new Promise<void>((closeResolve, closeReject) =>
            server.close((error) => error ? closeReject(error) : closeResolve()),
          );
          await routes.close();
        },
      });
    });
  });
}
