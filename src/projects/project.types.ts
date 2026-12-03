export interface Project {
  id: string;

  name: string;

  description: string;

  requirements: string[];

  techStack: string[];

  status: "planning" | "in_progress" | "completed";

  workspacePath: string;
}