import { NextResponse } from "next/server";
import { streamText } from "ai";
import { resolveUserFromRequest } from "@/lib/auth";
import { listUserOrders } from "@/lib/commerce";
import {
  buildGenieSystemPrompt,
  createMcpToolBridge,
} from "@/lib/genie-agent";
import { resolveLanguageModel } from "@/lib/llm";

export const maxDuration = 60;

export async function POST(req: Request) {
  const user = await resolveUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const messages = Array.isArray(body?.messages) ? body.messages : [];
    const { model } = resolveLanguageModel();
    const pastOrders = await listUserOrders(user, 5);
    const system = buildGenieSystemPrompt(user, pastOrders);
    const bridge = await createMcpToolBridge(user);

    const result = streamText({
      model,
      system,
      messages,
      tools: bridge.tools,
      maxSteps: 12,
      temperature: 0.2,
      onFinish: async () => {
        await bridge.close();
      },
    });

    return result.toDataStreamResponse({
      getErrorMessage: (err) =>
        err instanceof Error ? err.message : "Agent streaming error",
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to run Genie chat";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
