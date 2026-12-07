# External worker deployment status

## Intended job flow

```text
Browser -> Vercel API -> Layerbase Redis/BullMQ -> GKE worker -> PostgreSQL
```

Vercel currently writes a small project ID job to Redis and returns. Redis is the queue; Vercel does not run or retain the long-running agent job. A continuously running external worker consumes that Redis queue. Keeping the queue is the recovery path for a worker restart; making the Vercel request call a worker directly would not provide the same durable dispatch behavior.

## Current blocker

The production worker cannot be deployed yet. `loadRuntimeConfig()` intentionally rejects `NODE_ENV=production`, and `TerminalTool` currently runs project-controlled npm scripts as child processes of the worker. Public account registration means an arbitrary internet user can submit and approve work. Removing the guard or running the worker with `NODE_ENV=development` would run that code on the worker host without task isolation.

Account data is now filtered by owner in the dashboard API and project workspaces are namespaced by owner. The worker still has shared database and filesystem access, so this is not yet a worker tenant boundary.

## Required worker design

The chosen target is GKE Autopilot with GKE Sandbox. Implement a control worker that consumes BullMQ jobs and launches a disposable gVisor sandbox per approved task. The sandbox must have a per-task workspace, no host paths, no service-account token, no database/Redis/model secrets, strict resource limits, and denied-by-default egress. The control worker must expose only the job's owning project and task data to that sandbox and persist results through an authenticated, narrow interface. Apply the GKE recommended sandbox admission policy and verify the pod runtime class before enabling production execution.

GKE Autopilot supports sandboxed workloads using gVisor; Google's current sandbox guidance requires explicit sandbox configuration and recommends enforcing it with an admission policy. See [GKE Sandbox](https://cloud.google.com/kubernetes-engine/docs/how-to/sandbox-pods), [Agent Sandbox on GKE](https://cloud.google.com/kubernetes-engine/docs/how-to/agent-sandbox), and [Autopilot cluster setup](https://cloud.google.com/kubernetes-engine/docs/how-to/creating-an-autopilot-cluster).

## Deployment inputs still required

- Google Cloud project ID with billing enabled and permission to create GKE Autopilot, Artifact Registry, Secret Manager, and Workload Identity resources.
- GKE region. `africa-south1` is a reasonable starting proposal for a South Africa owner, subject to validating service availability and data-residency needs.
- A container registry, worker service account, network policy, and approved Google model API credentials.
- A staging environment and passing sandbox escape, secret-access, network, resource-limit, tenant-isolation, and queue-recovery checks.

Do not deploy `node dist/worker.js` as an unrestricted production process. The existing local Compose worker runs in development mode for trusted local projects only.
