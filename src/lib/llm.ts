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
    const modelId = process.env.LLM_MODEL || "gemini-3.5-flash-lite";
    const thoughtSignatures = new Map<string, string>();
    const sigKey = (name: string, args: unknown) =>
      `${name}:${JSON.stringify(args ?? {})}`;

    const recordSignaturesFromJson = (payload: unknown) => {
      if (!payload || typeof payload !== "object") return;
      const candidates = (payload as { candidates?: Array<{ content?: { parts?: Array<Record<string, unknown>> } }> }).candidates;
      if (!Array.isArray(candidates)) return;
      for (const cand of candidates) {
        const parts = cand?.content?.parts;
        if (!Array.isArray(parts)) continue;
        for (const part of parts) {
          const fc = part?.functionCall as { name?: string; args?: unknown } | undefined;
          const sig =
            (part?.thoughtSignature as string | undefined) ||
            (part?.thought_signature as string | undefined);
          if (fc?.name && sig) {
            thoughtSignatures.set(sigKey(fc.name, fc.args), sig);
          }
        }
      }
    };

    const geminiFetch: typeof fetch = async (input, init) => {
      let nextInit = init;
      if (typeof init?.body === "string") {
        try {
          const parsed = JSON.parse(init.body) as {
            contents?: Array<{ parts?: Array<Record<string, unknown>> }>;
          };
          let modified = false;
          for (const content of parsed.contents ?? []) {
            for (const part of content.parts ?? []) {
              const fc = part?.functionCall as { name?: string; args?: unknown } | undefined;
              if (fc?.name && !part.thoughtSignature && !part.thought_signature) {
                const saved = thoughtSignatures.get(sigKey(fc.name, fc.args));
                part.thoughtSignature = saved || "skip_thought_signature_validator";
                modified = true;
              }
            }
          }
          if (modified) {
            nextInit = { ...init, body: JSON.stringify(parsed) };
          }
        } catch {
          // leave non-JSON bodies unchanged
        }
      }

      const res = await fetch(input, nextInit);
      const ct = res.headers.get("content-type") || "";
      if (ct.includes("application/json")) {
        try {
          recordSignaturesFromJson(await res.clone().json());
        } catch {
          // ignore non-JSON responses
        }
      } else if (ct.includes("text/event-stream") && res.body) {
        const [clientStream, inspectStream] = res.body.tee();
        (async () => {
          const reader = inspectStream.getReader();
          const decoder = new TextDecoder();
          let buf = "";
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += decoder.decode(value, { stream: true });
            const lines = buf.split("\n");
            buf = lines.pop() ?? "";
            for (const line of lines) {
              const trimmed = line.trim();
              if (trimmed.startsWith("data:")) {
                const jsonStr = trimmed.slice(5).trim();
                if (jsonStr && jsonStr !== "[DONE]") {
                  try {
                    recordSignaturesFromJson(JSON.parse(jsonStr));
                  } catch {
                    // ignore partial chunks
                  }
                }
              }
            }
          }
        })().catch(() => {});
        return new Response(clientStream, {
          status: res.status,
          statusText: res.statusText,
          headers: res.headers,
        });
      }
      return res;
    };

    const google = createGoogleGenerativeAI({
      apiKey: geminiKey,
      fetch: geminiFetch,
    });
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
