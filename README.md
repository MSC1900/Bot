# CryptoPulse TA Bot — Hardened Baseline Upgrade

Cloudflare Worker market-signal dashboard. This package preserves the existing dashboard, indicators, Binance public market-data reads, AI provider adapters, KV state, Telegram notifications, scheduled scans, and manual position tracking.

## Important scope and safety

- This source does **not** implement signed Binance order placement. Position tracking is bookkeeping only; it does not buy or sell assets.
- Do not treat AI output or technical signals as guaranteed/probabilistic returns.
- Live trading is not enabled by this package. Keep exchange credentials out of this Worker unless a separately audited execution module is added.
- The admin routes now fail closed and require `X-Admin-Secret`. A secret must be at least 24 characters.
- Admin secrets are sent in a request header and held in browser `sessionStorage` for the current tab session. Do not share the secret or place it in URLs.

## Deploy

1. Create a Cloudflare Worker and connect this repository through GitHub.
2. Set build command to empty and deploy command to `npx wrangler deploy` (or use Wrangler locally).
3. Keep the existing `BOT_STATE` KV binding, but verify the namespace ID belongs to your Cloudflare account. If not, create a new KV namespace and update `wrangler.toml`.
4. In Worker Settings → Variables and Secrets, add `ADMIN_SECRET` as a **Secret**. Use a unique random value of at least 32 characters. Do not put it in `[vars]` or commit it.
5. Add optional AI provider API keys and Telegram credentials as **Secrets** only if you use those integrations.
6. Deploy, then open the Worker dashboard. Enter the same `ADMIN_SECRET` in its admin-secret field. The status/admin endpoints will reject requests until it is configured correctly.
7. Verify `/status` from the dashboard. Directly opening `/status` without the admin header should return HTTP 401.

## Tests

Requires Node.js 20+.

```bash
npm test
npm run check
```

Tests cover fail-closed admin access, rejection of URL query-string credentials, weak/missing secrets, and baseline response security headers. They are not a full penetration test or trading strategy validation.

## Configuration notes

- Keep `USE_TESTNET = "true"` as a reminder/configuration flag; current source does not place Binance orders, so it does not establish a working testnet execution path.
- `ORDER_SIZE_USDT` and `MAX_DAILY_LOSS_USDT` are not currently enforced by a real order execution engine.
- `wrangler.toml` retains the existing KV namespace ID from the uploaded source. Confirm it is yours before deploying.

## Known remaining work before production

1. Contextual output escaping/safe DOM rendering throughout the legacy dashboard (there are dynamic `innerHTML` templates that need a complete, line-by-line XSS remediation).
2. Multi-timeframe market engine, closed-candle validation, order-book/liquidity analysis, and calibrated signal scoring.
3. Independent OpenAI/Claude/Qwen structured analysis with quorum and disagreement-to-HOLD rules.
4. Deterministic risk engine, single-use approval tokens, revalidation, idempotency, and audit trail.
5. A separately designed and audited Binance Spot Testnet execution adapter; no live execution until testnet, backtest, and manual approval tests pass.
6. Full integration tests, dependency/security scanning, load testing, and a professional penetration test.

This is a hardened upgrade foundation, **not a production-ready institutional trading system**. No claim is made that profitability or live execution has been validated.

## AI Provider Repair build (analysis-only)

This build preserves the existing dashboard and routes. It repairs response parsing and provider diagnostics; it does not add or enable exchange order execution.

### Provider secrets and optional model variables

Set only the providers you intend to use as Cloudflare **Secrets**:

- `GEMINI_API_KEY` (optional `GEMINI_MODEL`, default `gemini-2.5-flash`)
- `GROQ_API_KEY` (optional `GROQ_MODEL`)
- `OPENROUTER_API_KEY` (optional `OPENROUTER_MODEL`)
- `GITHUB_TOKEN` (optional `GITHUB_MODEL`)
- `MISTRAL_API_KEY` (optional `MISTRAL_MODEL`)
- `DEEPSEEK_API_KEY` (optional `DEEPSEEK_MODEL`)
- `AI` Workers AI binding (optional `CF_AI_MODEL`, default `@cf/qwen/qwen3.8-27b`)

Other providers already supported by the original project remain supported (OpenAI, Claude, Cerebras, SambaNova, Qwen). Do not put keys in `wrangler.toml`, source files, browser storage, or chat messages.

### What changed

- Replaced deprecated Cloudflare model default with `@cf/qwen/qwen3.8-27b`; it can be overridden with `CF_AI_MODEL`.
- Gemini default is `gemini-2.5-flash`; Gemini API key is sent in `x-goog-api-key` header rather than URL query string.
- Added robust JSON extraction for plain JSON, fenced JSON, and reasoning-prefixed JSON (helps with GitHub Models and reasoning-model outputs).
- Validates each provider result and decision enum before it can vote. Invalid output is treated as provider failure, not a vote.
- Added 25-second per-request timeout for AI provider requests.
- Added clearer HTTP 402/401/403/404/429/5xx diagnostics.
- Consensus fails closed to `WATCH` if any configured provider fails or fewer than two valid providers return. BUY is only possible when all successful provider votes agree BUY and no provider failed.
- AI operation is analysis-only; no exchange order placement is present or enabled.

### Deploy

1. Commit the updated project files to the connected GitHub repository, or upload this ZIP to your deployment workflow.
2. Keep existing `BOT_STATE` KV binding and `ADMIN_SECRET` secret.
3. Verify the Workers AI binding is named `AI` if you want Cloudflare AI enabled.
4. Add/verify provider Secrets in Worker Settings → Variables and Secrets.
5. Deploy the Worker.
6. Open the dashboard, authenticate, select a coin, and run **AI Check**.
7. Inspect provider success/error details. A provider returning HTTP 402 needs billing/balance attention; HTTP 429 needs quota/rate-limit attention; a 404 needs a valid model ID.

### Validation scope

Run `npm test` and `npm run check` locally. Automated tests validate JSON extraction/validation and existing admin-security regressions. They do not call external provider APIs. A live provider test requires your own configured keys and available provider quota/balance.


## No-paid-AI mode (default)

This build defaults to `AI_MODE=technical-only`. It does not call paid or third-party generative-AI providers, even if provider API secrets are present. The dashboard's existing public market-data and technical-indicator features remain available. AI Check returns `NOT_CONFIGURED` with a clear explanation instead of fabricating an AI opinion. Provider calls are disabled unless you explicitly set `AI_MODE=providers-enabled`; do not set this unless you intentionally want to enable provider calls and understand their pricing/quota. Public market-data endpoints (such as Binance market data) are still used and are subject to their own service terms/rate limits.
