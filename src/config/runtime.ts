import { z } from "zod";

const runtimeEnvironment = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  GOOGLE_API_KEY: z.string().trim().min(1).optional(),
  GOOGLE_MODEL: z.string().trim().min(1).default("gemini-3.5-flash-lite"),
  DEV_TEAM_STATE_PATH: z.string().trim().min(1).default(".dev-team/state.json"),
  DEV_TEAM_WORKSPACE: z.string().trim().min(1).default("./workspaces/panorama"),
});

export type RuntimeConfig = z.infer<typeof runtimeEnvironment>;

export function loadRuntimeConfig(
  environment: NodeJS.ProcessEnv = process.env,
): RuntimeConfig {
  const config = runtimeEnvironment.parse(environment);

  if (config.NODE_ENV === "production") {
    throw new Error(
      "Production mode is disabled until authenticated access, database persistence, and isolated task workers are implemented.",
    );
  }

  return config;
}
