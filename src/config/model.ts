import "dotenv/config";
import { ChatGoogle } from "@langchain/google";

const apiKey = process.env.GOOGLE_API_KEY;

if (!apiKey) {
  throw new Error("GOOGLE_API_KEY is missing from .env");
}

export const model = new ChatGoogle(
  process.env.GOOGLE_MODEL ?? "gemini-3.5-flash-lite",
  {
    apiKey,
    temperature: 0,
    maxRetries: 2,
  },
);