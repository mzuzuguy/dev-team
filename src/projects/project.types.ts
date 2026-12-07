export interface Project {
  id: string;

  /** Account that owns this project's data. Missing only on legacy/admin projects. */
  ownerId?: string;

  name: string;

  description: string;

  requirements: string[];

  techStack: string[];

  status: "planning" | "in_progress" | "completed";

  workspacePath: string;
}
