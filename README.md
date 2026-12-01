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

## v10.1 — কোয়ালিটি ফিল্টার (কী বদলেছে)

| বদল | প্রভাব |
|---|---|
| শুধু **ক্লোজড ক্যান্ডেল** দিয়ে ইন্ডিকেটর/সিগন্যাল | চলমান ক্যান্ডেলে সিগন্যাল এসে মিলিয়ে যাওয়া (repaint) বন্ধ |
| RSI + Bollinger একই গ্রুপ (সর্বোচ্চ +২) | ডাবল গণনায় ভুয়া STRONG BUY কমবে |
| **ADX** ফিল্টার (ডিফল্ট ২০) | সাইডওয়ে বাজারে EMA ক্রস স্কোর পায় না |
| **ভলিউম গেট** (ডিফল্ট ০.৭x) | ফাঁকা বাজারের সিগন্যাল বাতিল |
| **হায়ার টাইমফ্রেম ফিল্টার** (১৫m→১h, ১h→৪h, ৪h→১d; EMA 50) | নিশ্চিত ডাউনট্রেন্ডে BUY বাতিল; দুর্বল ট্রেন্ডে STRONG→BUY |
| BTC গার্ডে HTF ট্রেন্ড | BTC বড় টাইমফ্রেমে ডাউন হলে অল্টে অর্ধেক সাইজ |
| টানা লস ≥ ২ হলে নতুন BUY অ্যালার্ট **বন্ধ** (আগে শুধু UI সতর্কতা ছিল) | |
| সর্বোচ্চ ওপেন পজিশন (ডিফল্ট ৩), একই কয়েনে পজিশন থাকলে নতুন BUY নয় | |
| SL/লস-ক্লোজের পর ওই কয়েনে কুলডাউন (ডিফল্ট ২৪০ মিনিট) | |
| TP/SL চেক এখন ক্যান্ডেলের **High/Low** দিয়ে | ৫ মিনিটের মাঝের ওয়িক মিস হয় না |
| ঝুঁকি-ভিত্তিক সাইজ ক্যাপ (ডিফল্ট ১%) | SL-এ ক্ষতি ব্যালেন্সের ১%-এর বেশি হবে না |
| `x-admin-secret` হেডার সাপোর্ট; `/status`-এ `adminSecretSet` ফ্ল্যাগ | |
| কয়েন তালিকায় ADX, বড় টাইমফ্রেম ট্রেন্ড ও **কেন HOLD** (⛔ কারণ) দেখায় | |
| SELL টেলিগ্রাম অ্যালার্ট শুধু আপনার ট্র্যাক করা কয়েনের জন্য | `SELL_ALERTS_ALL=true` দিলে আগের মতো সব কয়েনের |
| শিরোনাম v10.1 | |

### ঐচ্ছিক Variables (Cloudflare → Settings → Variables; না দিলে ডিফল্ট)
`MAX_CONSEC_LOSSES=2` · `MAX_OPEN_POSITIONS=3` · `SL_COOLDOWN_MIN=240` · `RISK_PCT=1` · `ADX_MIN=20` · `MIN_VOL_RATIO=0.7` · `HTF_FILTER=true` · `SELL_ALERTS_ALL=false`

> গুরুত্বপূর্ণ: Cloudflare-এ `ADMIN_SECRET` অবশ্যই সেট করুন। সেট না থাকলে `/ai-check`, `/run`, `/settings` সবাই চালাতে পারে।
> ফিল্টার সিগন্যাল কমায়, লাভের নিশ্চয়তা দেয় না — আসল টাকায় নামার আগে টেস্টনেট/পেপার ট্রেডে যাচাই করুন।
