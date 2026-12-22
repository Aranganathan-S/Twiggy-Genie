import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:3099";

async function main() {
  // 1. Verify /mcp rejects unauthenticated request
  const unauthRes = await fetch(`${BASE_URL}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
  if (unauthRes.status !== 401) {
    throw new Error(`Expected 401 for unauthenticated /mcp, got ${unauthRes.status}`);
  }
  console.log("PASS: Unauthenticated /mcp rejected with 401");

  // 2. Verify POST /api/eval/token contract
  const tokenRes = await fetch(`${BASE_URL}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 500,
    }),
  });
  if (!tokenRes.ok) {
    throw new Error(`POST /api/eval/token failed: ${tokenRes.status}`);
  }
  const tokenJson = (await tokenRes.json()) as { token?: string };
  if (!tokenJson.token) {
    throw new Error("POST /api/eval/token missing token");
  }
  console.log("PASS: POST /api/eval/token returned bearer token");

  // 3. Connect real StreamableHTTPClientTransport to /mcp
  const transport = new StreamableHTTPClientTransport(
    new URL(`${BASE_URL}/mcp`),
    {
      requestInit: {
        headers: {
          Authorization: `Bearer ${tokenJson.token}`,
        },
      },
    }
  );
  const client = new Client(
    { name: "smoke-http-client", version: "1.0.0" },
    { capabilities: {} }
  );
  await client.connect(transport);

  const toolsList = await client.listTools();
  const names = toolsList.tools.map((t) => t.name).sort();
  console.log("PASS: /mcp tools/list =>", names.join(", "));

function parseToolJson(res: unknown) {
  const arr = (res as { content?: Array<{ type: string; text?: string }> }).content ?? [];
  return JSON.parse(arr[0]?.text ?? "{}");
}

  const searchRes = await client.callTool({
    name: "search_restaurants",
    arguments: { city: "Bengaluru", max_price: 300, include_closed: false },
  });
  const searchData = parseToolJson(searchRes);
  const dishId = searchData.restaurants[0].topMatchingDishes[0].id;

  await client.callTool({
    name: "add_to_cart",
    arguments: { dish_id: dishId, quantity: 1 },
  });

  const previewRes = await client.callTool({
    name: "preview_order",
    arguments: {},
  });
  const previewData = parseToolJson(previewRes);

  const placeRes = await client.callTool({
    name: "place_order",
    arguments: { confirmation_id: previewData.confirmation_id },
  });
  const placeData = parseToolJson(placeRes);
  console.log("PASS: Placed order over Streamable HTTP MCP:", placeData.orderId);

  const trackRes = await client.callTool({
    name: "track_order",
    arguments: { order_id: placeData.orderId },
  });
  const trackData = parseToolJson(trackRes);
  console.log("PASS: Tracked order status:", trackData.status);

  await client.close();
}

main().catch((err) => {
  console.error("Smoke test failed:", err);
  process.exit(1);
});
