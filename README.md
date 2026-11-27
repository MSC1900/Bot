# CryptoPulse TA Bot (Cloudflare Workers + GitHub)

Zero-dependency 24/7 crypto trading bot for Cloudflare Workers using Binance Spot Testnet (default) or Live Spot, with RSI (14), EMA 9/21, Bollinger Bands (20, 2), Take-Profit, Stop-Loss, Trailing Stop, Daily Max Loss Kill-Switch, and Telegram alerts.

## Deploy via GitHub on Mobile
1. Create a **Private** repository on GitHub (e.g., `cryptopulse-ta-bot`) and upload `src/index.js`, `wrangler.toml`, `package.json`, and `README.md`.
2. In **Cloudflare Dashboard -> Workers & Pages -> Create application -> Continue with GitHub**, select your new repository and click **Deploy** (leave Build command empty; Deploy command is `npx wrangler deploy`).
3. Go to **Storage & Databases -> KV -> Create a namespace** (`BOT_STATE`), then bind it under your Worker's **Settings -> Bindings** with variable name `BOT_STATE`.
4. Under **Settings -> Variables and Secrets**, add Secrets:
   - `BINANCE_API_KEY`
   - `BINANCE_API_SECRET`
   - `ADMIN_SECRET`
   - (Optional) `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`
5. Open `https://cryptopulse-ta-bot.<your-subdomain>.workers.dev/status` to verify.
