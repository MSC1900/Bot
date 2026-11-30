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
