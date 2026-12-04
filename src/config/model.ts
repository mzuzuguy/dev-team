import "dotenv/config";
import { ChatGoogle } from "@langchain/google";
import { loadRuntimeConfig } from "./runtime.js";

const config = loadRuntimeConfig();
const apiKey = config.GOOGLE_API_KEY;

if (!apiKey) {
  throw new Error("GOOGLE_API_KEY is missing from .env");
}

export const model = new ChatGoogle(
  config.GOOGLE_MODEL,
  {
    apiKey,
    temperature: 0,
    maxRetries: 2,
  },
);
