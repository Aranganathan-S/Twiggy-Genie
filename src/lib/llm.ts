import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModelV1 } from "ai";

export interface ResolvedModel {
  model: LanguageModelV1;
  provider: string;
  modelId: string;
}

export function resolveLanguageModel(): ResolvedModel {
  const explicitProvider = process.env.LLM_PROVIDER?.trim().toLowerCase();

  const geminiKey =
    process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY;
  const groqKey = process.env.GROQ_API_KEY;
  const openrouterKey = process.env.OPENROUTER_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;

  const provider =
    explicitProvider ||
    (geminiKey
      ? "gemini"
      : groqKey
        ? "groq"
        : openrouterKey
          ? "openrouter"
          : openaiKey
            ? "openai"
            : "none");

  if (provider === "gemini") {
    if (!geminiKey) {
      throw new Error(
        "Missing GOOGLE_GENERATIVE_AI_API_KEY (or GEMINI_API_KEY) for Gemini."
      );
    }
    const modelId = process.env.LLM_MODEL || "gemini-2.5-flash";
    const google = createGoogleGenerativeAI({ apiKey: geminiKey });
    return { model: google(modelId), provider: "gemini", modelId };
  }

  if (provider === "groq") {
    if (!groqKey) {
      throw new Error("Missing GROQ_API_KEY for Groq.");
    }
    const modelId = process.env.LLM_MODEL || "llama-3.3-70b-versatile";
    const groq = createOpenAI({
      apiKey: groqKey,
      baseURL: "https://api.groq.com/openai/v1",
    });
    return { model: groq(modelId), provider: "groq", modelId };
  }

  if (provider === "openrouter") {
    if (!openrouterKey) {
      throw new Error("Missing OPENROUTER_API_KEY for OpenRouter.");
    }
    const modelId = process.env.LLM_MODEL || "google/gemini-2.5-flash";
    const openrouter = createOpenAI({
      apiKey: openrouterKey,
      baseURL: "https://openrouter.ai/api/v1",
    });
    return { model: openrouter(modelId), provider: "openrouter", modelId };
  }

  if (provider === "openai") {
    if (!openaiKey) {
      throw new Error("Missing OPENAI_API_KEY for OpenAI.");
    }
    const modelId = process.env.LLM_MODEL || "gpt-4o-mini";
    const openai = createOpenAI({ apiKey: openaiKey });
    return { model: openai(modelId), provider: "openai", modelId };
  }

  throw new Error(
    "No LLM API key configured. Set GOOGLE_GENERATIVE_AI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, or OPENAI_API_KEY in .env.local."
  );
}
