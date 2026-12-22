import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { getUserByToken } from "@/lib/auth";
import { createTwiggyMcpServer } from "@/lib/mcp-server";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id",
};

function withCors(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) {
    headers.set(k, v);
  }
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

async function authenticateBearer(req: Request) {
  const auth = req.headers.get("authorization");
  if (!auth || !auth.toLowerCase().startsWith("bearer ")) {
    return null;
  }
  const token = auth.slice(7).trim();
  if (!token) return null;
  return await getUserByToken(token);
}

async function handleMcpRequest(req: Request): Promise<Response> {
  const user = await authenticateBearer(req);
  if (!user) {
    return withCors(
      new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          error: {
            code: -32001,
            message:
              "Unauthorized: provide a valid Authorization: Bearer <token> header (obtainable via POST /api/eval/token or your Twiggy profile).",
          },
          id: null,
        }),
        {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }
      )
    );
  }

  // Stateless Streamable HTTP servers return 405 for standalone GET SSE streams
  if (req.method === "GET") {
    return withCors(
      new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          error: {
            code: -32000,
            message: "Method not allowed: use POST /mcp for stateless Streamable HTTP.",
          },
          id: null,
        }),
        {
          status: 405,
          headers: {
            "Content-Type": "application/json",
            Allow: "POST, DELETE, OPTIONS",
          },
        }
      )
    );
  }

  // Normalize Accept header so both strict MCP clients and simple JSON clients succeed
  const rawAccept = req.headers.get("accept") ?? "";
  let normalizedReq = req;
  if (
    req.method === "POST" &&
    (!rawAccept.includes("application/json") ||
      !rawAccept.includes("text/event-stream"))
  ) {
    const newHeaders = new Headers(req.headers);
    newHeaders.set("accept", "application/json, text/event-stream");
    normalizedReq = new Request(req.url, {
      method: req.method,
      headers: newHeaders,
      body: await req.clone().arrayBuffer(),
    });
  }

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  const server = createTwiggyMcpServer(user);
  await server.connect(transport);

  try {
    const response = await transport.handleRequest(normalizedReq);
    return withCors(response);
  } finally {
    await server.close().catch(() => {});
  }
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: Request) {
  return handleMcpRequest(req);
}

export async function GET(req: Request) {
  return handleMcpRequest(req);
}

export async function DELETE(req: Request) {
  return handleMcpRequest(req);
}
