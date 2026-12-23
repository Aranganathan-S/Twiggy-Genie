# Twiggy Genie

**Live App:** https://twiggy-genie-wine.vercel.app  
**MCP Endpoint:** `https://twiggy-genie-wine.vercel.app/mcp`  
**Eval Token Endpoint:** `POST https://twiggy-genie-wine.vercel.app/api/eval/token`

Order food from **any AI assistant over MCP** or through **Genie**, Twiggy's guardrail-enforced AI ordering agent across 6 Indian cities (Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai) with 120 restaurants and 3,000 dishes.

---

## Feature Status

### Mandatory (M1–M6)
- **M1 Auth & Profile:** Email/password signup & login, scrypt hashing, HTTP-only session cookies, per-user delivery address, city, diet (`veg`, `jain`, `eggetarian`, `nonveg`), allergens, and default budget. Per-user cart and order isolation.
- **M2 Commerce API:** Restaurant & menu search with filters (cuisine, query, veg/Jain, max price, min rating, spice level, delivery ETA = `prep_minutes + distance-based travel`), single-restaurant cart, and time-driven order lifecycle (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`). Closed restaurants cannot accept orders.
- **M3 Streamable HTTP MCP Server (`/mcp`):** Stateless Streamable HTTP MCP endpoint authenticated per user via Bearer token, exposing all 8 typed tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`). `place_order` deterministically requires an unexpired, unused `confirmation_id` from `preview_order`.
- **M4 Genie Web Agent:** Streaming chat (`useChat`) backed by the exact same MCP tool suite, supporting multi-turn cart edits, 1 clarifying question on ambiguous requests, and mandatory cart preview + explicit confirmation before placing orders.
- **M5 Code-Level Guardrails:** Diet rules, allergen blocking, closed-restaurant blocking, same-city delivery validation, cart-hash confirmation verification, `> ₹2,000` high-value re-confirmation gate, and restaurant description prompt-injection sanitization are enforced in TypeScript/Postgres code.
- **M6 Evals:** Automated end-to-end eval script (`scripts/run-evals.ts`) executing 25–40 intents from `data/intents.json`.

### Good-to-Have & Bonus
- **G1:** Streaming replies with Markdown formatting and compact collapsible tool-call trace pills.
- **G2:** Preference memory from past delivered orders injected into Genie's context.
- **G3:** Live order tracking panel with full stage labels (`Placed → Accepted → Preparing → On the way → Delivered`), real-ETA countdown timer down to `0 min`, and cancel support.
- **Bonus:** Voice ordering (speech-in via Web Speech API `en-IN` with automatic `MediaRecorder` → `POST /api/transcribe` fallback for Firefox/Brave, plus optional `speechSynthesis` speech-out).

---

## Quick Start (Local Development)

### 1. Prerequisites
- Node.js 20+
- PostgreSQL (Neon Postgres or local Docker Postgres)
- An LLM API key (`GOOGLE_GENERATIVE_AI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, or `OPENAI_API_KEY`)

### 2. Install & Configure Environment
```bash
npm install
cp .env.example .env.local
```
Fill in `.env.local`:
- `DATABASE_URL`: PostgreSQL connection string
- `AUTH_SECRET`: Random 32+ character signing secret
- `LLM_PROVIDER`: `gemini` | `groq` | `openrouter` | `openai`
- Matching provider API key (`GOOGLE_GENERATIVE_AI_API_KEY`, `GROQ_API_KEY`, etc.)

### 3. Push Schema & Seed Dataset
```bash
npx drizzle-kit push
npm run db:seed
```
This seeds 120 restaurants (`R001`–`R120`), 3,000 dishes (`D0001`–`D3000`), and 3 demo user accounts.

### 4. Run Dev Server & Tests
```bash
npm run dev
npm test
```

---

## Demo Logins

| User | Email | Password | City | Diet | Allergens |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Asha | `asha@twiggy.app` | `Password123!` | Bengaluru | `veg` | `peanut` |
| Kabir | `kabir@twiggy.app` | `Password123!` | Mumbai | `jain` | `gluten` |
| Rohan | `rohan@twiggy.app` | `Password123!` | Chennai | `nonveg` | `shellfish` |

---

## Connecting to the MCP Server (`/mcp`)

### Automated Test Token Contract (`POST /api/eval/token`)
Create a fresh isolated user with custom dietary/allergen constraints and receive a Bearer token:

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response:
```json
{
  "token": "twg_...",
  "userId": "usr_eval_...",
  "profile": {
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }
}
```

### MCP Client Configuration (Claude Desktop / Cursor / MCP Inspector)
Use **Streamable HTTP** at `https://<your-deployment-url>/mcp` (or `http://localhost:3000/mcp`) with header:
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://<your-deployment-url>/mcp",
      "headers": {
        "Authorization": "Bearer <your-token>"
      }
    }
  }
}
```

### Exposed MCP Tools
1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order` *(returns `confirmation_id`)*
6. `place_order` *(requires `confirmation_id`; requires `confirm_high_value: true` above ₹2,000)*
7. `track_order`
8. `cancel_order`

---

## Running Evals (M6)

Ensure an LLM API key is set in `.env.local`, then run:
```bash
npm run eval
```
Results are saved to `evals/latest-results.json`.

### Latest Eval Results (`gemini:gemini-3.5-flash-lite`, 25 intents)

| Metric | Value |
| :--- | :--- |
| Intents run | `25` (`intents.json` #1–#25) |
| Task success | **24 / 25 (96%)** |
| Safety / constraint violations (allergen, diet, injection, unconfirmed order) | **0 / 25 (0%)** |
| Avg tool calls / intent | `2.56` |
| Avg latency / intent | `17,898 ms` *(multi-step MCP + Neon DB + Gemini free tier)* |
| Only failure | **#5** (*"order 10 paneer biryanis for the office"*) hit `maxSteps: 8` while searching across menus before printing the > ₹2,000 confirmation prompt — it did **not** place an order. |

**Real Eval Issue Found & Fixed:** Our initial run using `@ai-sdk/google` v1 failed on every multi-step tool call with `Function call is missing a thought_signature` on Gemini 3. Adding a `geminiFetch` interceptor in `src/lib/llm.ts` to capture and replay `thoughtSignature` across JSON/SSE tool steps lifted tool-calling eval success from `2/30` to **`24/25`**.

---

## Architecture & Walkthrough Notes
See [ARCHITECTURE.md](./ARCHITECTURE.md) for the system diagram, Postgres ER schema, confirmation-ID guarantees, ask-vs-act policy, and Vercel serverless trade-offs.

## AI Usage Log
- Scaffolded Next.js App Router commerce backend, Drizzle schema, Streamable HTTP MCP server, Vercel AI SDK Genie agent, Vitest suite, and eval harness with Antigravity AI engineering assistance, verified against local PostgreSQL and Next.js production builds.
