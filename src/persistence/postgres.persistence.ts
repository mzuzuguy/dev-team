import { Pool, type PoolClient } from "pg";
import type { ApprovalRequest } from "../approvals/approval.manager.js";
import type { Project } from "../projects/project.types.js";
import type { DevelopmentTask, TaskActivity } from "../tasks/task.types.js";
import { emptyDevTeamState, type DevTeamState, type StateRepository } from "./persistence.types.js";
import { persistenceMigrations } from "./migrations.js";

interface RevisionRow { revision: string }

export class StateConflictError extends Error {
  constructor() {
    super("Project state changed in another process. Reload before applying this update.");
    this.name = "StateConflictError";
  }
}

export class PostgresPersistence implements StateRepository {
  private migrationPromise?: Promise<void>;
  private loadedRevision?: bigint;
  private writeQueue: Promise<void> = Promise.resolve();

  private readonly pool: Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({
      connectionString,
      max: 5,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30000,
      statement_timeout: 30000,
    });
  }

  async load(): Promise<DevTeamState> {
    await this.ensureSchema();
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const revisionResult = await client.query<RevisionRow>(
        "SELECT revision::text AS revision FROM dev_team_revision WHERE singleton = TRUE",
      );
      const revision = BigInt(revisionResult.rows[0]?.revision ?? "0");
      const [projectRows, approvalRows, taskRows, dependencyRows] = await Promise.all([
        client.query("SELECT id, owner_id, name, description, requirements, tech_stack, status, workspace_path FROM dev_team_projects ORDER BY id"),
        client.query("SELECT id, action, description, status, requested_at FROM dev_team_approvals ORDER BY requested_at, id"),
        client.query("SELECT id, project_id, title, description, priority, status, assigned_agent, approval_id, result, error, attempts, activity FROM dev_team_tasks ORDER BY project_id, id"),
        client.query("SELECT task_id, depends_on_task_id FROM dev_team_task_dependencies ORDER BY task_id, depends_on_task_id"),
      ]);
      const dependencies = new Map<string, string[]>();
      for (const row of dependencyRows.rows) {
        const taskDependencies = dependencies.get(row.task_id) ?? [];
        taskDependencies.push(row.depends_on_task_id);
        dependencies.set(row.task_id, taskDependencies);
      }

      const projects: Project[] = projectRows.rows.map((row) => ({
        id: row.id,
        ownerId: row.owner_id ?? undefined,
        name: row.name,
        description: row.description,
        requirements: row.requirements as string[],
        techStack: row.tech_stack as string[],
        status: row.status as Project["status"],
        workspacePath: row.workspace_path,
      }));
      const approvals: ApprovalRequest[] = approvalRows.rows.map((row) => ({
        id: row.id,
        action: row.action,
        description: row.description,
        status: row.status as ApprovalRequest["status"],
        requestedAt: row.requested_at,
      }));
      const tasks: DevelopmentTask[] = taskRows.rows.map((row) => ({
        id: row.id,
        projectId: row.project_id,
        title: row.title,
        description: row.description,
        priority: row.priority as DevelopmentTask["priority"],
        status: row.status as DevelopmentTask["status"],
        assignedAgent: row.assigned_agent ?? undefined,
        approvalId: row.approval_id ?? undefined,
        result: row.result ?? undefined,
        error: row.error ?? undefined,
        attempts: row.attempts,
        dependsOn: dependencies.get(row.id) ?? [],
        activity: (row.activity ?? []) as TaskActivity[],
      }));

      await client.query("COMMIT");
      this.loadedRevision = revision;
      return { ...emptyDevTeamState(), projects, tasks, approvals };
    } catch (error: unknown) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  save(state: DevTeamState): Promise<void> {
    const operation = this.writeQueue.then(() => this.saveState(state));
    this.writeQueue = operation.catch(() => undefined);
    return operation;
  }

  async close(): Promise<void> {
    await this.writeQueue;
    await this.pool.end();
  }

  private async saveState(state: DevTeamState): Promise<void> {
    await this.ensureSchema();
    if (this.loadedRevision === undefined) await this.load();
    const expectedRevision = this.loadedRevision!;
    const projectIds = new Set(state.projects.map((project) => project.id));
    const taskProjects = new Map<string, string>();
    for (const task of state.tasks) {
      const projectId = task.projectId ?? (state.projects.length === 1 ? state.projects[0]!.id : undefined);
      if (!projectId || !projectIds.has(projectId)) {
        throw new Error(`Task ${task.id} is missing a valid projectId.`);
      }
      taskProjects.set(task.id, projectId);
      for (const dependencyId of task.dependsOn) {
        if (taskProjects.has(dependencyId) && taskProjects.get(dependencyId) !== projectId) {
          throw new Error(`Task ${task.id} depends on a task from another project: ${dependencyId}`);
        }
      }
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const revisionResult = await client.query<RevisionRow>(
        "SELECT revision::text AS revision FROM dev_team_revision WHERE singleton = TRUE FOR UPDATE",
      );
      const actualRevision = BigInt(revisionResult.rows[0]?.revision ?? "0");
      if (actualRevision !== expectedRevision) throw new StateConflictError();

      await client.query("DELETE FROM dev_team_task_dependencies");
      await client.query("DELETE FROM dev_team_tasks");
      await client.query("DELETE FROM dev_team_approvals");
      await client.query("DELETE FROM dev_team_projects");

      for (const project of state.projects) {
        await client.query(
          `INSERT INTO dev_team_projects(id, owner_id, name, description, requirements, tech_stack, status, workspace_path)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8)`,
          [project.id, project.ownerId ?? null, project.name, project.description, JSON.stringify(project.requirements), JSON.stringify(project.techStack), project.status, project.workspacePath],
        );
      }
      for (const approval of state.approvals) {
        await client.query(
          `INSERT INTO dev_team_approvals(id, action, description, status, requested_at)
           VALUES ($1, $2, $3, $4, $5)`,
          [approval.id, approval.action, approval.description, approval.status, approval.requestedAt],
        );
      }
      for (const task of state.tasks) {
        await client.query(
          `INSERT INTO dev_team_tasks(id, project_id, title, description, priority, status, assigned_agent, approval_id, result, error, attempts, activity)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb)`,
          [task.id, taskProjects.get(task.id), task.title, task.description, task.priority, task.status, task.assignedAgent ?? null, task.approvalId ?? null, task.result ?? null, task.error ?? null, task.attempts ?? 0, JSON.stringify(task.activity ?? [])],
        );
      }
      for (const task of state.tasks) {
        for (const dependencyId of task.dependsOn) {
          if (taskProjects.get(dependencyId) !== taskProjects.get(task.id)) {
            throw new Error(`Task ${task.id} depends on a task from another project: ${dependencyId}`);
          }
          await client.query(
            `INSERT INTO dev_team_task_dependencies(project_id, task_id, depends_on_task_id)
             VALUES ($1, $2, $3)`,
            [taskProjects.get(task.id), task.id, dependencyId],
          );
        }
      }
      await client.query(
        "UPDATE dev_team_revision SET revision = revision + 1 WHERE singleton = TRUE",
      );
      await client.query("COMMIT");
      this.loadedRevision = actualRevision + 1n;
    } catch (error: unknown) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private ensureSchema(): Promise<void> {
    this.migrationPromise ??= this.runMigrations();
    return this.migrationPromise;
  }

  private async runMigrations(): Promise<void> {
    const client: PoolClient = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock($1)", [193746201]);
      await client.query(
        "CREATE TABLE IF NOT EXISTS dev_team_schema_migrations (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
      );
      for (const migration of persistenceMigrations) {
        const found = await client.query(
          "SELECT 1 FROM dev_team_schema_migrations WHERE version = $1",
          [migration.version],
        );
        if (found.rowCount) continue;
        await client.query(migration.sql);
        await client.query(
          "INSERT INTO dev_team_schema_migrations(version) VALUES ($1)",
          [migration.version],
        );
      }
      await client.query("COMMIT");
    } catch (error: unknown) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}
