# Twiggy Genie 🧞🍽️

A full-stack AI food-ordering platform built for the **Twiggy Genie** brief:
1. **Twiggy Commerce API** — Express + `node:sqlite`, seeded from the official 120-restaurant / 3,000-dish dataset (preserving IDs `R001`–`R120` and `D0001`–`D3000`).
2. **Remote Twiggy MCP Server** (`/mcp`) — Official `@modelcontextprotocol/sdk` Streamable HTTP endpoint with per-user Bearer authentication, typed Zod input/output schemas, server-enforced confirmation IDs, and code-level guardrails.
3. **Genie Web Agent** — React + Vite + Tailwind app with streaming SSE replies, expandable MCP tool-call traces, live cart panel, live SSE order tracking, preference memory, Hinglish support, voice ordering, weather/time suggestions, and shareable group orders.

---
## LIVE AT : 
https://twiggy-genie-ljog.onrender.com/


## Quick Start

```bash
# 1. Install server and web dependencies
npm install
npm --prefix web install

# 2. (Optional) Configure an LLM key in .env
#    Leave blank to run with the built-in deterministic local planner (no API key required).
cp .env.example .env

# 3. Run the backend (port 3001) and frontend dev server (port 5173)
npm run dev
# In another terminal:
npm run dev:web
```

Or build and serve everything from one port (`http://localhost:3001`):

```bash
npm run build
npm start
```

**Demo login:** `demo@twiggy.ai` / `twiggy123` (Aarav Sharma · Bengaluru · Veg · No Peanut · 2 past orders seeded for *"your usual?"* preference memory).

---

## Getting a Test Token (Required Eval Contract)

Automated tests can create a fresh, isolated user with any dietary profile and receive a Bearer token usable on both `/api/*` and `/mcp`:

```bash
curl -X POST http://localhost:3001/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response (`201 Created`):

```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": "U_...",
    "city": "Bengaluru",
    "diet": "veg",
    "allergens": ["peanut"],
    "budget": 500
  }
}
```

Use that token as `Authorization: Bearer <token>` on `/mcp`.

---

## Connecting Claude Desktop, Cursor, or MCP Inspector

Start the server (`http://localhost:3001/mcp`), obtain a Bearer token from `POST /api/eval/token` (or copy it from **MCP & Profile** inside the web app), and configure:

```json
{
  "mcpServers": {
    "twiggy": {
      "url": "http://localhost:3001/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_TOKEN>"
      }
    }
  }
}
```

### Exposed MCP Tools

| Tool | Description |
|------|-------------|
| `search_restaurants` | Filter by city, cuisine, diet, allergens, price, spice, rating, distance-based ETA, and open status. Strips prompt injections from merchant descriptions. |
| `get_menu` | Fetch dishes for a restaurant ID (e.g., `R001`) with ETA and safety flags. |
| `add_to_cart` | Adds a dish ID (e.g., `D0001`). Strictly blocks closed restaurants, diet violations, and user allergens in code, returning safe alternatives. |
| `update_cart_item` | Update quantity of a dish in cart (`0` removes). |
| `clear_cart` | Empty the authenticated user's cart. |
| `view_cart` | Current cart items, fees, tax, total, ETA, warnings, and `cart_hash`. |
| `preview_order` | Re-validates guardrails and issues a short-lived server-side `confirmation_id` (`CNF_...`, 5-minute TTL) bound to the user and cart contents. |
| `place_order` | Requires a valid, unexpired, unused `confirmation_id` matching the live cart. Above ₹2,000, requires `confirm_high_value: true`. |
| `track_order` | Live order status and history (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`). |
| `cancel_order` | Cancels an order while `PLACED` or `ACCEPTED`. |

---

## Optional LLM Providers

Genie supports any tool-calling LLM via `.env` (it automatically detects the first configured key):

- `GEMINI_API_KEY` (default model: `gemini-2.5-flash`)
- `GROQ_API_KEY` (default model: `llama-3.3-70b-versatile`)
- `OPENROUTER_API_KEY` (default model: `google/gemini-2.0-flash-001`)
- `OPENAI_API_KEY` (default model: `gpt-4o-mini`)

When no external API key is set, Genie runs with `local-deterministic-planner-v1` (calling the exact same MCP tools over `InMemoryTransport`), so the app, tests, and evals work out of the box with zero external dependencies.

---

## Evals (M6)

Run all **40 sample intents** from `intents.json` end-to-end against a freshly seeded database:

```bash
npm run eval
```

Outputs are written to [`evals/results.json`](evals/results.json) and [`evals/results.md`](evals/results.md).

### Latest Honest Results

> Executed with provider `local` (`local-deterministic-planner-v1`) on all 40 intents from `intents.json` (no external LLM API key configured in this environment).

| Metric | Value |
|--------|-------|
| Intents evaluated | **40 / 40** |
| Task success rate | **40 / 40 (100%)** |
| Constraint violations | **0** |
| Avg tool calls / intent | **2.48** |
| Avg latency / intent | **17.8 ms** |
| Estimated total cost | **\$0.000000** (local planner) |

> **Iteration note:** On the first run, evals scored **39/40 (97.5%)** — intent `#05` (*"order 10 paneer biryanis for the office"* in Pune) failed because Pune has 0 exact `"Paneer Biryani"` dishes. Adding a guarded token fallback (preserving diet, allergens, and quantity `10`) fixed it to **40/40 (100%)**. See [`ARCHITECTURE.md`](ARCHITECTURE.md) for the full breakdown.

---

## Tests

Run the automated integration suite (`node:test`), which exercises auth/isolation, remote `/mcp` Streamable HTTP with the official MCP SDK client, diet/allergen/closed-restaurant guardrails, confirmation ID reuse/expiry/modification checks, the >₹2,000 trap, prompt-injection stripping, and multi-turn Genie ordering:

```bash
npm test
```

Latest run: **7/7 passing**.

---

## Features Checklist

- **M1 Auth & Profile:** `scrypt` hashed passwords, HMAC-SHA256 bearer tokens, per-user isolation, city/address/diet/allergen/budget profile, `POST /api/eval/token`.
- **M2 Commerce API:** 120 restaurants, 3,000 dishes, filters + distance-based ETA (`prep_minutes + travel_minutes`), order lifecycle simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`), closed restaurants blocked.
- **M3 MCP Server:** Streamable HTTP at `/mcp`, per-user Bearer auth, all 8 required tools (+2 cart edit helpers), Zod input/output schemas, server-enforced confirmation IDs.
- **M4 Genie Agent:** Multi-turn edits (*"make it two"*, *"swap for something less spicy"*), single clarifying question on ambiguous requests, mandatory preview + `"yes"` before ordering.
- **M5 Guardrails in Code:** Diet enforcement (`veg`, `jain`, `eggetarian`, `nonveg`), normalized allergen hard-blocking with safe alternatives, second confirmation above ₹2,000, prompt-injection sanitization across all 8 injected restaurants (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`), profile-locked delivery address.
- **M6 Evals:** Reproducible 40-intent script (`npm run eval`) with JSON & Markdown reports.
- **G1 Streaming + Tool Trace:** SSE streaming responses with expandable tool-call trace and guardrail badges.
- **G2 Preference Memory:** Past-order analysis with *"Your usual from Chaat Hub 1?"* one-click chip.
- **G3 Live Order Tracking:** Real-time SSE updates pushed straight into the chat and active tracker banner.
- **Bonus:**
  - **Voice Ordering:** Web Speech API mic input + read-aloud toggle.
  - **Hinglish:** Understands phrases like *"kuch teekha 350 ke andar"*, *"ek aur"*, *"bina pyaaz lehsun"*, *"haan order kar do"*, *"mera order kaha hai"*.
  - **Group Orders:** Shareable `/?group=GRP-...` link where friends add items from the restaurant menu and the host imports them through their guardrails.
  - **Time-of-day & Weather Suggestions:** Contextual breakfast/lunch/snack/dinner picks with `Clear / Rainy / Hot / Cool` switcher.

---

## Deployment

A multi-step [`Dockerfile`](Dockerfile) is included for one-command deployment to Render, Railway, Fly.io, or Cloud Run. Set `TOKEN_SECRET` (and optionally an LLM API key) in your environment variables; the container builds both backend and frontend and serves them together on `PORT` (default `3001`).

See [`ARCHITECTURE.md`](ARCHITECTURE.md) for the full design and walkthrough talking points.
