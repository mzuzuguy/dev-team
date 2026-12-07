export interface PersistenceMigration {
  version: number;
  sql: string;
}

export const persistenceMigrations: PersistenceMigration[] = [
  {
    version: 1,
    sql: `
      CREATE TABLE dev_team_revision (
        singleton boolean PRIMARY KEY DEFAULT TRUE CHECK (singleton),
        revision bigint NOT NULL DEFAULT 0
      );
      INSERT INTO dev_team_revision(singleton, revision)
      VALUES (TRUE, 0) ON CONFLICT (singleton) DO NOTHING;

      CREATE TABLE dev_team_projects (
        id text PRIMARY KEY,
        name text NOT NULL,
        description text NOT NULL,
        requirements jsonb NOT NULL DEFAULT '[]'::jsonb,
        tech_stack jsonb NOT NULL DEFAULT '[]'::jsonb,
        status text NOT NULL CHECK (status IN ('planning', 'in_progress', 'completed')),
        workspace_path text NOT NULL UNIQUE
      );

      CREATE TABLE dev_team_approvals (
        id text PRIMARY KEY,
        action text NOT NULL,
        description text NOT NULL,
        status text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
        requested_at timestamptz NOT NULL
      );

      CREATE TABLE dev_team_tasks (
        id text PRIMARY KEY,
        project_id text NOT NULL REFERENCES dev_team_projects(id) ON DELETE CASCADE,
        title text NOT NULL,
        description text NOT NULL,
        priority text NOT NULL CHECK (priority IN ('high', 'medium', 'low')),
        status text NOT NULL CHECK (status IN ('pending', 'assigned', 'in_progress', 'awaiting_approval', 'completed', 'failed', 'cancelled')),
        assigned_agent text,
        approval_id text REFERENCES dev_team_approvals(id) ON DELETE SET NULL,
        result text,
        error text,
        attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
        activity jsonb NOT NULL DEFAULT '[]'::jsonb,
        UNIQUE (project_id, id)
      );

      CREATE TABLE dev_team_task_dependencies (
        project_id text NOT NULL,
        task_id text NOT NULL,
        depends_on_task_id text NOT NULL,
        PRIMARY KEY (task_id, depends_on_task_id),
        CHECK (task_id <> depends_on_task_id),
        FOREIGN KEY (project_id, task_id)
          REFERENCES dev_team_tasks(project_id, id) ON DELETE CASCADE,
        FOREIGN KEY (project_id, depends_on_task_id)
          REFERENCES dev_team_tasks(project_id, id) ON DELETE CASCADE
      );
    `,
  },
  {
    version: 2,
    sql: `
      ALTER TABLE dev_team_projects ADD COLUMN owner_id text;
      CREATE INDEX dev_team_projects_owner_id_idx ON dev_team_projects(owner_id);
    `,
  },
];
