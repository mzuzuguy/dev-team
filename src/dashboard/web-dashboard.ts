import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { JsonPersistence } from "../persistence/json.persistence.js";
import { DashboardService } from "./dashboard.service.js";

const dashboardHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="dark">
  <title>Dev Team Dashboard</title>
  <style>
    :root{font-family:Inter,ui-sans-serif,system-ui,sans-serif;color:#edf2f7;background:#0c1220;font-synthesis:none}
    *{box-sizing:border-box}body{margin:0}.shell{max-width:1180px;margin:auto;padding:36px 24px 64px}
    header{display:flex;justify-content:space-between;align-items:center;gap:20px;margin-bottom:30px}
    h1{font-size:26px;letter-spacing:-.04em;margin:0}.sub{color:#8e9bb0;font-size:13px;margin-top:7px}
    .live{font-size:12px;color:#70dfbd;border:1px solid #245d51;border-radius:99px;padding:7px 11px}
    .stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:25px}
    .card,.panel{background:#121b2c;border:1px solid #202d42;border-radius:13px}
    .card{padding:17px}.label{font-size:12px;color:#91a0b7}.value{font-size:27px;font-weight:650;margin-top:9px}
    .columns{display:grid;grid-template-columns:1.35fr 1fr;gap:16px}.panel{padding:18px;min-width:0}
    h2{font-size:15px;margin:0 0 15px}.section-head{display:flex;justify-content:space-between;align-items:center}
    .muted{color:#8e9bb0;font-size:12px}table{width:100%;border-collapse:collapse;font-size:13px}
    th{text-align:left;color:#8190a8;font-weight:500;font-size:11px;text-transform:uppercase;letter-spacing:.07em;padding:10px 8px;border-bottom:1px solid #263249}
    td{padding:12px 8px;border-bottom:1px solid #1e2a3d;vertical-align:top}tr:last-child td{border:0}
    .status{display:inline-block;border-radius:30px;padding:4px 8px;background:#202d42;color:#afc1db;font-size:11px;white-space:nowrap}
    .status.completed,.status.approved{background:#143b35;color:#79dfbf}.status.failed,.status.rejected,.status.cancelled{background:#492630;color:#ff9eab}
    .status.awaiting_approval,.status.pending{background:#493719;color:#ffd17a}.approval{padding:14px 0;border-bottom:1px solid #263249}.approval:last-child{border:0}
    .approval-title{font-size:13px;line-height:1.5;overflow-wrap:anywhere}.actions{display:flex;gap:8px;margin-top:10px}
    button{border:1px solid #35435c;color:#dce6f3;background:#1a263a;border-radius:7px;padding:7px 11px;cursor:pointer;font:inherit;font-size:12px}
    button:hover{background:#263752}.approve{border-color:#286853;color:#83e0bd}.reject{border-color:#713646;color:#ffabb6}
    .empty{color:#8290a5;text-align:center;padding:25px 8px;font-size:13px}.project{margin:0 0 14px;padding:0 0 14px;border-bottom:1px solid #263249}
    .project:last-child{border:0;padding:0;margin:0}.project-name{font-weight:600;font-size:14px}.project-description{color:#91a0b7;font-size:12px;line-height:1.5;margin-top:6px}
    #notice{position:fixed;right:22px;bottom:22px;background:#1d2b42;border:1px solid #405572;padding:12px 16px;border-radius:9px;display:none;font-size:13px}
    @media(max-width:800px){.columns{grid-template-columns:1fr}.stats{grid-template-columns:repeat(2,minmax(0,1fr))}.shell{padding:24px 14px}}
  </style>
</head>
<body><main class="shell">
  <header><div><h1>Development team</h1><div class="sub">Project progress and approval queue</div></div><div class="live">Local dashboard - refreshes every 5s</div></header>
  <section class="stats" id="stats"></section>
  <section class="columns">
    <div class="panel"><div class="section-head"><h2>Tasks</h2><span id="task-count" class="muted"></span></div><div id="tasks"></div></div>
    <div>
      <div class="panel" style="margin-bottom:16px"><div class="section-head"><h2>Approvals</h2><span id="approval-count" class="muted"></span></div><div id="approvals"></div></div>
      <div class="panel"><h2>Projects</h2><div id="projects"></div></div>
    </div>
  </section>
</main><div id="notice" role="status"></div>
<script>
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const badge=s=>'<span class="status '+esc(s)+'">'+esc(String(s||'unknown').replaceAll('_',' '))+'</span>';
function render(state){
 const tasks=state.tasks||[], approvals=state.approvals||[], projects=state.projects||[];
 const count=(s)=>tasks.filter(t=>t.status===s).length;
 document.getElementById('stats').innerHTML=[['Projects',projects.length],['Total tasks',tasks.length],['Completed',count('completed')],['Needs approval',approvals.filter(a=>a.status==='pending').length]].map(([k,v])=>'<div class="card"><div class="label">'+k+'</div><div class="value">'+v+'</div></div>').join('');
 document.getElementById('task-count').textContent=tasks.length+' total';
 document.getElementById('tasks').innerHTML=tasks.length?'<table><thead><tr><th>Task</th><th>Agent</th><th>Status</th></tr></thead><tbody>'+tasks.map(t=>'<tr><td><strong>'+esc(t.title)+'</strong><div class="muted" style="margin-top:5px">'+esc(t.id)+'</div></td><td>'+esc(t.assignedAgent||'-')+'</td><td>'+badge(t.status)+'</td></tr>').join('')+'</tbody></table>':'<div class="empty">No tasks yet</div>';
 const pending=approvals.filter(a=>a.status==='pending');
 document.getElementById('approval-count').textContent=pending.length+' pending';
 document.getElementById('approvals').innerHTML=pending.length?pending.map(a=>'<article class="approval"><div class="approval-title"><strong>'+esc(a.action)+'</strong><br>'+esc(a.description)+'</div><div class="actions"><button class="approve" data-id="'+esc(a.id)+'" data-decision="approve">Approve</button><button class="reject" data-id="'+esc(a.id)+'" data-decision="reject">Reject</button></div></article>').join(''):'<div class="empty">Nothing needs approval</div>';
 document.getElementById('projects').innerHTML=projects.length?projects.map(p=>'<article class="project"><div class="project-name">'+esc(p.name)+' '+badge(p.status)+'</div><div class="project-description">'+esc(p.description)+'</div></article>').join(''):'<div class="empty">No projects saved</div>';
}
async function refresh(){try{const r=await fetch('/api/state',{cache:'no-store'});if(!r.ok)throw Error('Dashboard request failed');render(await r.json())}catch(e){show(e.message)}}
let noticeTimer;function show(message){const n=document.getElementById('notice');n.textContent=message;n.style.display='block';clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>n.style.display='none',3200)}
document.addEventListener('click',async e=>{const b=e.target.closest('button[data-decision]');if(!b)return;b.disabled=true;try{const r=await fetch('/api/approvals/'+encodeURIComponent(b.dataset.id)+'/'+b.dataset.decision,{method:'POST',headers:{'content-type':'application/json'},body:'{}'});const v=await r.json();if(!r.ok)throw Error(v.error||'Decision failed');show('Approval '+b.dataset.decision+'d');render(v.state)}catch(err){show(err.message)}finally{b.disabled=false}});
refresh();setInterval(refresh,5000);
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
  let body = "";
  for await (const chunk of request) {
    body += chunk.toString();
    if (body.length > 2048) throw new Error("Request body is too large.");
  }
  if (!body) return {};
  return JSON.parse(body) as unknown;
}

export function startWebDashboard(options: {
  statePath: string;
  port?: number;
}): Promise<{ close: () => Promise<void>; port: number }> {
  const port = options.port ?? 4173;
  let boundPort = port;
  const dashboard = new DashboardService(new JsonPersistence(options.statePath));
  const server = createServer(async (request, response) => {
    response.setHeader("x-content-type-options", "nosniff");
    response.setHeader("x-frame-options", "DENY");
    response.setHeader("referrer-policy", "no-referrer");
    response.setHeader("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");

    if (!requestIsLocal(request, boundPort)) {
      sendJson(response, 403, { error: "Local dashboard access only." });
      return;
    }

    const url = new URL(request.url ?? "/", `http://127.0.0.1:${port}`);
    try {
      if (request.method === "GET" && url.pathname === "/") {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
        response.end(dashboardHtml);
        return;
      }
      if (request.method === "GET" && url.pathname === "/api/state") {
        sendJson(response, 200, await dashboard.getSnapshot());
        return;
      }
      const approvalMatch = url.pathname.match(/^\/api\/approvals\/([^/]+)\/(approve|reject)$/);
      if (request.method === "POST" && approvalMatch) {
        if (!/^application\/json(?:\s*;|$)/i.test(request.headers["content-type"] ?? "")) {
          sendJson(response, 415, { error: "Expected application/json." });
          return;
        }
        await readRequestBody(request);
        const state = await dashboard.decide(decodeURIComponent(approvalMatch[1] ?? ""), approvalMatch[2] as "approve" | "reject");
        sendJson(response, 200, { state });
        return;
      }
      sendJson(response, 404, { error: "Not found." });
    } catch (error: unknown) {
      sendJson(response, 400, { error: error instanceof Error ? error.message : "Request failed." });
    }
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.removeListener("error", reject);
      const address = server.address();
      const actualPort = address && typeof address === "object" ? address.port : port;
      boundPort = actualPort;
      resolve({
        port: actualPort,
        close: () => new Promise((closeResolve, closeReject) =>
          server.close((error) => error ? closeReject(error) : closeResolve()),
        ),
      });
    });
  });
}
