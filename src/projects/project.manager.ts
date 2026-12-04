import type { Project } from "./project.types.js";

export function createProject(
  project: Project,
): Project {
  if (!project.id.trim()) {
    throw new Error("Project ID is required.");
  }
  if (!project.name.trim()) {
    throw new Error("Project name is required.");
  }
  if (!project.description.trim()) {
    throw new Error("Project description is required.");
  }
  if (!project.workspacePath.trim()) {
    throw new Error("Project workspace path is required.");
  }
  if (!Array.isArray(project.requirements)) {
    throw new Error("Project requirements must be an array.");
  }
  if (!Array.isArray(project.techStack)) {
    throw new Error("Project technology stack must be an array.");
  }

  return {
    ...project,
    requirements: [...project.requirements],
    techStack: [...project.techStack],
  };
}