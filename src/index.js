/**
 * CryptoPulse AI Agent v11 (All-Free Autonomous Crypto Signal Agent — Cloudflare-Native)
 * v11 Upgrades on top of v10.1:
 *  1) Autonomous Pre-Alert AI Gate (vetoes NO_TRADE traps before Telegram alert)
 *  2) 2-Way Telegram AI Chat + Inline Buttons (/telegram-webhook + /setup-webhook)
 *  3) Auto-Verified Signal Win-Rate Tracker + AI Memory per coin in KV
 *  4) Dynamic Position Coach + Auto Break-Even SL after TP1
 *  5) Free Futures Funding Rate & Long-Squeeze Guard (OKX -> Gate.io)
 *  6) Proactive BD-Time Morning/Night Briefings (9 AM & 9 PM UTC+6) + Custom Price Alerts
 * ------------------------------------------------------------------------
 * v8-এর সব ফিচারের সাথে Python অডিট থেকে নেওয়া সেরা ২টি ফিচার যুক্ত করা হয়েছে:
 *  ১) ATR (14) ডায়নামিক Stop-Loss, মিনিমাম ২:১ Risk/Reward (R:R) ও ফি-বাফারসহ সম্ভাব্য লস হিসাব
 *  ২) ১-ট্যাপ "AI দিয়ে যাচাই করুন 🤖" (OpenAI / Claude / Qwen — যেকোনো একটি বা একাধিক API Key দিলেই চলবে)
 *
 * GitHub-এ শুধু `src/index.js` রিপ্লেস করে Commit করলেই চালু হয়ে যাবে।
 *
 * v10.1 (Quality Filters):
 *  - শুধু ক্লোজড ক্যান্ডেল দিয়ে সিগন্যাল (repaint বন্ধ)
 *  - RSI + Bollinger একই "ওভারসোল্ড গ্রুপ" (ডাবল গণনা বন্ধ)
 *  - ADX ফিল্টার (সাইডওয়েতে EMA ক্রস বাদ) ও ভলিউম গেট
 *  - হায়ার টাইমফ্রেম (১h/৪h/১d) EMA 50 ট্রেন্ড ফিল্টার
 *  - টানা লস, সর্বোচ্চ ওপেন পজিশন, SL-এর পর কয়েন কুলডাউন — সার্ভারে কার্যকর
 *  - TP/SL চেক ক্যান্ডেলের High/Low দিয়ে (৫ মিনিটের মাঝের ওয়িক মিস হবে না)
 *  - ঝুঁকি-ভিত্তিক পজিশন সাইজ ক্যাপ
 */

const STABLE_EXCLUSIONS = new Set(['USDCUSDT', 'FDUSDUSDT', 'TUSDUSDT', 'USDPUSDT', 'DAIUSDT', 'BUSDUSDT', 'USD1USDT', 'EURUSDT', 'USDEUSDT']);

const DEFAULT_SYMBOLS = [
  'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'DOGEUSDT',
  'ADAUSDT', 'AVAXUSDT', 'LINKUSDT', 'SUIUSDT', 'DOTUSDT', 'NEARUSDT'
];

const BSTOCK_MAP = {
  // Tech & AI
  NVDABUSDT:  { ticker: 'NVDA',  name: 'NVIDIA',              cat: 'tech' },
  TSLABUSDT:  { ticker: 'TSLA',  name: 'Tesla',               cat: 'tech' },
  AMDBUSDT:   { ticker: 'AMD',   name: 'AMD',                 cat: 'tech' },
  TSMBUSDT:   { ticker: 'TSM',   name: 'TSMC',                cat: 'tech' },
  AVGOBUSDT:  { ticker: 'AVGO',  name: 'Broadcom',            cat: 'tech' },
  ARMBUSDT:   { ticker: 'ARM',   name: 'ARM Holdings',        cat: 'tech' },
  MSFTBUSDT:  { ticker: 'MSFT',  name: 'Microsoft',           cat: 'tech' },
  METABUSDT:  { ticker: 'META',  name: 'Meta',                cat: 'tech' },
  AAPLBUSDT:  { ticker: 'AAPL',  name: 'Apple',               cat: 'tech' },
  GOOGLBUSDT: { ticker: 'GOOGL', name: 'Alphabet',            cat: 'tech' },
  AMZNBUSDT:  { ticker: 'AMZN',  name: 'Amazon',              cat: 'tech' },
  PLTRBUSDT:  { ticker: 'PLTR',  name: 'Palantir',            cat: 'tech' },
  INTCBUSDT:  { ticker: 'INTC',  name: 'Intel',               cat: 'tech' },
  MUBUSDT:    { ticker: 'MU',    name: 'Micron',              cat: 'tech' },
  MRVLBUSDT:  { ticker: 'MRVL',  name: 'Marvell Tech',        cat: 'tech' },
  IBMBUSDT:   { ticker: 'IBM',   name: 'IBM',                 cat: 'tech' },
  MDBBUSDT:   { ticker: 'MDB',   name: 'MongoDB',             cat: 'tech' },
  LITEBUSDT:  { ticker: 'LITE',  name: 'Lumentum',            cat: 'tech' },
  SNDKBUSDT:  { ticker: 'SNDK',  name: 'Sandisk',             cat: 'tech' },
  PENGBUSDT:  { ticker: 'PENG',  name: 'Penguin Solutions',   cat: 'tech' },
  // ETFs & Leveraged 3X
  SOXSBUSDT:  { ticker: 'SOXS',  name: 'Semicon Bear 3X ETF', cat: 'etf' },
  SOXLBUSDT:  { ticker: 'SOXL',  name: 'Semicon Bull 3X ETF', cat: 'etf' },
  QQQBUSDT:   { ticker: 'QQQ',   name: 'Invesco QQQ ETF',     cat: 'etf' },
  TQQQBUSDT:  { ticker: 'TQQQ',  name: 'UltraPro QQQ 3X',     cat: 'etf' },
  SPYBUSDT:   { ticker: 'SPY',   name: 'S&P 500 ETF',         cat: 'etf' },
  SOXXBUSDT:  { ticker: 'SOXX',  name: 'Semiconductor ETF',   cat: 'etf' },
  IGVBUSDT:   { ticker: 'IGV',   name: 'Software ETF',        cat: 'etf' },
  EWYBUSDT:   { ticker: 'EWY',   name: 'South Korea ETF',     cat: 'etf' },
  UVXYBUSDT:  { ticker: 'UVXY',  name: 'VIX 1.5X ETF',        cat: 'etf' },
  // Crypto-Linked & Global
  COINBUSDT:  { ticker: 'COIN',  name: 'Coinbase',            cat: 'global' },
  MSTRBUSDT:  { ticker: 'MSTR',  name: 'Strategy (MSTR)',     cat: 'global' },
  CRCLBUSDT:  { ticker: 'CRCL',  name: 'Circle',              cat: 'global' },
  HOODBUSDT:  { ticker: 'HOOD',  name: 'Robinhood',           cat: 'global' },
  RKLBBUSDT:  { ticker: 'RKLB',  name: 'Rocket Lab',          cat: 'global' },
  SPCXBUSDT:  { ticker: 'SPCX',  name: 'SpaceX ETF',          cat: 'global' },
  COSTBUSDT:  { ticker: 'COST',  name: 'Costco',              cat: 'global' },
  BABABUSDT:  { ticker: 'BABA',  name: 'Alibaba',             cat: 'global' },
  BYDBUSDT:   { ticker: 'BYDDY', name: 'BYD',                 cat: 'global' },
  XIAOMIBUSDT:{ ticker: 'XIACY', name: 'Xiaomi',              cat: 'global' },
  NOKBUSDT:   { ticker: 'NOK',   name: 'Nokia',               cat: 'global' },
  USARBUSDT:  { ticker: 'USAR',  name: 'USA Rare Earth',      cat: 'global' }
};

function isBStockSymbol(sym) {
  return Boolean(sym && BSTOCK_MAP[String(sym).toUpperCase()]);
}

function getUsMarketStatus() {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).formatToParts(new Date());
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    const day = map.weekday;
    const mins = parseInt(map.hour, 10) * 60 + parseInt(map.minute, 10);
    if (day === 'Sat' || day === 'Sun') {
      return { open: false, session: 'CLOSED', label: 'US মার্কেট বন্ধ 🌙 (সাপ্তাহিক ছুটি)' };
    }
    if (mins >= 570 && mins < 960) {
      return { open: true, session: 'REGULAR', label: 'US মার্কেট খোলা 🟢' };
    }
    if ((mins >= 240 && mins < 570) || (mins >= 960 && mins < 1200)) {
      return { open: false, session: 'EXTENDED', label: 'US প্রি/আফটার-আওয়ার 🟡' };
    }
    return { open: false, session: 'CLOSED', label: 'US মার্কেট বন্ধ 🌙 (অফ-আওয়ার)' };
  } catch {
    return { open: false, session: 'UNKNOWN', label: 'US মার্কেট' };
  }
}

const VALID_INTERVALS = ['5m', '15m', '1h', '4h'];
const VALID_DETAIL_INTERVALS = ['5m', '15m', '1h', '4h', '1d'];

const FETCH_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; CryptoPulseBot/9.0)',
  'Accept': 'application/json'
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (path === '/') {
        return new Response(renderDashboardHtml(), {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' }
        });
      }

      if (path === '/manifest.json') {
        return new Response(JSON.stringify({
          name: 'CryptoPulse AI Agent',
          short_name: 'CryptoPulse',
          start_url: '/',
          display: 'standalone',
          background_color: '#0b1220',
          theme_color: '#0f172a',
          icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }]
        }), { status: 200, headers: { 'Content-Type': 'application/manifest+json; charset=utf-8' } });
      }

      if (path === '/icon.svg') {
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="28" fill="#0f172a"/><path d="M22 86 L46 58 L66 72 L104 34" fill="none" stroke="#22c55e" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/><circle cx="104" cy="34" r="8" fill="#38bdf8"/></svg>';
        return new Response(svg, { status: 200, headers: { 'Content-Type': 'image/svg+xml' } });
      }

      if (path === '/coins') {
        const result = await fetchAllUsdtCoins();
        const existing = new Set(result.coins.map((c) => c.symbol));
        const bstockCoins = Object.entries(BSTOCK_MAP)
          .filter(([sym]) => !existing.has(sym))
          .map(([sym, meta]) => ({ symbol: sym, base: sym.replace('USDT', '') + ' (' + meta.name + ')', price: 0, quoteVolume: 1, changePct: 0, isBStock: true }));
        const merged = [...bstockCoins, ...result.coins];
        return jsonResponse({ ok: true, source: result.source + '+bStocks', count: merged.length, coins: merged });
      }

      if (path === '/market-pulse') {
        const pulse = await getMarketPulseCached(env);
        return jsonResponse({ ok: true, ...pulse });
      }

      if (path === '/coin-detail') {
        const symbol = (url.searchParams.get('symbol') || 'BTCUSDT').trim().toUpperCase();
        const interval = VALID_DETAIL_INTERVALS.includes(url.searchParams.get('interval'))
          ? url.searchParams.get('interval')
          : '15m';
        const [detail, orderBook, funding] = await Promise.all([
          fetchCoinFullDetail(symbol, interval),
          isBStockSymbol(symbol) ? Promise.resolve(null) : fetchOrderBook(symbol),
          isBStockSymbol(symbol) ? Promise.resolve(null) : fetchFundingRate(symbol)
        ]);
        return jsonResponse({ ok: true, ...detail, orderBook, funding });
      }

      if (path === '/ai-check' && request.method === 'POST') {
        if (!isAuthorized(url, env, request)) {
          return jsonResponse({ ok: false, error: 'ভুল ADMIN_SECRET দেওয়া হয়েছে।' }, 401);
        }
        const body = await request.json().catch(() => ({}));
        const symbol = String(body.symbol || 'BTCUSDT').trim().toUpperCase();
        const state = await loadState(env);
        const cfg = getConfig(env, state);
        const detail = await fetchCoinFullDetail(symbol, cfg.interval);
        const funding = isBStockSymbol(symbol) ? null : await fetchFundingRate(symbol);
        const aiResult = await runMultiAiConsensus(env, detail, { state, funding });
        return jsonResponse({ ok: true, symbol, ...aiResult });
      }

      if (path === '/performance') {
        const state = await loadState(env);
        return jsonResponse({
          ok: true,
          scoreboard: buildPublicScoreboard(state),
          recentSignals: (state.recentSignals || []).slice(0, 20),
          lastRunAt: state.lastRunAt || null
        });
      }

      if (path === '/status') {
        const state = await loadState(env);
        const cfg = getConfig(env, state);
        const adminAuth = Boolean(env.ADMIN_SECRET) ? isAuthorized(url, env, request) : true;
        const forceLive = adminAuth && url.searchParams.get('live') === '1';

        let btcGuard, markets, cacheAgeSec = null, servedFromCache = false;
        const cached = !forceLive ? await loadMarketCache(env) : null;
        if (cached && Array.isArray(cached.markets) && (Date.now() - (cached.updatedAt || 0)) < 6 * 60 * 1000) {
          btcGuard = cached.btcGuard;
          markets = cached.markets;
          cacheAgeSec = Math.max(0, Math.round((Date.now() - cached.updatedAt) / 1000));
          servedFromCache = true;
        } else {
          const live = await scanAllMarketsWithBtcGuard(cfg, state);
          btcGuard = live.btcGuard;
          markets = live.markets;
          await saveMarketCache(env, btcGuard, markets);
          cacheAgeSec = 0;
        }

        const aiProviders = [
          env.GEMINI_API_KEY ? 'Gemini' : null,
          env.GROQ_API_KEY ? 'Groq' : null,
          env.OPENROUTER_API_KEY ? 'OpenRouter' : null,
          env.GITHUB_TOKEN ? 'GitHub-AI' : null,
          env.CEREBRAS_API_KEY ? 'Cerebras' : null,
          env.MISTRAL_API_KEY ? 'Mistral' : null,
          env.SAMBANOVA_API_KEY ? 'SambaNova' : null,
          env.AI ? 'CF-AI' : null,
          env.DEEPSEEK_API_KEY ? 'DeepSeek' : null,
          env.OPENAI_API_KEY ? 'OpenAI' : null,
          env.ANTHROPIC_API_KEY ? 'Claude' : null,
          env.QWEN_API_KEY ? 'Qwen' : null
        ].filter(Boolean);

        const pubCfg = {
          brandName: state.publicConfig?.brandName || env.BRAND_NAME || 'CryptoPulse AI',
          binanceRefCode: state.publicConfig?.binanceRefCode || env.BINANCE_REF_CODE || '',
          publicTgLink: state.publicConfig?.publicTgLink || env.PUBLIC_TG_LINK || '',
          proContactLink: state.publicConfig?.proContactLink || env.PRO_CONTACT_LINK || '',
          proPriceBdt: state.publicConfig?.proPriceBdt || env.PRO_PRICE_BDT || '499',
          publicChannelId: adminAuth ? (state.publicConfig?.publicChannelId || env.PUBLIC_CHANNEL_ID || '') : ''
        };

        return jsonResponse({
          ok: true,
          bot: 'CryptoPulse Terminal v15 (Binance-Style Market Hub)',
          mode: 'PUBLIC SCREENER + VERIFIED SCOREBOARD + FREEMIUM',
          isAdmin: adminAuth,
          servedFromCache,
          cacheAgeSec,
          interval: cfg.interval,
          symbols: cfg.symbols,
          validIntervals: VALID_INTERVALS,
          kvConnected: Boolean(env.BOT_STATE),
          telegramConnected: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID),
          aiProviders,
          publicConfig: pubCfg,
          publicScoreboard: buildPublicScoreboard(state),
          config: {
            tp1Pct: cfg.tp1Pct,
            tp2Pct: cfg.tp2Pct,
            slPct: cfg.slPct,
            rsiBuy: cfg.rsiBuy,
            rsiSell: cfg.rsiSell,
            cooldownMin: cfg.cooldownMin,
            capitalUsdt: adminAuth ? cfg.capitalUsdt : 100,
            tradePct: adminAuth ? cfg.tradePct : 15
          },
          btcGuard,
          usMarket: getUsMarketStatus(),
          bstockCatalog: Object.entries(BSTOCK_MAP).map(([symbol, m]) => ({ symbol, ticker: m.ticker, name: m.name, cat: m.cat })),
          markets,
          myPositions: adminAuth ? (state.myPositions || {}) : {},
          tradeTracker: adminAuth ? {
            winsToday: state.winsToday || 0,
            lossesToday: state.lossesToday || 0,
            consecutiveLosses: state.consecutiveLosses || 0
          } : { winsToday: 0, lossesToday: 0, consecutiveLosses: 0 },
          recentSignals: state.recentSignals || [],
          signalsToday: state.signalsToday || 0,
          lastRunAt: state.lastRunAt || null,
          adminSecretSet: Boolean(env.ADMIN_SECRET),
          agent: {
            paused: Boolean(state.agentPaused),
            autoAiGate: state.autoAiGate !== false,
            webhookConfigured: adminAuth ? Boolean(state.webhookUrl) : false,
            lastBriefingSlot: state.lastBriefingSlot || null,
            signalStats: state.signalStats || {},
            priceAlerts: adminAuth ? (state.priceAlerts || []) : []
          },
          riskGate: adminAuth ? {
            newBuysPaused: (state.consecutiveLosses || 0) >= cfg.maxConsecLoss || Boolean(state.agentPaused) || (state.weeklyPnlUsdt || 0) <= -(cfg.capitalUsdt * 0.05),
            weeklyDrawdownLocked: (state.weeklyPnlUsdt || 0) <= -(cfg.capitalUsdt * 0.05),
            weeklyPnlUsdt: state.weeklyPnlUsdt || 0,
            weeklyMaxLossUsdt: Number((cfg.capitalUsdt * 0.05).toFixed(2)),
            openPositions: Object.keys(state.myPositions || {}).length,
            maxOpenPositions: cfg.maxOpen
          } : { newBuysPaused: Boolean(state.agentPaused), weeklyDrawdownLocked: false, weeklyPnlUsdt: 0, openPositions: 0, maxOpenPositions: cfg.maxOpen }
        });
      }

      if (path === '/settings' && request.method === 'POST') {
        if (!isAuthorized(url, env, request)) {
          return jsonResponse({ ok: false, error: 'ভুল ADMIN_SECRET দেওয়া হয়েছে।' }, 401);
        }
        if (!env.BOT_STATE) {
          return jsonResponse({ ok: false, error: 'BOT_STATE KV যুক্ত নেই।' }, 400);
        }
        const body = await request.json().catch(() => ({}));
        const state = await loadState(env);

        if (Array.isArray(body.symbols)) {
          const cleaned = [...new Set(
            body.symbols
              .map((s) => String(s).trim().toUpperCase().replace(/[^A-Z0-9]/g, ''))
              .map((s) => (s && !s.endsWith('USDT') ? s + 'USDT' : s))
              .filter(Boolean)
          )].slice(0, 15);

          if (cleaned.length === 0) {
            return jsonResponse({ ok: false, error: 'অন্তত ১টি কয়েন রাখতে হবে।' }, 400);
          }
          state.customSymbols = cleaned;
        }

        if (body.interval && VALID_INTERVALS.includes(String(body.interval))) {
          state.customInterval = String(body.interval);
        }

        if (body.capitalUsdt !== undefined) {
          const cap = parseFloat(body.capitalUsdt);
          if (Number.isFinite(cap) && cap >= 10) state.capitalUsdt = cap;
        }
        if (body.tradePct !== undefined) {
          const pct = parseFloat(body.tradePct);
          if (Number.isFinite(pct) && pct >= 5 && pct <= 50) state.tradePct = pct;
        }

        if (body.publicConfig && typeof body.publicConfig === 'object') {
          state.publicConfig = {
            ...(state.publicConfig || {}),
            brandName: String(body.publicConfig.brandName || 'CryptoPulse AI').slice(0, 40),
            binanceRefCode: String(body.publicConfig.binanceRefCode || '').trim().slice(0, 200),
            publicTgLink: String(body.publicConfig.publicTgLink || '').trim().slice(0, 200),
            proContactLink: String(body.publicConfig.proContactLink || '').trim().slice(0, 200),
            proPriceBdt: String(body.publicConfig.proPriceBdt || '499').trim().slice(0, 12),
            publicChannelId: String(body.publicConfig.publicChannelId || '').trim().slice(0, 64)
          };
        }
        await saveState(env, state);
        return jsonResponse({
          ok: true,
          message: `সেভ হয়েছে! ব্যালেন্স $${state.capitalUsdt || 100} (${state.tradePct || 15}%/ট্রেড) • ${state.customInterval || '15m'}`,
          symbols: state.customSymbols,
          interval: state.customInterval
        });
      }

      if (path === '/my-positions' && request.method === 'POST') {
        if (!isAuthorized(url, env, request)) {
          return jsonResponse({ ok: false, error: 'ভুল ADMIN_SECRET দেওয়া হয়েছে।' }, 401);
        }
        if (!env.BOT_STATE) {
          return jsonResponse({ ok: false, error: 'BOT_STATE KV যুক্ত নেই।' }, 400);
        }
        const body = await request.json().catch(() => ({}));
        const state = await loadState(env);
        const cfg = getConfig(env, state);
        const sym = String(body.symbol || '').trim().toUpperCase();
        if (!sym) return jsonResponse({ ok: false, error: 'Symbol missing' }, 400);

        if (body.action === 'buy') {
          const entryPrice = parseFloat(body.entryPrice);
          const costUsdt = parseFloat(body.costUsdt || String((cfg.capitalUsdt * cfg.tradePct) / 100));
          if (!Number.isFinite(entryPrice) || entryPrice <= 0) {
            return jsonResponse({ ok: false, error: 'Invalid entryPrice' }, 400);
          }
          const tp1 = parseFloat(body.tp1 || String(entryPrice * (1 + cfg.tp1Pct / 100)));
          const tp2 = parseFloat(body.tp2 || String(entryPrice * (1 + cfg.tp2Pct / 100)));
          const sl = parseFloat(body.sl || String(entryPrice * (1 - cfg.slPct / 100)));
          const qty = costUsdt / entryPrice;
          state.myPositions[sym] = {
            symbol: sym,
            entryPrice,
            costUsdt: Number(costUsdt.toFixed(2)),
            qty,
            tp1,
            tp2,
            sl,
            tp1Notified: false,
            tp2Notified: false,
            slNotified: false,
            openedAt: new Date().toISOString()
          };
          await saveState(env, state);
          return jsonResponse({ ok: true, message: `${sym.replace('USDT', '')} ট্র্যাকিং শুরু হয়েছে! TP1/SL-এ Telegram অ্যালার্ট পাবেন।` });
        }

        if (body.action === 'close') {
          const pos = state.myPositions[sym];
          const closePrice = parseFloat(body.closePrice || '0');
          if (pos && closePrice > 0) {
            const realized = (closePrice - pos.entryPrice) * (pos.qty || 0);
            state.weeklyPnlUsdt = Number(((state.weeklyPnlUsdt || 0) + realized).toFixed(2));
            if (closePrice >= pos.entryPrice) {
              state.winsToday = (state.winsToday || 0) + 1;
              state.consecutiveLosses = 0;
            } else {
              state.lossesToday = (state.lossesToday || 0) + 1;
              state.consecutiveLosses = (state.consecutiveLosses || 0) + 1;
              state.slCooldownBySymbol = { ...(state.slCooldownBySymbol || {}), [sym]: Date.now() };
            }
          }
          delete state.myPositions[sym];
          await saveState(env, state);
          return jsonResponse({ ok: true, message: `${sym.replace('USDT', '')} পজিশন ক্লোজ ও হিসাব আপডেট হয়েছে।` });
        }

        return jsonResponse({ ok: false, error: 'Invalid action' }, 400);
      }

      if (path === '/track-trade' && request.method === 'POST') {
        if (!isAuthorized(url, env, request)) {
          return jsonResponse({ ok: false, error: 'ভুল ADMIN_SECRET দেওয়া হয়েছে।' }, 401);
        }
        const body = await request.json().catch(() => ({}));
        const state = await loadState(env);

        if (body.outcome === 'win') {
          state.winsToday = (state.winsToday || 0) + 1;
          state.consecutiveLosses = 0;
        } else if (body.outcome === 'loss') {
          state.lossesToday = (state.lossesToday || 0) + 1;
          state.consecutiveLosses = (state.consecutiveLosses || 0) + 1;
        } else if (body.outcome === 'reset') {
          state.winsToday = 0;
          state.lossesToday = 0;
          state.consecutiveLosses = 0;
          state.weeklyPnlUsdt = 0;
        }

        await saveState(env, state);
        return jsonResponse({
          ok: true,
          tradeTracker: {
            winsToday: state.winsToday,
            lossesToday: state.lossesToday,
            consecutiveLosses: state.consecutiveLosses
          }
        });
      }

      if (path === '/run') {
        if (!isAuthorized(url, env, request)) {
          return jsonResponse({ ok: false, error: 'ভুল ADMIN_SECRET দেওয়া হয়েছে।' }, 401);
        }
        const result = await runSignalScan(env);
        return jsonResponse({ ok: true, result });
      }

      if (path === '/test-telegram') {
        if (!isAuthorized(url, env, request)) {
          return jsonResponse({ ok: false, error: 'ভুল ADMIN_SECRET দেওয়া হয়েছে।' }, 401);
        }
        if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
          return jsonResponse({
            ok: false,
            error: 'Cloudflare Settings-এ TELEGRAM_BOT_TOKEN ও TELEGRAM_CHAT_ID যুক্ত করুন।'
          }, 400);
        }
        const state = await loadState(env);
        const cfg = getConfig(env, state);
        const sent = await sendTelegram(
          env,
          `🤖 <b>CryptoPulse AI Agent v11 চালু!</b>\n` +
            `টাইমফ্রেম: <b>${cfg.interval}</b> | ব্যালেন্স: <b>$${cfg.capitalUsdt} (${cfg.tradePct}%/ট্রেড)</b>\n` +
            `নতুন সুবিধা: <b>অটো AI গেট + ২-মুখী Telegram চ্যাট + উইন-রেট মেমরি + পজিশন কোচ + Funding গার্ড!</b>`
        );
        if (!sent.ok) {
          return jsonResponse({ ok: false, error: sent.error || 'Telegram API ব্যর্থ হয়েছে।' }, 500);
        }
        return jsonResponse({ ok: true, message: 'Telegram টেস্ট মেসেজ সফলভাবে পাঠানো হয়েছে!' });
      }

      if (path === '/setup-webhook') {
        if (!isAuthorized(url, env, request)) {
          return jsonResponse({ ok: false, error: 'ভুল ADMIN_SECRET দেওয়া হয়েছে।' }, 401);
        }
        if (!env.TELEGRAM_BOT_TOKEN) {
          return jsonResponse({ ok: false, error: 'TELEGRAM_BOT_TOKEN সেট করা নেই।' }, 400);
        }
        const webhookUrl = `${url.origin}/telegram-webhook`;
        const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/setWebhook`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: webhookUrl, allowed_updates: ['message', 'callback_query'] })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          return jsonResponse({ ok: false, error: data.description || 'Webhook সেট ব্যর্থ হয়েছে।' }, 500);
        }
        const state = await loadState(env);
        state.webhookUrl = webhookUrl;
        await saveState(env, state);
        return jsonResponse({ ok: true, webhookUrl, message: 'Telegram ২-মুখী AI চ্যাট ও বাটন চালু হয়েছে! এখন বটকে মেসেজ করে /help লিখুন।' });
      }

      if (path === '/telegram-webhook' && request.method === 'POST') {
        const update = await request.json().catch(() => null);
        if (update) {
          await handleTelegramWebhook(env, update);
        }
        return jsonResponse({ ok: true });
      }

      if (path === '/price-alerts' && request.method === 'POST') {
        if (!isAuthorized(url, env, request)) {
          return jsonResponse({ ok: false, error: 'ভুল ADMIN_SECRET দেওয়া হয়েছে।' }, 401);
        }
        const body = await request.json().catch(() => ({}));
        const state = await loadState(env);
        if (body.action === 'delete') {
          state.priceAlerts = (state.priceAlerts || []).filter((a) => a.id !== body.id);
          await saveState(env, state);
          return jsonResponse({ ok: true, priceAlerts: state.priceAlerts, message: 'প্রাইস অ্যালার্ট মুছে ফেলা হয়েছে।' });
        }
        const rawSym = String(body.symbol || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        const sym = rawSym && !rawSym.endsWith('USDT') ? rawSym + 'USDT' : rawSym;
        const targetPrice = parseFloat(body.targetPrice);
        if (!sym || !Number.isFinite(targetPrice) || targetPrice <= 0) {
          return jsonResponse({ ok: false, error: 'সঠিক কয়েন ও টার্গেট দাম দিন।' }, 400);
        }
        const added = await addCustomPriceAlert(env, state, sym, targetPrice);
        return jsonResponse({ ok: true, alert: added, priceAlerts: state.priceAlerts, message: `${sym.replace('USDT', '')} $${formatSmartPrice(targetPrice)} অ্যালার্ট সেট হয়েছে!` });
      }

      if (path === '/agent-toggle' && request.method === 'POST') {
        if (!isAuthorized(url, env, request)) {
          return jsonResponse({ ok: false, error: 'ভুল ADMIN_SECRET দেওয়া হয়েছে।' }, 401);
        }
        const body = await request.json().catch(() => ({}));
        const state = await loadState(env);
        if (typeof body.agentPaused === 'boolean') state.agentPaused = body.agentPaused;
        if (typeof body.autoAiGate === 'boolean') state.autoAiGate = body.autoAiGate;
        await saveState(env, state);
        return jsonResponse({
          ok: true,
          agentPaused: state.agentPaused,
          autoAiGate: state.autoAiGate,
          message: state.agentPaused ? 'অটো অ্যালার্ট পজ করা হয়েছে।' : 'এজেন্ট সেটিংস আপডেট হয়েছে!'
        });
      }

      return jsonResponse({ ok: false, error: 'Not Found' }, 404);
    } catch (err) {
      return jsonResponse({ ok: false, error: err.message || String(err) }, 500);
    }
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      runSignalScan(env).catch((err) => console.error('Signal scan error:', err))
    );
  }
};

// ---------------- CONFIGURATION ----------------
function getConfig(env, state) {
  let symbols = [];
  if (state && Array.isArray(state.customSymbols) && state.customSymbols.length > 0) {
    symbols = state.customSymbols;
  } else if (env.SYMBOLS) {
    symbols = env.SYMBOLS.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
  } else {
    symbols = DEFAULT_SYMBOLS;
  }

  const interval = (state && state.customInterval && VALID_INTERVALS.includes(state.customInterval))
    ? state.customInterval
    : (env.INTERVAL && VALID_INTERVALS.includes(env.INTERVAL) ? env.INTERVAL : '15m');

  const capitalUsdt = (state && Number.isFinite(state.capitalUsdt)) ? state.capitalUsdt : 100;
  const tradePct = (state && Number.isFinite(state.tradePct)) ? state.tradePct : 15;

  return {
    symbols: symbols.slice(0, 15),
    interval,
    capitalUsdt,
    tradePct,
    tp1Pct: Math.max(0.2, parseFloat(env.TP1_PCT || env.TAKE_PROFIT_PCT || '0.8')),
    tp2Pct: Math.max(0.4, parseFloat(env.TP2_PCT || '1.6')),
    slPct: Math.max(0.2, parseFloat(env.SL_PCT || env.STOP_LOSS_PCT || '0.6')),
    rsiBuy: parseFloat(env.RSI_BUY || '35'),
    rsiSell: parseFloat(env.RSI_SELL || '68'),
    cooldownMin: Math.max(5, parseInt(env.ALERT_COOLDOWN_MIN || '30', 10)),
    // --- v10.1 কোয়ালিটি ফিল্টার (সব Cloudflare Variable দিয়ে বদলানো যায়) ---
    maxConsecLoss: Math.max(1, parseInt(env.MAX_CONSEC_LOSSES || '2', 10)),
    maxOpen: Math.max(1, parseInt(env.MAX_OPEN_POSITIONS || '3', 10)),
    slCooldownMin: Math.max(0, parseInt(env.SL_COOLDOWN_MIN || '240', 10)),
    riskPct: Math.max(0.1, parseFloat(env.RISK_PCT || '1')),
    adxMin: Math.max(0, parseFloat(env.ADX_MIN || '20')),
    minVolRatio: Math.max(0, parseFloat(env.MIN_VOL_RATIO || '0.7')),
    useHtfFilter: String(env.HTF_FILTER || 'true').toLowerCase() !== 'false',
    sellAlertsAll: String(env.SELL_ALERTS_ALL || 'false').toLowerCase() === 'true',
    autoAiGate: state ? (state.autoAiGate !== false) : true,
    agentPaused: Boolean(state && state.agentPaused)
  };
}

function isAuthorized(url, env, request) {
  if (!env.ADMIN_SECRET) return true;
  const provided = (request && request.headers && request.headers.get('x-admin-secret')) || url.searchParams.get('secret');
  return provided === env.ADMIN_SECRET;
}

function utcDayKey() {
  return new Date().toISOString().slice(0, 10);
}

function utcWeekKey() {
  const d = new Date();
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const wk = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(wk).padStart(2, '0')}`;
}

// ---------------- KV STATE ----------------
const STATE_KEY = 'cryptopulse_signal_state_v4';
const CACHE_KEY = 'cryptopulse_market_cache_v1';
const PULSE_CACHE_KEY = 'cryptopulse_pulse_cache_v1';

async function loadMarketCache(env) {
  if (!env.BOT_STATE) return null;
  try {
    const raw = await env.BOT_STATE.get(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

async function saveMarketCache(env, btcGuard, markets) {
  if (!env.BOT_STATE) return;
  try {
    await env.BOT_STATE.put(CACHE_KEY, JSON.stringify({ updatedAt: Date.now(), btcGuard, markets }));
  } catch {}
}

async function fetchOrderBook(symbol) {
  const base = symbol.replace(/USDT$/i, '').toUpperCase();
  const summarize = (bids, asks, source) => {
    const bidVol = bids.reduce((s, x) => s + x.p * x.q, 0);
    const askVol = asks.reduce((s, x) => s + x.p * x.q, 0);
    const tot = bidVol + askVol || 1;
    return {
      source,
      buyPressurePct: Math.round((bidVol / tot) * 100),
      sellPressurePct: Math.round((askVol / tot) * 100),
      bids: bids.slice(0, 5),
      asks: asks.slice(0, 5)
    };
  };
  try {
    const res = await fetch(`https://www.okx.com/api/v5/market/books?instId=${base}-USDT&sz=10`, { headers: FETCH_HEADERS });
    if (res.ok) {
      const json = await res.json();
      const row = json?.data?.[0];
      if (row && Array.isArray(row.bids) && Array.isArray(row.asks)) {
        return summarize(
          row.bids.map((b) => ({ p: parseFloat(b[0]), q: parseFloat(b[1]) })),
          row.asks.map((a) => ({ p: parseFloat(a[0]), q: parseFloat(a[1]) })),
          'OKX'
        );
      }
    }
  } catch {}
  try {
    const res = await fetch(`https://api.gateio.ws/api/v4/spot/order_book?currency_pair=${base}_USDT&limit=10`, { headers: FETCH_HEADERS });
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json?.bids) && Array.isArray(json?.asks)) {
        return summarize(
          json.bids.map((b) => ({ p: parseFloat(b[0]), q: parseFloat(b[1]) })),
          json.asks.map((a) => ({ p: parseFloat(a[0]), q: parseFloat(a[1]) })),
          'Gate.io'
        );
      }
    }
  } catch {}
  return null;
}

async function fetchCryptoNews() {
  const feeds = [
    { name: 'Cointelegraph', url: 'https://cointelegraph.com/rss' },
    { name: 'CoinDesk', url: 'https://www.coindesk.com/arc/outboundfeeds/rss/' }
  ];
  for (const feed of feeds) {
    try {
      const res = await fetch(feed.url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CryptoPulseBot/15.0)' } });
      if (!res.ok) continue;
      const xml = await res.text();
      const items = [];
      const re = /<item>([\s\S]*?)<\/item>/gi;
      let m;
      while ((m = re.exec(xml)) !== null && items.length < 8) {
        const block = m[1];
        const tM = block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
        const lM = block.match(/<link>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/link>/i);
        const dM = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
        const title = (tM?.[1] || '').replace(/<[^>]+>/g, '').trim();
        const link = (lM?.[1] || '').trim();
        if (title && link) {
          items.push({ title, link, source: feed.name, pubDate: (dM?.[1] || '').trim() });
        }
      }
      if (items.length > 0) return items;
    } catch {}
  }
  return [];
}

async function getMarketPulseCached(env) {
  if (env.BOT_STATE) {
    try {
      const raw = await env.BOT_STATE.get(PULSE_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Date.now() - (parsed.updatedAt || 0) < 5 * 60 * 1000) {
          return { ...parsed, cached: true };
        }
      }
    } catch {}
  }

  const [allRes, fearGreed, news] = await Promise.all([
    fetchAllUsdtCoins().catch(() => ({ source: 'none', coins: [] })),
    fetchFearAndGreed().catch(() => null),
    fetchCryptoNews().catch(() => [])
  ]);

  const coins = (allRes.coins || []).filter((c) => !STABLE_EXCLUSIONS.has(c.symbol) && c.price > 0);
  const liquid = coins.filter((c) => (c.quoteVolume || 0) >= 500000);
  const pool = liquid.length >= 20 ? liquid : coins;

  const greenCount = pool.filter((c) => (c.changePct || 0) > 0).length;
  const redCount = pool.filter((c) => (c.changePct || 0) < 0).length;
  const total = pool.length || 1;

  const gainers = [...pool].sort((a, b) => (b.changePct || 0) - (a.changePct || 0)).slice(0, 10);
  const losers = [...pool].sort((a, b) => (a.changePct || 0) - (b.changePct || 0)).slice(0, 10);
  const hot = [...pool].sort((a, b) => (b.quoteVolume || 0) - (a.quoteVolume || 0)).slice(0, 10);

  const payload = {
    updatedAt: Date.now(),
    source: allRes.source,
    fearGreed,
    breadth: { greenCount, redCount, total: pool.length, greenPct: Math.round((greenCount / total) * 100) },
    gainers,
    losers,
    hot,
    news
  };

  if (env.BOT_STATE) {
    try { await env.BOT_STATE.put(PULSE_CACHE_KEY, JSON.stringify(payload)); } catch {}
  }
  return { ...payload, cached: false };
}

function buildPublicScoreboard(state) {
  const stats = state.signalStats || {};
  const bySymbol = Object.entries(stats)
    .filter(([, v]) => (v.total || 0) > 0)
    .map(([symbol, v]) => {
      const wins = (v.tp1 || 0) + (v.tp2 || 0);
      return {
        symbol,
        tp1: v.tp1 || 0,
        tp2: v.tp2 || 0,
        sl: v.sl || 0,
        total: v.total || 0,
        winRatePct: Math.round((wins / v.total) * 100)
      };
    })
    .sort((a, b) => b.total - a.total);
  const total = bySymbol.reduce((s, x) => s + x.total, 0);
  const wins = bySymbol.reduce((s, x) => s + x.tp1 + x.tp2, 0);
  const losses = bySymbol.reduce((s, x) => s + x.sl, 0);
  const vetoedCount = (state.recentSignals || []).filter((s) => s.action === 'AI_VETOED').length;
  return {
    totalVerified: total,
    wins,
    losses,
    winRatePct: total > 0 ? Math.round((wins / total) * 100) : null,
    vetoedCount,
    bySymbol
  };
}

async function loadState(env) {
  const defaults = {
    dayKey: utcDayKey(),
    weekKey: utcWeekKey(),
    weeklyPnlUsdt: 0,
    signalsToday: 0,
    winsToday: 0,
    lossesToday: 0,
    consecutiveLosses: 0,
    capitalUsdt: 100,
    tradePct: 15,
    myPositions: {},
    lastAlertBySymbol: {},
    slCooldownBySymbol: {},
    recentSignals: [],
    customSymbols: null,
    customInterval: null,
    lastRunAt: null,
    agentPaused: false,
    autoAiGate: true,
    webhookUrl: null,
    lastBriefingSlot: null,
    signalStats: {},
    priceAlerts: [],
    pendingSignals: {},
    publicConfig: {
      brandName: 'CryptoPulse AI',
      binanceRefCode: '',
      publicTgLink: '',
      proContactLink: '',
      proPriceBdt: '499',
      publicChannelId: ''
    }
  };
  if (!env.BOT_STATE) return defaults;
  try {
    const raw = await env.BOT_STATE.get(STATE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (parsed.dayKey !== utcDayKey()) {
      parsed.dayKey = utcDayKey();
      parsed.signalsToday = 0;
      parsed.winsToday = 0;
      parsed.lossesToday = 0;
      parsed.consecutiveLosses = 0;
    }
    if (parsed.weekKey !== utcWeekKey()) {
      parsed.weekKey = utcWeekKey();
      parsed.weeklyPnlUsdt = 0;
    }
    if (!parsed.lastAlertBySymbol) parsed.lastAlertBySymbol = {};
    if (!parsed.slCooldownBySymbol || typeof parsed.slCooldownBySymbol !== 'object') parsed.slCooldownBySymbol = {};
    if (!parsed.myPositions || typeof parsed.myPositions !== 'object') parsed.myPositions = {};
    if (!Array.isArray(parsed.recentSignals)) parsed.recentSignals = [];
    if (!parsed.signalStats || typeof parsed.signalStats !== 'object') parsed.signalStats = {};
    if (!Array.isArray(parsed.priceAlerts)) parsed.priceAlerts = [];
    if (!parsed.pendingSignals || typeof parsed.pendingSignals !== 'object') parsed.pendingSignals = {};
    return { ...defaults, ...parsed };
  } catch {
    return defaults;
  }
}

async function saveState(env, state) {
  if (!env.BOT_STATE) return;
  await env.BOT_STATE.put(STATE_KEY, JSON.stringify(state));
}

// ---------------- OPTIONAL MULTI-AI CONSENSUS (ZERO DEPENDENCIES) ----------------
const AI_SYSTEM_PROMPT =
  'You are a cautious spot-crypto research analyst. Combine the supplied technical indicators, 1-year range, ATR volatility, Fear & Greed Index, ' +
  'AND live internet search results (latest news, catalysts, sentiment, regulatory/hack risks for this coin). ' +
  'Return ONLY a valid JSON object (no markdown fences) with keys: decision ("BUY"|"WATCH"|"NO_TRADE"), score (0-100), ' +
  'summary_bn (short 2-sentence Bengali summary covering both chart + latest internet news/sentiment), ' +
  'news_bn (short 1-sentence Bengali summary of latest internet news for this coin), ' +
  'reasons (array of short Bengali strings), risks (array of short Bengali strings). Never guarantee profit.';

async function callOpenAiCompat(baseUrl, apiKey, model, payload) {
  const res = await fetch(baseUrl.replace(/\/$/, '') + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: AI_SYSTEM_PROMPT },
        { role: 'user', content: JSON.stringify(payload) }
      ]
    })
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const txt = data.choices?.[0]?.message?.content || '{}';
  return JSON.parse(txt);
}

async function callClaude(apiKey, model, payload) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model,
      max_tokens: 700,
      system: AI_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: JSON.stringify(payload) }]
    })
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const txt = data.content?.[0]?.text || '';
  const start = txt.indexOf('{');
  const end = txt.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('Invalid JSON from Claude');
  return JSON.parse(txt.slice(start, end + 1));
}

async function fetchFearAndGreed() {
  try {
    const res = await fetch('https://api.alternative.me/fng/?limit=1', { headers: FETCH_HEADERS });
    if (!res.ok) return null;
    const json = await res.json();
    const item = json.data?.[0];
    if (!item) return null;
    return { value: Number(item.value), classification: item.value_classification };
  } catch {
    return null;
  }
}

async function callGemini(apiKey, preferredModel, payload) {
  const key = String(apiKey || '').trim();
  const models = [...new Set([preferredModel, 'gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'].filter(Boolean))];
  let lastErr = 'Gemini request failed';
  const coinName = String(payload.symbol || 'BTCUSDT').replace('USDT', '');
  const userText =
    `Search the internet for the latest news, market sentiment, and any major updates for ${coinName} (${payload.symbol}) today, ` +
    `then combine that with this live technical data and return JSON only:\n` + JSON.stringify(payload);

  for (const model of models) {
    // First try WITH live Google Search grounding; if tool is unsupported on a model, fallback without it
    for (const useSearch of [true, false]) {
      const reqBody = {
        systemInstruction: { parts: [{ text: AI_SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: userText }] }],
        generationConfig: { temperature: 0.1 }
      };
      if (useSearch) {
        reqBody.tools = [{ google_search: {} }];
      } else {
        reqBody.generationConfig.responseMimeType = 'application/json';
      }

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(reqBody)
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        lastErr = data.error?.message ? `HTTP ${res.status}: ${data.error.message}` : `HTTP ${res.status}`;
        if (useSearch && res.status === 400) continue; // Retry same model without google_search
        if (res.status === 404 || res.status === 400) break; // Try next fallback model
        throw new Error(lastErr);
      }

      const cand = data.candidates?.[0] || {};
      const txt = (cand.content?.parts || []).map((p) => p.text || '').join('\n');
      const start = txt.indexOf('{');
      const end = txt.lastIndexOf('}');
      if (start === -1 || end === -1) {
        lastErr = 'Invalid JSON from Gemini';
        continue;
      }
      const parsed = JSON.parse(txt.slice(start, end + 1));
      const chunks = cand.groundingMetadata?.groundingChunks || [];
      parsed.web_sources = chunks
        .filter((c) => c.web && c.web.uri)
        .slice(0, 4)
        .map((c) => ({ title: c.web.title || 'News Source', url: c.web.uri }));
      parsed.used_web_search = useSearch;
      return parsed;
    }
  }
  throw new Error(lastErr);
}

async function callDeepSeek(apiKey, preferredModel, payload) {
  const key = String(apiKey || '').trim();
  const models = [...new Set([preferredModel, 'deepseek-chat', 'deepseek-flash', 'deepseek-reasoner'].filter(Boolean))];
  let lastErr = 'DeepSeek request failed';

  for (const model of models) {
    const res = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${key}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: AI_SYSTEM_PROMPT },
          { role: 'user', content: JSON.stringify(payload) }
        ]
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      lastErr = data.error?.message ? `HTTP ${res.status}: ${data.error.message}` : `HTTP ${res.status}`;
      if (res.status === 404 || res.status === 400) continue;
      throw new Error(lastErr);
    }
    const txt = data.choices?.[0]?.message?.content || '';
    const start = txt.indexOf('{');
    const end = txt.lastIndexOf('}');
    if (start === -1 || end === -1) {
      lastErr = 'Invalid JSON from DeepSeek';
      continue;
    }
    return JSON.parse(txt.slice(start, end + 1));
  }
  throw new Error(lastErr);
}

async function callGroq(apiKey, preferredModel, payload) {
  const key = String(apiKey || '').trim();
  const models = [...new Set([preferredModel, 'openai/gpt-oss-120b', 'openai/gpt-oss-20b'].filter(Boolean))];
  let lastErr = 'Groq request failed';

  for (const model of models) {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: AI_SYSTEM_PROMPT },
          { role: 'user', content: JSON.stringify(payload) }
        ]
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      lastErr = data.error?.message ? `HTTP ${res.status}: ${data.error.message}` : `HTTP ${res.status}`;
      if (res.status === 404 || res.status === 400) continue;
      throw new Error(lastErr);
    }
    const txt = data.choices?.[0]?.message?.content || '';
    const start = txt.indexOf('{');
    const end = txt.lastIndexOf('}');
    if (start === -1 || end === -1) { lastErr = 'Invalid JSON from Groq'; continue; }
    return JSON.parse(txt.slice(start, end + 1));
  }
  throw new Error(lastErr);
}

async function callOpenRouter(apiKey, preferredModel, payload) {
  const key = String(apiKey || '').trim();
  const models = [...new Set([preferredModel, 'openrouter/free', 'deepseek/deepseek-r1-0528:free'].filter(Boolean))];
  let lastErr = 'OpenRouter request failed';

  for (const model of models) {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${key}`,
        'X-Title': 'CryptoPulse TA Bot'
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        messages: [
          { role: 'system', content: AI_SYSTEM_PROMPT },
          { role: 'user', content: JSON.stringify(payload) }
        ]
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      lastErr = data.error?.message ? `HTTP ${res.status}: ${data.error.message}` : `HTTP ${res.status}`;
      if (res.status === 404 || res.status === 400 || res.status === 429) continue;
      throw new Error(lastErr);
    }
    const txt = data.choices?.[0]?.message?.content || '';
    const start = txt.indexOf('{');
    const end = txt.lastIndexOf('}');
    if (start === -1 || end === -1) { lastErr = 'Invalid JSON from OpenRouter'; continue; }
    return JSON.parse(txt.slice(start, end + 1));
  }
  throw new Error(lastErr);
}

async function callCompatModels(endpoint, apiKey, models, payload, extraHeaders = {}, useJsonFormat = true) {
  const key = String(apiKey || '').trim();
  const list = [...new Set(models.filter(Boolean))];
  let lastErr = 'AI request failed';

  for (const model of list) {
    const body = {
      model,
      temperature: 0.1,
      messages: [
        { role: 'system', content: AI_SYSTEM_PROMPT },
        { role: 'user', content: JSON.stringify(payload) }
      ]
    };
    if (useJsonFormat) body.response_format = { type: 'json_object' };

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${key}`,
        ...extraHeaders
      },
      body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      lastErr = data.error?.message ? `HTTP ${res.status}: ${data.error.message}` : `HTTP ${res.status}`;
      if (res.status === 404 || res.status === 400 || res.status === 429) continue;
      throw new Error(lastErr);
    }
    const txt = data.choices?.[0]?.message?.content || '';
    const start = txt.indexOf('{');
    const end = txt.lastIndexOf('}');
    if (start === -1 || end === -1) { lastErr = 'Invalid JSON'; continue; }
    return JSON.parse(txt.slice(start, end + 1));
  }
  throw new Error(lastErr);
}

async function callCloudflareAi(aiBinding, payload) {
  const res = await aiBinding.run('@cf/meta/llama-3.1-8b-instruct', {
    messages: [
      { role: 'system', content: AI_SYSTEM_PROMPT },
      { role: 'user', content: JSON.stringify(payload) }
    ]
  });
  const txt = typeof res === 'string' ? res : (res?.response || JSON.stringify(res || {}));
  const start = txt.indexOf('{');
  const end = txt.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('Invalid JSON from Cloudflare AI');
  return JSON.parse(txt.slice(start, end + 1));
}

async function runMultiAiConsensus(env, detail, opts = {}) {
  const hasAny = Boolean(
    env.GEMINI_API_KEY || env.GROQ_API_KEY || env.OPENROUTER_API_KEY ||
    env.GITHUB_TOKEN || env.CEREBRAS_API_KEY || env.MISTRAL_API_KEY ||
    env.SAMBANOVA_API_KEY || env.AI ||
    env.DEEPSEEK_API_KEY || env.OPENAI_API_KEY || env.ANTHROPIC_API_KEY || env.QWEN_API_KEY
  );
  if (!hasAny) {
    return {
      configured: false,
      decision: 'NOT_CONFIGURED',
      message: 'কোনো ফ্রি AI Key (GEMINI_API_KEY / GROQ_API_KEY / OPENROUTER_API_KEY / GITHUB_TOKEN / CEREBRAS_API_KEY / MISTRAL_API_KEY / SAMBANOVA_API_KEY) সেট করা নেই।'
    };
  }

  const fearGreed = opts.fearGreed !== undefined ? opts.fearGreed : await fetchFearAndGreed();
  const symStat = opts.state?.signalStats?.[detail.symbol] || null;
  const payload = {
    symbol: detail.symbol,
    interval: detail.interval,
    price: detail.price,
    fear_and_greed_index: fearGreed,
    funding_rate: opts.funding || null,
    past_signal_memory: symStat ? {
      total: symStat.total || 0,
      wins: (symStat.tp1 || 0) + (symStat.tp2 || 0),
      losses: symStat.sl || 0,
      winRatePct: symStat.total ? Number((((symStat.tp1 || 0) + (symStat.tp2 || 0)) / symStat.total * 100).toFixed(0)) : null
    } : null,
    yearly_range: detail.yearly || null,
    day24h: detail.day24h || null,
    indicators: detail.indicators
  };

  const results = {};
  const errors = {};
  const tasks = [];

  if (env.GEMINI_API_KEY) {
    tasks.push(
      callGemini(env.GEMINI_API_KEY, env.GEMINI_MODEL || 'gemini-3.5-flash-lite', payload)
        .then((r) => { results.gemini = r; })
        .catch((e) => { errors.gemini = e.message; })
    );
  }
  if (env.GROQ_API_KEY) {
    tasks.push(
      callGroq(env.GROQ_API_KEY, env.GROQ_MODEL || 'openai/gpt-oss-120b', payload)
        .then((r) => { results.groq = r; })
        .catch((e) => { errors.groq = e.message; })
    );
  }
  if (!opts.fastMode && env.OPENROUTER_API_KEY) {
    tasks.push(
      callOpenRouter(env.OPENROUTER_API_KEY, env.OPENROUTER_MODEL || 'openrouter/free', payload)
        .then((r) => { results.openrouter = r; })
        .catch((e) => { errors.openrouter = e.message; })
    );
  }
  if (!opts.fastMode && env.GITHUB_TOKEN) {
    tasks.push(
      callCompatModels(
        'https://models.github.ai/inference/chat/completions',
        env.GITHUB_TOKEN,
        [env.GITHUB_MODEL, 'openai/gpt-4o-mini', 'deepseek/DeepSeek-R1'],
        payload, {}, false
      ).then((r) => { results.github = r; }).catch((e) => { errors.github = e.message; })
    );
  }
  if (!opts.fastMode && env.CEREBRAS_API_KEY) {
    tasks.push(
      callCompatModels(
        'https://api.cerebras.ai/v1/chat/completions',
        env.CEREBRAS_API_KEY,
        [env.CEREBRAS_MODEL, 'gpt-oss-120b', 'qwen-3.8-27b'],
        payload
      ).then((r) => { results.cerebras = r; }).catch((e) => { errors.cerebras = e.message; })
    );
  }
  if (!opts.fastMode && env.MISTRAL_API_KEY) {
    tasks.push(
      callCompatModels(
        'https://api.mistral.ai/v1/chat/completions',
        env.MISTRAL_API_KEY,
        [env.MISTRAL_MODEL, 'mistral-small-latest', 'mistral-large-latest'],
        payload
      ).then((r) => { results.mistral = r; }).catch((e) => { errors.mistral = e.message; })
    );
  }
  if (!opts.fastMode && env.SAMBANOVA_API_KEY) {
    tasks.push(
      callCompatModels(
        'https://api.sambanova.ai/v1/chat/completions',
        env.SAMBANOVA_API_KEY,
        [env.SAMBANOVA_MODEL, 'gpt-oss-120b', 'gemma-4-31B-it'],
        payload, {}, false
      ).then((r) => { results.sambanova = r; }).catch((e) => { errors.sambanova = e.message; })
    );
  }
  if (env.AI) {
    tasks.push(
      callCloudflareAi(env.AI, payload)
        .then((r) => { results.cf_ai = r; })
        .catch((e) => { errors.cf_ai = e.message; })
    );
  }
  if (env.DEEPSEEK_API_KEY) {
    tasks.push(
      callDeepSeek(env.DEEPSEEK_API_KEY, env.DEEPSEEK_MODEL || 'deepseek-chat', payload)
        .then((r) => { results.deepseek = r; })
        .catch((e) => { errors.deepseek = e.message; })
    );
  }
  if (env.OPENAI_API_KEY) {
    tasks.push(
      callOpenAiCompat('https://api.openai.com/v1', env.OPENAI_API_KEY, env.OPENAI_MODEL || 'gpt-4o-mini', payload)
        .then((r) => { results.openai = r; })
        .catch((e) => { errors.openai = e.message; })
    );
  }
  if (env.QWEN_API_KEY) {
    tasks.push(
      callOpenAiCompat(env.QWEN_BASE_URL || 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', env.QWEN_API_KEY, env.QWEN_MODEL || 'qwen-plus', payload)
        .then((r) => { results.qwen = r; })
        .catch((e) => { errors.qwen = e.message; })
    );
  }
  if (env.ANTHROPIC_API_KEY) {
    tasks.push(
      callClaude(env.ANTHROPIC_API_KEY, env.ANTHROPIC_MODEL || 'claude-3-5-sonnet-latest', payload)
        .then((r) => { results.claude = r; })
        .catch((e) => { errors.claude = e.message; })
    );
  }

  await Promise.all(tasks);
  const votes = Object.values(results).map((x) => x.decision).filter((d) => ['BUY', 'WATCH', 'NO_TRADE'].includes(d));
  const buyVotes = votes.filter((v) => v === 'BUY').length;
  const consensus = votes.length === 0 ? 'ERROR' : (buyVotes > votes.length / 2 ? 'BUY' : votes.includes('WATCH') ? 'WATCH' : 'NO_TRADE');

  return {
    configured: true,
    decision: consensus,
    agreement: `${buyVotes}/${votes.length} BUY`,
    fearGreed,
    providers: results,
    errors
  };
}

// ---------------- MULTI-EXCHANGE COIN LIST ----------------
async function fetchAllUsdtCoins() {
  try {
    const res = await fetch('https://data-api.binance.vision/api/v3/ticker/24hr', { headers: FETCH_HEADERS });
    if (res.ok) {
      const list = await res.json();
      if (Array.isArray(list) && list.length > 0) {
        const coins = list
          .filter((t) => t.symbol && t.symbol.endsWith('USDT') && !t.symbol.endsWith('UPUSDT') && !t.symbol.endsWith('DOWNUSDT') && !STABLE_EXCLUSIONS.has(t.symbol) && parseFloat(t.quoteVolume || '0') > 0)
          .sort((a, b) => parseFloat(b.quoteVolume) - parseFloat(a.quoteVolume))
          .map((t) => ({
            symbol: t.symbol,
            price: parseFloat(t.lastPrice),
            changePct: parseFloat(t.priceChangePercent),
            volM: Math.round(parseFloat(t.quoteVolume) / 1e6)
          }));
        return { source: 'Binance', coins };
      }
    }
  } catch {}

  try {
    const res = await fetch('https://www.okx.com/api/v5/market/tickers?instType=SPOT', { headers: FETCH_HEADERS });
    if (res.ok) {
      const json = await res.json();
      if (json.code === '0' && Array.isArray(json.data)) {
        const coins = json.data
          .filter((t) => t.instId && t.instId.endsWith('-USDT') && !STABLE_EXCLUSIONS.has(t.instId.replace('-', '')) && parseFloat(t.volCcy24h || '0') > 0)
          .map((t) => {
            const last = parseFloat(t.last);
            const open = parseFloat(t.open24h) || last;
            return {
              symbol: t.instId.replace('-', ''),
              price: last,
              changePct: open > 0 ? ((last - open) / open) * 100 : 0,
              volM: Math.round(parseFloat(t.volCcy24h) / 1e6),
              _qVol: parseFloat(t.volCcy24h)
            };
          })
          .sort((a, b) => b._qVol - a._qVol)
          .map(({ _qVol, ...rest }) => rest);
        if (coins.length > 0) return { source: 'OKX', coins };
      }
    }
  } catch {}

  const res = await fetch('https://api.gateio.ws/api/v4/spot/tickers', { headers: FETCH_HEADERS });
  if (!res.ok) throw new Error(`All exchanges failed (HTTP ${res.status})`);
  const list = await res.json();
  const coins = list
    .filter((t) => t.currency_pair && t.currency_pair.endsWith('_USDT') && !STABLE_EXCLUSIONS.has(t.currency_pair.replace('_', '')) && parseFloat(t.quote_volume || '0') > 0)
    .map((t) => ({
      symbol: t.currency_pair.replace('_', ''),
      price: parseFloat(t.last),
      changePct: parseFloat(t.change_percentage || '0'),
      volM: Math.round(parseFloat(t.quote_volume) / 1e6),
      _qVol: parseFloat(t.quote_volume)
    }))
    .sort((a, b) => b._qVol - a._qVol)
    .map(({ _qVol, ...rest }) => rest);
  return { source: 'Gate.io', coins };
}

// ---------------- FULL OHLCV CANDLES ----------------
async function fetchYahooStockCandles(ticker, interval, limit = 100) {
  const yfMap = {
    '5m':  { iv: '5m',  range: '5d' },
    '15m': { iv: '15m', range: '5d' },
    '1h':  { iv: '60m', range: '1mo' },
    '4h':  { iv: '60m', range: '1mo' },
    '1d':  { iv: '1d',  range: '1y' }
  };
  const cfg = yfMap[interval] || { iv: '15m', range: '5d' };
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=${cfg.iv}&range=${cfg.range}&includePrePost=true`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CryptoPulseBot/11.3)', 'Accept': 'application/json' }
  });
  if (!res.ok) throw new Error(`Yahoo HTTP ${res.status}`);
  const json = await res.json();
  const r = json?.chart?.result?.[0];
  const ts = r?.timestamp || [];
  const q = r?.indicators?.quote?.[0] || {};
  const candles = [];
  for (let i = 0; i < ts.length; i++) {
    const o = q.open?.[i], h = q.high?.[i], l = q.low?.[i], c = q.close?.[i], v = q.volume?.[i] ?? 0;
    if (o != null && h != null && l != null && c != null) {
      candles.push({ t: ts[i] * 1000, o, h, l, c, v });
    }
  }
  if (candles.length < 10) throw new Error('Yahoo insufficient candles');
  return { source: 'Yahoo-Stock', candles: candles.slice(-limit) };
}

async function fetchFullOhlcvWithFallback(symbol, interval, limit = 100) {
  const baseAsset = symbol.replace(/USDT$/, '');

  // Binance bStocks (SOXSB, NVDAB, TSLAB...): try Binance Public first, then Yahoo Finance underlying stock fallback
  if (isBStockSymbol(symbol)) {
    try {
      const res = await fetch(
        `https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`,
        { headers: FETCH_HEADERS }
      );
      if (res.ok) {
        const raw = await res.json();
        if (Array.isArray(raw) && raw.length >= 10) {
          return {
            source: 'Binance-bStock',
            candles: raw.map((k) => ({
              t: Number(k[0]), o: parseFloat(k[1]), h: parseFloat(k[2]),
              l: parseFloat(k[3]), c: parseFloat(k[4]), v: parseFloat(k[5])
            }))
          };
        }
      }
    } catch {}
    return await fetchYahooStockCandles(BSTOCK_MAP[symbol].ticker, interval, limit);
  }

  // 1) OKX first (Cloudflare IP-তে Binance 403 দেয়, তাই OKX আগে কল করলে সাব-রিকোয়েস্ট অর্ধেক হয় ও স্পিড দ্বিগুণ হয়)
  try {
    const okxBar = interval === '1h' ? '1H' : interval === '4h' ? '4H' : interval === '1d' ? '1D' : interval;
    const okxLimit = Math.min(300, limit);
    const res = await fetch(
      `https://www.okx.com/api/v5/market/candles?instId=${baseAsset}-USDT&bar=${okxBar}&limit=${okxLimit}`,
      { headers: FETCH_HEADERS }
    );
    if (res.ok) {
      const json = await res.json();
      if (json.code === '0' && Array.isArray(json.data) && json.data.length >= 10) {
        const ordered = [...json.data].reverse();
        return {
          source: 'OKX',
          candles: ordered.map((k) => ({
            t: Number(k[0]), o: parseFloat(k[1]), h: parseFloat(k[2]),
            l: parseFloat(k[3]), c: parseFloat(k[4]), v: parseFloat(k[5])
          }))
        };
      }
    }
  } catch {}

  // 2) Gate.io fallback
  try {
    const res = await fetch(
      `https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=${baseAsset}_USDT&interval=${interval}&limit=${limit}`,
      { headers: FETCH_HEADERS }
    );
    if (res.ok) {
      const raw = await res.json();
      if (Array.isArray(raw) && raw.length >= 10) {
        return {
          source: 'Gate.io',
          candles: raw.map((k) => ({
            t: Number(k[0]) * 1000, o: parseFloat(k[5]), h: parseFloat(k[3]),
            l: parseFloat(k[4]), c: parseFloat(k[2]), v: parseFloat(k[6] || k[1] || '1')
          }))
        };
      }
    }
  } catch {}

  // 3) Binance final fallback (+ dynamic <TICKER>B Yahoo fallback for brand-new bStocks)
  try {
    const res = await fetch(
      `https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`,
      { headers: FETCH_HEADERS }
    );
    if (res.ok) {
      const raw = await res.json();
      if (Array.isArray(raw) && raw.length >= 10) {
        return {
          source: 'Binance',
          candles: raw.map((k) => ({
            t: Number(k[0]), o: parseFloat(k[1]), h: parseFloat(k[2]),
            l: parseFloat(k[3]), c: parseFloat(k[4]), v: parseFloat(k[5])
          }))
        };
      }
    }
  } catch {}
  if (/^[A-Z]{2,6}B$/.test(baseAsset) && !['BNB', 'SHIB', 'ARB', 'BGB'].includes(baseAsset)) {
    return await fetchYahooStockCandles(baseAsset.slice(0, -1), interval, limit);
  }
  throw new Error('Market data unavailable');
}

// ---------------- COIN FULL DETAIL ----------------
async function fetchCoinFullDetail(symbol, interval) {
  const [chartRes, dailyRes] = await Promise.all([
    fetchFullOhlcvWithFallback(symbol, interval, 60),
    fetchFullOhlcvWithFallback(symbol, '1d', 365).catch(() => null)
  ]);

  const candles = chartRes.candles;
  const closes = candles.map((x) => x.c);
  const ema9Arr = calcEMA(closes, 9);
  const ema21Arr = calcEMA(closes, 21);
  const rsiArr = calcRSI(closes, 14);
  const atrArr = calcATR(candles, 14);
  const bb = calcBollinger(closes, 20, 2);
  const macd = calcMACD(closes);
  const idx = closes.length - 1;
  const price = closes[idx];
  const atr = atrArr[idx];
  const atrPct = atr && price > 0 ? (atr / price) * 100 : null;

  let yearlyHigh = null, yearlyLow = null, yearlyDays = 0;
  let high24h = null, low24h = null, change24hPct = null;

  if (dailyRes && dailyRes.candles && dailyRes.candles.length > 0) {
    const d = dailyRes.candles;
    yearlyDays = d.length;
    yearlyHigh = Math.max(...d.map((x) => x.h));
    yearlyLow = Math.min(...d.map((x) => x.l));
    const latestDay = d[d.length - 1];
    high24h = latestDay.h;
    low24h = latestDay.l;
    const prevDayClose = d.length >= 2 ? d[d.length - 2].c : latestDay.o;
    change24hPct = prevDayClose > 0 ? ((price - prevDayClose) / prevDayClose) * 100 : 0;
  }

  return {
    symbol,
    source: chartRes.source,
    interval,
    price,
    yearly: {
      days: yearlyDays,
      high: yearlyHigh,
      low: yearlyLow,
      fromHighPct: yearlyHigh ? ((price - yearlyHigh) / yearlyHigh) * 100 : null,
      fromLowPct: yearlyLow ? ((price - yearlyLow) / yearlyLow) * 100 : null
    },
    day24h: {
      high: high24h,
      low: low24h,
      changePct: change24hPct != null ? Number(change24hPct.toFixed(2)) : null
    },
    indicators: {
      rsi: rsiArr[idx] != null ? Number(rsiArr[idx].toFixed(2)) : null,
      ema9: ema9Arr[idx],
      ema21: ema21Arr[idx],
      atr14: atr,
      atrPct: atrPct != null ? Number(atrPct.toFixed(2)) : null,
      bbUpper: bb.upper[idx],
      bbLower: bb.lower[idx],
      macdHist: macd.hist[idx]
    },
    candles: candles.map((c, i) => ({
      ...c,
      ema9: ema9Arr[i],
      ema21: ema21Arr[i]
    }))
  };
}

// ---------------- BTC GUARD + MULTI-COIN SCANNER ----------------
async function scanAllMarketsWithBtcGuard(cfg, state) {
  const trackedSyms = Object.keys(state?.myPositions || {});
  const uniqueSymbols = [...new Set(['BTCUSDT', ...cfg.symbols, ...trackedSyms])];
  const allSnapshots = await Promise.all(
    uniqueSymbols.map(async (symbol) => {
      try {
        return await fetchMarketSnapshot(cfg, symbol);
      } catch (err) {
        return {
          symbol,
          error: err.message || 'Fetch error',
          price: null,
          change3Pct: 0,
          indicators: {},
          signal: { action: 'HOLD', buyScore: 0, sellScore: 0, reason: 'ডেটা পাওয়া যায়নি', levels: null }
        };
      }
    })
  );

  const btcSnap = allSnapshots.find((m) => m.symbol === 'BTCUSDT');

  // হায়ার টাইমফ্রেম ট্রেন্ড: BTC-র জন্য সবসময়, বাকিদের জন্য শুধু BUY সিগন্যাল এলে (সাবরিকোয়েস্ট বাঁচাতে)
  let btcHtf = null;
  if (cfg.useHtfFilter) {
    btcHtf = await fetchHtfTrend(cfg.interval, 'BTCUSDT').catch(() => null);
    await Promise.all(
      allSnapshots.map(async (m) => {
        if (m.error || !m.signal || !m.signal.action.includes('BUY')) return;
        const htf = m.symbol === 'BTCUSDT' && btcHtf ? btcHtf : await fetchHtfTrend(cfg.interval, m.symbol).catch(() => null);
        applyHtfFilter(m, htf);
      })
    );
  }

  const btcGuard = evaluateBtcGuard(btcSnap, btcHtf);

  const markets = allSnapshots
    .filter((m) => cfg.symbols.includes(m.symbol) || trackedSyms.includes(m.symbol))
    .map((m) => enrichWithDecisionAssistant(m, btcGuard, cfg));

  return { btcGuard, markets };
}

// ---------------- HIGHER-TIMEFRAME TREND FILTER ----------------
const HTF_MAP = { '5m': '1h', '15m': '1h', '1h': '4h', '4h': '1d' };

async function fetchHtfTrend(interval, symbol) {
  const tf = HTF_MAP[interval] || '1h';
  const { candles } = await fetchFullOhlcvWithFallback(symbol, tf, 100);
  const closes = candles.slice(0, -1).map((c) => c.c); // শুধু ক্লোজড ক্যান্ডেল
  const ema21 = calcEMA(closes, 21);
  const ema50 = calcEMA(closes, 50);
  const i = closes.length - 1;
  if (i < 0 || ema50[i] == null || ema21[i] == null) return { tf, trend: 'UNKNOWN' };
  const trend = closes[i] >= ema50[i] ? 'UP' : ema21[i] < ema50[i] ? 'DOWN' : 'WEAK';
  return { tf, trend, close: closes[i], ema50: ema50[i] };
}

function applyHtfFilter(m, htf) {
  if (!htf || htf.trend === 'UNKNOWN') return;
  m.htf = { tf: htf.tf, trend: htf.trend };
  const sig = m.signal;
  if (!sig || !sig.action.includes('BUY')) return;
  if (htf.trend === 'DOWN') {
    // নিশ্চিত ডাউনট্রেন্ডে মিন-রিভার্সন BUY পুরোপুরি বাতিল
    m.signal = {
      ...sig,
      action: 'HOLD',
      reason: `${htf.tf} ডাউনট্রেন্ড (দাম EMA50-এর নিচে, EMA21≤EMA50) — BUY বাতিল`,
      levels: null,
      htfBlocked: true
    };
  } else if (htf.trend === 'WEAK' && sig.action === 'STRONG BUY') {
    m.signal = { ...sig, action: 'BUY', reason: `${sig.reason} (${htf.tf} ট্রেন্ড দুর্বল — STRONG থেকে BUY-তে নামানো)` };
  }
}

function evaluateBtcGuard(btc, btcHtf) {
  const base = evaluateBtcGuardBase(btc);
  // BTC বড় টাইমফ্রেমে ডাউনট্রেন্ডে থাকলে "SAFE" থেকে অন্তত CAUTION (অর্ধেক সাইজ)
  if (base.status === 'SAFE' && btcHtf && btcHtf.trend === 'DOWN') {
    return {
      ...base,
      status: 'CAUTION',
      label: `BTC ${btcHtf.tf}-এ ডাউনট্রেন্ডে — অল্টকয়েনে ৫০/৫০ ধাপে কিনুন`
    };
  }
  return base;
}

function evaluateBtcGuardBase(btc) {
  if (!btc || btc.error || !btc.price) {
    return { status: 'CAUTION', label: 'BTC ডেটা পাওয়া যায়নি', safeToBuy: true, price: null, change3Pct: 0 };
  }
  const drop3 = btc.change3Pct || 0;
  const rsi = btc.indicators?.rsi ?? 50;
  const bearish = btc.indicators?.emaTrend === 'বেয়ারিশ ↓';

  if (drop3 <= -0.7 || (bearish && rsi < 32 && drop3 < -0.35)) {
    return {
      status: 'DANGER',
      label: `BTC দ্রুত পড়ছে (${drop3.toFixed(2)}%) — নতুন BUY ঝুঁকিপূর্ণ`,
      safeToBuy: false,
      price: btc.price,
      change3Pct: Number(drop3.toFixed(2))
    };
  }
  if (bearish || drop3 <= -0.3) {
    return {
      status: 'CAUTION',
      label: `BTC কিছুটা দুর্বল (${drop3 >= 0 ? '+' : ''}${drop3.toFixed(2)}%) — ৫০/৫০ ধাপে কিনুন`,
      safeToBuy: true,
      price: btc.price,
      change3Pct: Number(drop3.toFixed(2))
    };
  }
  return {
    status: 'SAFE',
    label: `BTC স্থির/বুলিশ (${drop3 >= 0 ? '+' : ''}${drop3.toFixed(2)}%) — মার্কেট অনুকূল`,
    safeToBuy: true,
    price: btc.price,
    change3Pct: Number(drop3.toFixed(2))
  };
}

function enrichWithDecisionAssistant(m, btcGuard, cfg) {
  if (m.error || !m.signal || m.signal.action === 'HOLD') return m;

  const isBuy = m.signal.action.includes('BUY');
  const isStrong = m.signal.action.includes('STRONG');
  const isBullEma = m.indicators?.emaTrend === 'বুলিশ ↑';
  const baseOrderUsdt = (cfg.capitalUsdt * cfg.tradePct) / 100;

  let blockedByBtc = false;
  let grade = '';
  let entryPlan = '';
  let ocoPlan = '';
  let recommendedUsdt = 0; // নিচে fullOrderUsdt হিসাবের পর সেট হয়
  let recommendedQty = 0;

  const lv = m.signal.levels;
  const slDistPct = lv && m.price > 0 ? Math.abs(m.price - lv.sl) / m.price : cfg.slPct / 100;
  const feeBufferPct = 0.0015; // 0.15% Binance fee/slippage buffer from risk.py audit

  // ঝুঁকি-ভিত্তিক সাইজ ক্যাপ: SL হিট করলে ক্ষতি ব্যালেন্সের riskPct%-এর বেশি হবে না
  const maxByRiskUsdt = (cfg.capitalUsdt * cfg.riskPct / 100) / (slDistPct + feeBufferPct);
  const fullOrderUsdt = Number(Math.min(baseOrderUsdt, maxByRiskUsdt).toFixed(2));
  const halfOrderUsdt = Number((fullOrderUsdt / 2).toFixed(2));
  recommendedUsdt = fullOrderUsdt;

  if (isBuy) {
    const isBStock = isBStockSymbol(m.symbol);
    const usMkt = isBStock ? getUsMarketStatus() : null;
    if (m.symbol !== 'BTCUSDT' && !isBStock && !btcGuard.safeToBuy) {
      blockedByBtc = true;
      recommendedUsdt = 0;
      grade = '⛔ BTC ডাম্প সতর্কতা — এখন BUY এড়িয়ে চলুন';
      entryPlan = 'BTC দ্রুত পড়ছে, তাই এখন এন্ট্রি নেবেন না। BTC স্থির হওয়া পর্যন্ত অপেক্ষা করুন।';
    } else if (isBStock && usMkt && !usMkt.open) {
      recommendedUsdt = halfOrderUsdt;
      recommendedQty = halfOrderUsdt / m.price;
      grade = `🇺🇸 bStock (${usMkt.label} — ৫০/৫০ এন্ট্রি)`;
      entryPlan = `US মার্কেট বন্ধ থাকায় অফ-আওয়ারে ৫০/৫০ ধাপে $${halfOrderUsdt} (~${formatQty(recommendedQty)} ${m.symbol.replace('USDT', '')}) নিন।`;
    } else if (isStrong && isBullEma && (isBStock || btcGuard.status === 'SAFE')) {
      recommendedUsdt = fullOrderUsdt;
      recommendedQty = fullOrderUsdt / m.price;
      grade = '⭐ সেরা সেটআপ (STRONG BUY + EMA বুলিশ + BTC স্থির)';
      entryPlan = `এখন $${fullOrderUsdt} দিয়ে ~${formatQty(recommendedQty)} ${m.symbol.replace('USDT', '')} কিনুন।`;
    } else if (!isBullEma || (!isBStock && btcGuard.status !== 'SAFE')) {
      recommendedUsdt = halfOrderUsdt;
      recommendedQty = halfOrderUsdt / m.price;
      grade = isStrong ? '⚡ মাঝারি-শক্তিশালী (৫০/৫০ এন্ট্রি)' : '⚡ সতর্ক BUY (৫০/৫০ এন্ট্রি)';
      entryPlan = `৫০/৫০ ধাপ: এখন অর্ধেক অর্থাৎ $${halfOrderUsdt} দিয়ে ~${formatQty(recommendedQty)} ${m.symbol.replace('USDT', '')} কিনুন; দাম ঘুরলে বাকি $${halfOrderUsdt} নেবেন।`;
    } else {
      recommendedUsdt = fullOrderUsdt;
      recommendedQty = fullOrderUsdt / m.price;
      grade = '✅ ভালো BUY সেটআপ (EMA বুলিশ)';
      entryPlan = `এখন $${fullOrderUsdt} দিয়ে ~${formatQty(recommendedQty)} ${m.symbol.replace('USDT', '')} কিনুন।`;
    }

    const estLossAtSl = Number((recommendedUsdt * (slDistPct + feeBufferPct)).toFixed(2));
    if (lv) {
      ocoPlan =
        `R:R 1:${lv.rr} • TP1 $${formatSmartPrice(lv.tp1)} (+${lv.tp1Pct}%) এ ৫০% বেচে SL এন্ট্রিতে তুলুন; ` +
        `SL $${formatSmartPrice(lv.sl)} (-${lv.slPct}%)${estLossAtSl > 0 ? ` [সর্বোচ্চ ঝুঁকি: -$${estLossAtSl}]` : ''}।`;
    }
  } else {
    grade = isStrong ? '🔻 শক্তিশালী SELL / প্রফিট বুকিং' : '🔴 SELL সতর্কতা (ওভারবট)';
    entryPlan = 'এই কয়েন কেনা থাকলে প্রফিট তুলে নিন বা Stop-Loss টাইট করুন। নতুন BUY নেবেন না।';
  }

  return {
    ...m,
    advice: {
      blockedByBtc,
      grade,
      entryPlan,
      ocoPlan,
      recommendedUsdt,
      recommendedQty: Number(recommendedQty.toFixed(6))
    }
  };
}

// ---------------- SIGNAL SCANNER + TRACKED POSITION MONITOR ----------------
async function runSignalScan(env) {
  const state = await loadState(env);
  const cfg = getConfig(env, state);
  state.lastRunAt = new Date().toISOString();

  const { btcGuard, markets } = await scanAllMarketsWithBtcGuard(cfg, state);
  await saveMarketCache(env, btcGuard, markets);
  const marketMap = Object.fromEntries(markets.map((m) => [m.symbol, m]));
  const nowMs = Date.now();
  const cooldownMs = cfg.cooldownMin * 60 * 1000;
  const alertsSent = [];

  // 1) Auto-verify past BUY signals (Self-Learning Win-Rate Memory) + Public Channel Win Proof
  const newWins = autoVerifyRecentSignals(state, marketMap, cfg.interval, nowMs);
  const pubChan = state.publicConfig?.publicChannelId || env.PUBLIC_CHANNEL_ID || '';
  if (pubChan && newWins.length > 0) {
    for (const w of newWins.slice(0, 2)) {
      const gainPct = w.price > 0 ? (((w.hitPrice - w.price) / w.price) * 100).toFixed(2) : '';
      await sendTelegram(
        env,
        `🏆 <b>ভেরিফায়েড টার্গেট হিট! (${w.status})</b>\n` +
          `কয়েন: <b>${w.symbol.replace('USDT', '/USDT')}</b> (+${gainPct}%)\n` +
          `এন্ট্রি: $${formatSmartPrice(w.price)} → টার্গেট: <b>$${formatSmartPrice(w.hitPrice)}</b>\n` +
          `📊 লাইভ স্ক্রিনার ও স্কোরবোর্ড দেখুন: CryptoPulse AI`,
        null,
        pubChan
      );
    }
  }

  // 2) Check custom price alerts
  await checkCustomPriceAlerts(env, state, marketMap, alertsSent);

  // 3) Track open positions: TP1 (+ auto Break-Even SL), TP2, SL, and Dynamic Position Coach
  for (const sym of Object.keys(state.myPositions || {})) {
    const pos = state.myPositions[sym];
    const m = marketMap[sym];
    if (!pos || !m || !m.price) continue;

    const p = m.price;
    const pnlPct = ((p - pos.entryPrice) / pos.entryPrice) * 100;

    const openedMs = pos.openedAt ? Date.parse(pos.openedAt) : 0;
    const ivMs = intervalToMs(cfg.interval);
    const rel = (m.recentCandles || []).filter((c) => c.t + ivMs > openedMs);
    const hi = Math.max(p, ...rel.map((c) => c.h));
    const lo = Math.min(p, ...rel.map((c) => c.l));

    if (!pos.tp1Notified && hi >= pos.tp1) {
      pos.tp1Notified = true;
      pos.breakEvenActive = true;
      pos.originalSl = pos.originalSl || pos.sl;
      pos.sl = pos.entryPrice;
      await sendTelegram(
        env,
        `🎯 <b>TP1 হিট! — ${sym.replace('USDT', '/USDT')}</b>\n` +
          `বর্তমান দাম: <b>$${formatSmartPrice(p)}</b> (+${pnlPct.toFixed(2)}%)\n` +
          `✅ এখন ৫০% বিক্রি করে প্রফিট তুলুন। আপনার ট্র্যাকড Stop-Loss অটোমেটিক ব্রেক-ইভেন (<b>$${formatSmartPrice(pos.entryPrice)}</b>)-এ তুলে দেওয়া হয়েছে!`
      );
      alertsSent.push({ symbol: sym, action: 'MY_TP1_HIT', price: p });
    } else if (!pos.tp2Notified && hi >= pos.tp2) {
      pos.tp2Notified = true;
      await sendTelegram(
        env,
        `🚀 <b>TP2 হিট! — ${sym.replace('USDT', '/USDT')}</b>\n` +
          `বর্তমান দাম: <b>$${formatSmartPrice(p)}</b> (+${pnlPct.toFixed(2)}%)\n` +
          `💰 বাকি কয়েনগুলো বিক্রি করে পুরো প্রফিট বুক করতে পারেন!`
      );
      alertsSent.push({ symbol: sym, action: 'MY_TP2_HIT', price: p });
    } else if (!pos.slNotified && lo <= pos.sl) {
      pos.slNotified = true;
      if (!pos.breakEvenActive) {
        state.slCooldownBySymbol = { ...(state.slCooldownBySymbol || {}), [sym]: nowMs };
      }
      await sendTelegram(
        env,
        pos.breakEvenActive
          ? `🛡 <b>ব্রেক-ইভেন SL ছুঁয়েছে — ${sym.replace('USDT', '/USDT')}</b>\n` +
              `বর্তমান দাম: <b>$${formatSmartPrice(p)}</b> (${pnlPct.toFixed(2)}%)\n` +
              `✅ বাকি অংশ এন্ট্রি দামে (<b>$${formatSmartPrice(pos.sl)}</b>) ক্লোজ করে প্রফিট নিরাপদ রাখুন।`
          : `🛑 <b>Stop-Loss সতর্কতা — ${sym.replace('USDT', '/USDT')}</b>\n` +
              `বর্তমান দাম: <b>$${formatSmartPrice(p)}</b> (${pnlPct.toFixed(2)}%)\n` +
              `⚠️ আপনার SL (<b>$${formatSmartPrice(pos.sl)}</b>) ছুঁয়েছে — এক্সিট করুন।`
      );
      alertsSent.push({ symbol: sym, action: pos.breakEvenActive ? 'MY_BE_HIT' : 'MY_SL_HIT', price: p });
    } else if (!pos.slNotified && !pos.tp2Notified) {
      // Dynamic Position Coach: warn early if BTC dumps or momentum flips bearish before SL hits
      const coachCooldownOk = nowMs - (pos.coachWarnedAt || 0) > 45 * 60 * 1000;
      const btcDanger = btcGuard.status === 'DANGER';
      const bearishFlip = m.indicators && m.indicators.emaTrend === 'বেয়ারিশ ↓' && m.indicators.macdTrend === 'নেগেটিভ ↓' && pnlPct < -0.35;
      if (coachCooldownOk && (btcDanger || bearishFlip)) {
        pos.coachWarnedAt = nowMs;
        const why = btcDanger
          ? `BTC হঠাৎ ডাম্প করছে (${btcGuard.label})`
          : `চার্টে EMA 9/21 ও MACD বিয়ারিশ হয়ে গেছে (PnL ${pnlPct.toFixed(2)}%)`;
        await sendTelegram(
          env,
          `🧠 <b>AI পজিশন কোচ সতর্কতা — ${sym.replace('USDT', '/USDT')}</b>\n` +
            `কারণ: ${why}\n` +
            `বর্তমান দাম: <b>$${formatSmartPrice(p)}</b> | আপনার SL: <b>$${formatSmartPrice(pos.sl)}</b>\n` +
            `💡 পরামর্শ: ফুল SL হিট হওয়ার আগে SL টাইট করুন অথবা আংশিক এক্সিট ভাবুন।`
        );
        alertsSent.push({ symbol: sym, action: 'COACH_WARN', price: p });
      }
    }
  }

  // 4) Scan BUY/SELL signals with Autonomous Pre-Alert AI Gate + Funding Rate Squeeze Guard
  const weeklyLossBlocked = (state.weeklyPnlUsdt || 0) <= -(cfg.capitalUsdt * 0.05);
  const lossStreakBlocked = (state.consecutiveLosses || 0) >= cfg.maxConsecLoss || weeklyLossBlocked;
  const openKeys = Object.keys(state.myPositions || {});
  const openCount = openKeys.length;
  let openCryptoCount = openKeys.filter((s) => !isBStockSymbol(s)).length;
  let buysSentThisRun = 0;
  let aiChecksUsed = 0;
  let cachedFearGreed = undefined;

  if (!cfg.agentPaused) {
    for (const m of markets) {
      if (!cfg.symbols.includes(m.symbol)) continue;
      if (m.error || !m.signal || m.signal.action === 'HOLD') continue;
      if (m.advice?.blockedByBtc) continue;

      if (!m.signal.action.includes('BUY') && !cfg.sellAlertsAll && !state.myPositions?.[m.symbol]) continue;

      const isBuy = m.signal.action.includes('BUY');
      if (isBuy) {
        if (lossStreakBlocked) continue;
        if (openCount + buysSentThisRun >= cfg.maxOpen) continue;
        // Correlation cap: max 2 simultaneous crypto altcoins (keeps 3rd slot for bStock diversification)
        if (!isBStockSymbol(m.symbol) && openCryptoCount >= 2) continue;
        const slAt = state.slCooldownBySymbol?.[m.symbol];
        if (slAt && nowMs - slAt < cfg.slCooldownMin * 60 * 1000) continue;
        if (state.myPositions?.[m.symbol]) continue;
      }

      const lastSent = state.lastAlertBySymbol[m.symbol];
      if (lastSent && lastSent.action === m.signal.action && nowMs - lastSent.ts < cooldownMs) {
        continue;
      }

      // Free Futures Funding Rate Squeeze Guard (only on candidate BUY alerts)
      let funding = null;
      if (isBuy && aiChecksUsed < 2 && !isBStockSymbol(m.symbol)) {
        funding = await fetchFundingRate(m.symbol);
      }
      if (isBuy && funding && funding.squeezeRisk === 'HIGH_LONG_SQUEEZE' && m.signal.action !== 'STRONG BUY') {
        state.lastAlertBySymbol[m.symbol] = { action: 'FUNDING_BLOCKED', ts: nowMs };
        continue;
      }

      // Autonomous Pre-Alert AI Gate (up to 2 per cron cycle to stay within CF subrequest limits)
      let aiGate = null;
      if (isBuy && cfg.autoAiGate && aiChecksUsed < 2) {
        if (cachedFearGreed === undefined) {
          cachedFearGreed = await fetchFearAndGreed();
        }
        aiChecksUsed++;
        aiGate = await runMultiAiConsensus(env, {
          symbol: m.symbol,
          interval: cfg.interval,
          price: m.price,
          indicators: m.indicators
        }, { state, funding, fearGreed: cachedFearGreed, fastMode: true });

        if (aiGate && aiGate.configured && aiGate.decision === 'NO_TRADE') {
          state.lastAlertBySymbol[m.symbol] = { action: m.signal.action, ts: nowMs };
          state.recentSignals.unshift({
            time: new Date().toISOString(),
            symbol: m.symbol,
            action: 'AI_VETOED',
            grade: '🤖 AI ব্লক (ট্র্যাপ/নিউজ)',
            price: m.price,
            tp1: m.signal.levels?.tp1,
            tp2: m.signal.levels?.tp2,
            sl: m.signal.levels?.sl,
            rr: m.signal.levels?.rr,
            rsi: m.indicators.rsi,
            reason: `AI Veto (${aiGate.agreement})`,
            status: 'VETOED'
          });
          if (state.recentSignals.length > 30) state.recentSignals.pop();
          continue;
        }
      }

      const lv = m.signal.levels;
      const icon = m.signal.action === 'STRONG BUY' ? '🚀' : isBuy ? '🟢' : m.signal.action === 'STRONG SELL' ? '🔻' : '🔴';

      // Per-coin historical win-rate memory note
      const stat = state.signalStats?.[m.symbol];
      let memLine = '';
      if (stat && stat.total >= 2) {
        const wins = (stat.tp1 || 0) + (stat.tp2 || 0);
        const wr = Math.round((wins / stat.total) * 100);
        memLine = `🧠 মেমরি (${m.symbol.replace('USDT', '')}): <b>${wr}% জয়</b> (${wins}/${stat.total})${wr < 45 ? ' ⚠️ সতর্ক থাকুন' : ''}\n`;
      }

      let fundingLine = '';
      if (funding && funding.ratePct !== null) {
        const fTag = funding.squeezeRisk === 'HIGH_LONG_SQUEEZE'
          ? ' ⚠️ হাই লং চাপ'
          : funding.squeezeRisk === 'SHORT_SQUEEZE_TAILWIND'
            ? ' 🔥 শর্ট স্কুইজ সম্ভাবনা'
            : ' স্বাভাবিক';
        fundingLine = `📊 Funding Rate: <b>${funding.ratePct >= 0 ? '+' : ''}${funding.ratePct}%</b> (${fTag})\n`;
      }

      let aiLine = '';
      if (aiGate && aiGate.configured && aiGate.decision !== 'ERROR') {
        const firstProv = Object.values(aiGate.providers || {})[0];
        aiLine = `🤖 AI গেট: <b>${aiGate.decision}</b> (${aiGate.agreement})` +
          (firstProv?.news_bn ? `\n📰 নিউজ: ${escapeHtml(firstProv.news_bn)}` : '') + `\n`;
      }

      const msg =
        `${icon} <b>${m.signal.action} — ${m.symbol.replace('USDT', '/USDT')}</b>\n` +
        `🏅 মান: <b>${m.advice?.grade || m.signal.action}</b>\n` +
        `⏱ টাইমফ্রেম: <b>${cfg.interval}</b> (${m.source})\n` +
        `💰 এন্ট্রি: <b>$${formatSmartPrice(m.price)}</b>\n` +
        (lv
          ? `🎯 TP 1 (+${lv.tp1Pct}%): <b>$${formatSmartPrice(lv.tp1)}</b>\n` +
            `🎯 TP 2 (+${lv.tp2Pct}% | R:R 1:${lv.rr}): <b>$${formatSmartPrice(lv.tp2)}</b>\n` +
            `🛑 ATR Stop-Loss (-${lv.slPct}%): <b>$${formatSmartPrice(lv.sl)}</b>\n`
          : '') +
        aiLine +
        fundingLine +
        memLine +
        `📌 পরামর্শ: ${m.advice?.entryPlan || ''}\n` +
        (m.htf ? `📈 বড় ট্রেন্ড (${m.htf.tf}): <b>${m.htf.trend === 'UP' ? 'আপট্রেন্ড ✅' : m.htf.trend === 'WEAK' ? 'দুর্বল ⚠️' : 'ডাউন ❌'}</b>` + (m.indicators?.adx != null ? ` | ADX: <b>${m.indicators.adx}</b>` : '') + `\n` : '') +
        `🛡 BTC অবস্থা: ${btcGuard.label}\n` +
        `🔗 <a href="https://www.binance.com/en/trade/${m.symbol.replace('USDT', '_USDT')}?type=spot">Binance-এ ট্রেড করুন</a>`;

      const replyMarkup = isBuy && lv ? {
        inline_keyboard: [
          [
            { text: '✅ কিনেছি লগ করো', callback_data: `buy:${m.symbol}` },
            { text: '🤖 AI ডিপ চেক', callback_data: `ai:${m.symbol}` }
          ],
          [
            { text: '❌ ৬০ মি. মিউট', callback_data: `ignore:${m.symbol}` }
          ]
        ]
      } : null;

      if (isBuy && lv) {
        state.pendingSignals[m.symbol] = {
          price: m.price,
          tp1: lv.tp1,
          tp2: lv.tp2,
          sl: lv.sl,
          recommendedUsdt: m.advice?.recommendedUsdt || Number(((cfg.capitalUsdt * cfg.tradePct) / 100).toFixed(2)),
          ts: nowMs
        };
      }

      await sendTelegram(env, msg, replyMarkup);

      state.lastAlertBySymbol[m.symbol] = { action: m.signal.action, ts: nowMs };
      state.signalsToday = (state.signalsToday || 0) + 1;
      state.recentSignals.unshift({
        time: new Date().toISOString(),
        symbol: m.symbol,
        action: m.signal.action,
        grade: m.advice?.grade || m.signal.action,
        price: m.price,
        tp1: lv?.tp1,
        tp2: lv?.tp2,
        sl: lv?.sl,
        rr: lv?.rr,
        rsi: m.indicators.rsi,
        reason: m.signal.reason,
        aiDecision: aiGate?.decision || null,
        status: isBuy ? 'OPEN' : 'INFO',
        tp1Hit: false
      });
      if (state.recentSignals.length > 30) state.recentSignals.pop();
      alertsSent.push({ symbol: m.symbol, action: m.signal.action, price: m.price });
      if (isBuy) { buysSentThisRun++; if (!isBStockSymbol(m.symbol)) openCryptoCount++; }
    }
  }

  // 5) Proactive BD-Time Morning (9 AM) & Night (9 PM) Market Briefing
  await maybeSendDailyBriefing(env, state, cfg, btcGuard, markets, cachedFearGreed);

  await saveState(env, state);
  return {
    scanned: markets.length,
    btcGuard: btcGuard.status,
    alertsSentCount: alertsSent.length,
    alertsSent
  };
}

// ---------------- v11 AGENT HELPERS (FUNDING, SELF-LEARNING, ALERTS, BRIEFING, 2-WAY TELEGRAM) ----------------
function escapeHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function fetchFundingRate(symbol) {
  const base = symbol.replace(/USDT$/i, '').toUpperCase();
  // 1) OKX Public Futures Funding Rate
  try {
    const res = await fetch(`https://www.okx.com/api/v5/public/funding-rate?instId=${base}-USDT-SWAP`, { headers: FETCH_HEADERS });
    if (res.ok) {
      const json = await res.json();
      const row = json?.data?.[0];
      if (row && row.fundingRate !== undefined) {
        const ratePct = Number((parseFloat(row.fundingRate) * 100).toFixed(4));
        return {
          source: 'OKX',
          ratePct,
          squeezeRisk: ratePct >= 0.05 ? 'HIGH_LONG_SQUEEZE' : ratePct <= -0.02 ? 'SHORT_SQUEEZE_TAILWIND' : 'NORMAL'
        };
      }
    }
  } catch {}
  // 2) Gate.io Public Futures Fallback
  try {
    const res = await fetch(`https://api.gateio.ws/api/v4/futures/usdt/contracts/${base}_USDT`, { headers: FETCH_HEADERS });
    if (res.ok) {
      const json = await res.json();
      if (json && json.funding_rate !== undefined) {
        const ratePct = Number((parseFloat(json.funding_rate) * 100).toFixed(4));
        return {
          source: 'Gate.io',
          ratePct,
          squeezeRisk: ratePct >= 0.05 ? 'HIGH_LONG_SQUEEZE' : ratePct <= -0.02 ? 'SHORT_SQUEEZE_TAILWIND' : 'NORMAL'
        };
      }
    }
  } catch {}
  return null;
}

function autoVerifyRecentSignals(state, marketMap, interval, nowMs) {
  const ivMs = intervalToMs(interval);
  const stats = state.signalStats || {};
  const newlyWon = [];
  for (const sig of state.recentSignals || []) {
    if (sig.status !== 'OPEN' || !sig.action?.includes('BUY')) continue;
    const m = marketMap[sig.symbol];
    if (!m || !m.price || !sig.tp1 || !sig.sl) continue;

    const sigMs = Date.parse(sig.time || '');
    if (!Number.isFinite(sigMs)) continue;
    const ageHours = (nowMs - sigMs) / 3600000;
    const rel = (m.recentCandles || []).filter((c) => c.t + ivMs > sigMs);
    const hi = Math.max(m.price, ...rel.map((c) => c.h));
    const lo = Math.min(m.price, ...rel.map((c) => c.l));

    if (!stats[sig.symbol]) stats[sig.symbol] = { tp1: 0, tp2: 0, sl: 0, total: 0 };

    if (sig.tp2 && hi >= sig.tp2) {
      sig.status = 'TP2_WIN';
      stats[sig.symbol].tp2 += 1;
      stats[sig.symbol].total += 1;
      newlyWon.push({ symbol: sig.symbol, status: 'TP2', price: sig.price, hitPrice: sig.tp2 });
    } else if (!sig.tp1Hit && hi >= sig.tp1) {
      sig.tp1Hit = true;
      if (ageHours >= 6) {
        sig.status = 'TP1_WIN';
        stats[sig.symbol].tp1 += 1;
        stats[sig.symbol].total += 1;
        newlyWon.push({ symbol: sig.symbol, status: 'TP1', price: sig.price, hitPrice: sig.tp1 });
      }
    } else if (!sig.tp1Hit && lo <= sig.sl) {
      sig.status = 'SL_LOSS';
      stats[sig.symbol].sl += 1;
      stats[sig.symbol].total += 1;
    } else if (ageHours >= 24) {
      if (sig.tp1Hit) {
        sig.status = 'TP1_WIN';
        stats[sig.symbol].tp1 += 1;
        stats[sig.symbol].total += 1;
      } else {
        sig.status = 'EXPIRED';
      }
    }
  }
  state.signalStats = stats;
  return newlyWon;
}

async function addCustomPriceAlert(env, state, sym, targetPrice) {
  let curPrice = null;
  try {
    const snap = await fetchMarketSnapshot({ interval: '15m', rsiBuy: 35, rsiSell: 68, tp1Pct: 0.8, tp2Pct: 1.6, slPct: 0.6, adxMin: 20, minVolRatio: 0.7 }, sym);
    if (snap && snap.price) curPrice = snap.price;
  } catch {}
  const direction = curPrice !== null && targetPrice < curPrice ? 'below' : 'above';
  const alert = {
    id: `${sym}_${Date.now().toString(36)}`,
    symbol: sym,
    targetPrice,
    direction,
    createdAt: new Date().toISOString()
  };
  state.priceAlerts = [...(state.priceAlerts || []).slice(-14), alert];
  await saveState(env, state);
  return alert;
}

async function checkCustomPriceAlerts(env, state, marketMap, alertsSent) {
  const remaining = [];
  for (const a of state.priceAlerts || []) {
    const m = marketMap[a.symbol];
    const price = m?.price;
    if (!price) {
      remaining.push(a);
      continue;
    }
    const hit = a.direction === 'below' ? price <= a.targetPrice : price >= a.targetPrice;
    if (hit) {
      await sendTelegram(
        env,
        `🔔 <b>কাস্টম প্রাইস অ্যালার্ট — ${a.symbol.replace('USDT', '/USDT')}</b>\n` +
          `টার্গেট: <b>$${formatSmartPrice(a.targetPrice)}</b> (${a.direction === 'below' ? 'নিচে নেমেছে' : 'উপরে উঠেছে'})\n` +
          `বর্তমান দাম: <b>$${formatSmartPrice(price)}</b>`
      );
      alertsSent.push({ symbol: a.symbol, action: 'PRICE_ALERT', price });
    } else {
      remaining.push(a);
    }
  }
  state.priceAlerts = remaining;
}

function getBdBriefingSlot() {
  const bd = new Date(Date.now() + 6 * 3600 * 1000);
  const dateKey = bd.toISOString().slice(0, 10);
  const hr = bd.getUTCHours();
  const min = bd.getUTCMinutes();
  if (hr === 9 && min < 25) return `${dateKey}_AM`;
  if (hr === 21 && min < 25) return `${dateKey}_PM`;
  return null;
}

async function buildBriefingText(state, cfg, btcGuard, markets, fearGreed) {
  const fg = fearGreed || await fetchFearAndGreed();
  const ranked = markets
    .filter((m) => !m.error && cfg.symbols.includes(m.symbol))
    .sort((a, b) => (b.signal?.score || 0) - (a.signal?.score || 0))
    .slice(0, 3);

  const openKeys = Object.keys(state.myPositions || {});
  const statsVals = Object.values(state.signalStats || {});
  const tot = statsVals.reduce((s, x) => s + (x.total || 0), 0);
  const wins = statsVals.reduce((s, x) => s + (x.tp1 || 0) + (x.tp2 || 0), 0);
  const wrStr = tot > 0 ? `${Math.round((wins / tot) * 100)}% (${wins}/${tot})` : 'ডেটা জমছে';

  const topLines = ranked.map((m) =>
    `• <b>${m.symbol.replace('USDT', '')}</b>: $${formatSmartPrice(m.price)} | RSI ${m.indicators?.rsi ?? '--'} | <b>${m.signal?.action || 'HOLD'}</b>`
  ).join('\n');

  return (
    `🌅 <b>CryptoPulse AI মার্কেট ব্রিফিং</b>\n` +
    `🛡 BTC গার্ড: <b>${btcGuard.label}</b> (${btcGuard.price ? '$' + formatSmartPrice(btcGuard.price) : '--'})\n` +
    (fg ? `🧭 Fear &amp; Greed: <b>${fg.value}/100 (${fg.label})</b>\n` : '') +
    `📊 ওপেন পজিশন: <b>${openKeys.length} টি</b> | অটো উইন-রেট: <b>${wrStr}</b>\n\n` +
    `🔥 <b>টপ ৩ কয়েন (${cfg.interval}):</b>\n${topLines || 'কোনো ডেটা নেই'}\n\n` +
    `💬 যেকোনো কয়েন বিশ্লেষণ করতে শুধু নাম লিখুন (যেমন: <code>SOL কেমন আছে?</code>)`
  );
}

async function maybeSendDailyBriefing(env, state, cfg, btcGuard, markets, cachedFearGreed) {
  if (cfg.agentPaused) return;
  const slot = getBdBriefingSlot();
  if (!slot || state.lastBriefingSlot === slot) return;
  const text = await buildBriefingText(state, cfg, btcGuard, markets, cachedFearGreed);
  const sent = await sendTelegram(env, text);
  const pubChan = state.publicConfig?.publicChannelId || env.PUBLIC_CHANNEL_ID || '';
  if (pubChan) {
    await sendTelegram(env, text.replace(/ওপেন পজিশন: <b>\d+ টি<\/b> \| /, ''), null, pubChan);
  }
  if (sent.ok) {
    state.lastBriefingSlot = slot;
  }
}

async function answerCallbackQuery(env, callbackQueryId, text) {
  if (!env.TELEGRAM_BOT_TOKEN || !callbackQueryId) return;
  try {
    await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ callback_query_id: callbackQueryId, text: String(text || '').slice(0, 180) })
    });
  } catch {}
}

async function handleTelegramWebhook(env, update) {
  const allowedChat = String(env.TELEGRAM_CHAT_ID || '').trim();
  const cb = update.callback_query;
  if (cb) {
    const chatId = String(cb.message?.chat?.id || '');
    if (allowedChat && chatId !== allowedChat) return;
    const data = String(cb.data || '');
    const [action, sym] = data.split(':');
    const state = await loadState(env);
    const cfg = getConfig(env, state);

    if (action === 'buy' && sym) {
      const pending = state.pendingSignals?.[sym];
      let entry = pending?.price;
      let tp1 = pending?.tp1;
      let tp2 = pending?.tp2;
      let sl = pending?.sl;
      let costUsdt = pending?.recommendedUsdt || Number(((cfg.capitalUsdt * cfg.tradePct) / 100).toFixed(2));
      if (!entry) {
        const snap = await fetchMarketSnapshot(cfg, sym);
        entry = snap?.price;
        tp1 = snap?.signal?.levels?.tp1 || entry * (1 + cfg.tp1Pct / 100);
        tp2 = snap?.signal?.levels?.tp2 || entry * (1 + cfg.tp2Pct / 100);
        sl = snap?.signal?.levels?.sl || entry * (1 - cfg.slPct / 100);
      }
      if (entry > 0) {
        state.myPositions[sym] = {
          symbol: sym,
          entryPrice: entry,
          costUsdt,
          qty: costUsdt / entry,
          tp1, tp2, sl,
          originalSl: sl,
          breakEvenActive: false,
          tp1Notified: false, tp2Notified: false, slNotified: false,
          openedAt: new Date().toISOString()
        };
        await saveState(env, state);
        await answerCallbackQuery(env, cb.id, `${sym.replace('USDT', '')} পজিশন লগ হয়েছে!`);
        await sendTelegram(env, `✅ <b>${sym.replace('USDT', '/USDT')} ট্র্যাকিং শুরু!</b>\nএন্ট্রি: <b>$${formatSmartPrice(entry)}</b> | সাইজ: <b>$${costUsdt}</b>\nTP1: $${formatSmartPrice(tp1)} | SL: $${formatSmartPrice(sl)}`, null, chatId);
      }
      return;
    }

    if (action === 'ai' && sym) {
      await answerCallbackQuery(env, cb.id, `${sym.replace('USDT', '')} AI বিশ্লেষণ চলছে...`);
      const detail = await fetchCoinFullDetail(sym, cfg.interval);
      const funding = isBStockSymbol(sym) ? null : await fetchFundingRate(sym);
      const ai = await runMultiAiConsensus(env, detail, { state, funding });
      const provLines = Object.entries(ai.providers || {}).slice(0, 4).map(([k, v]) =>
        `• <b>${k.toUpperCase()}</b>: ${v.decision} (${v.score}/100) — ${escapeHtml(v.summary_bn || '')}`
      ).join('\n');
      await sendTelegram(
        env,
        `🤖 <b>AI ডিপ চেক — ${sym.replace('USDT', '/USDT')}</b>\n` +
          `চূড়ান্ত রায়: <b>${ai.decision}</b> (${ai.agreement || '--'})\n` +
          (funding ? `📊 Funding Rate: <b>${funding.ratePct}%</b>\n` : '') +
          `\n${provLines || 'কোনো AI উত্তর পাওয়া যায়নি।'}`,
        null, chatId
      );
      return;
    }

    if (action === 'ignore' && sym) {
      state.lastAlertBySymbol[sym] = { action: 'MUTED', ts: Date.now() + 30 * 60 * 1000 };
      await saveState(env, state);
      await answerCallbackQuery(env, cb.id, `${sym.replace('USDT', '')} ৬০ মিনিটের জন্য মিউট করা হয়েছে।`);
      return;
    }
    return;
  }

  const msg = update.message;
  if (!msg || !msg.text) return;
  const chatId = String(msg.chat?.id || '');
  if (allowedChat && chatId !== allowedChat) return;

  const text = msg.text.trim();
  const state = await loadState(env);
  const cfg = getConfig(env, state);

  if (text === '/start' || text === '/help') {
    await sendTelegram(
      env,
      `🤖 <b>CryptoPulse AI Agent v11 কমান্ডসমূহ:</b>\n` +
        `• <code>/brief</code> — লাইভ মার্কেট ব্রিফিং\n` +
        `• <code>/scan</code> — এখনই সব কয়েন স্ক্যান করুন\n` +
        `• <code>/my</code> — আপনার ওপেন পজিশন ও লাভ/লস\n` +
        `• <code>/stats</code> — অটো সিগন্যাল উইন-রেট মেমরি\n` +
        `• <code>/alert BTC 95000</code> — কাস্টম প্রাইস অ্যালার্ট\n` +
        `• <code>/alerts</code> — চালু প্রাইস অ্যালার্ট তালিকা\n` +
        `• <code>/pause</code> বা <code>/resume</code> — অ্যালার্ট চালু/বন্ধ\n\n` +
        `💬 <b>অথবা সরাসরি প্রশ্ন করুন:</b> যেমন <i>"SOL এখন কেনা যাবে?"</i> বা <i>"ETH analysis"</i>`,
      null, chatId
    );
    return;
  }

  if (text === '/pause' || text === '/resume') {
    state.agentPaused = text === '/pause';
    await saveState(env, state);
    await sendTelegram(env, state.agentPaused ? '⏸ অটো BUY অ্যালার্ট পজ করা হয়েছে। চালু করতে <code>/resume</code> লিখুন।' : '▶️ অটো BUY অ্যালার্ট আবার চালু হয়েছে!', null, chatId);
    return;
  }

  if (text === '/my') {
    const keys = Object.keys(state.myPositions || {});
    if (keys.length === 0) {
      await sendTelegram(env, '📭 এখন কোনো ওপেন পজিশন ট্র্যাক করা হচ্ছে না।', null, chatId);
      return;
    }
    const { markets } = await scanAllMarketsWithBtcGuard(cfg, state);
    const map = Object.fromEntries(markets.map((m) => [m.symbol, m]));
    const lines = keys.map((sym) => {
      const p = state.myPositions[sym];
      const cur = map[sym]?.price ?? p.entryPrice;
      const pct = (((cur - p.entryPrice) / p.entryPrice) * 100).toFixed(2);
      return `• <b>${sym.replace('USDT', '')}</b>: এন্ট্রি $${formatSmartPrice(p.entryPrice)} → এখন <b>$${formatSmartPrice(cur)}</b> (${Number(pct) >= 0 ? '+' : ''}${pct}%)${p.breakEvenActive ? ' 🛡BE' : ''}`;
    });
    await sendTelegram(env, `💼 <b>আপনার ওপেন পজিশন (${keys.length} টি):</b>\n${lines.join('\n')}`, null, chatId);
    return;
  }

  if (text === '/stats') {
    const entries = Object.entries(state.signalStats || {}).filter(([, v]) => (v.total || 0) > 0);
    if (entries.length === 0) {
      await sendTelegram(env, '📊 এখনো অটো-ভেরিফাইড সিগন্যাল ডেটা জমেনি। নতুন BUY সিগন্যাল এলেই অটো হিসাব শুরু হবে।', null, chatId);
      return;
    }
    const lines = entries.map(([sym, v]) => {
      const w = (v.tp1 || 0) + (v.tp2 || 0);
      const wr = Math.round((w / v.total) * 100);
      return `• <b>${sym.replace('USDT', '')}</b>: ${wr}% জয় (TP1:${v.tp1} TP2:${v.tp2} SL:${v.sl})`;
    });
    await sendTelegram(env, `🧠 <b>AI মেমরি — সিগন্যাল উইন-রেট:</b>\n${lines.join('\n')}`, null, chatId);
    return;
  }

  if (text === '/alerts' || text === '/clearalerts') {
    if (text === '/clearalerts') {
      state.priceAlerts = [];
      await saveState(env, state);
      await sendTelegram(env, '🗑 সব কাস্টম প্রাইস অ্যালার্ট মুছে ফেলা হয়েছে।', null, chatId);
      return;
    }
    const list = state.priceAlerts || [];
    if (list.length === 0) {
      await sendTelegram(env, '🔔 কোনো কাস্টম প্রাইস অ্যালার্ট সেট নেই। উদাহরণ: <code>/alert BTC 95000</code>', null, chatId);
      return;
    }
    const lines = list.map((a) => `• <b>${a.symbol.replace('USDT', '')}</b> ${a.direction === 'below' ? '≤' : '≥'} <b>$${formatSmartPrice(a.targetPrice)}</b>`);
    await sendTelegram(env, `🔔 <b>চালু প্রাইস অ্যালার্ট:</b>\n${lines.join('\n')}\n\nসব মুছতে: <code>/clearalerts</code>`, null, chatId);
    return;
  }

  if (text.toLowerCase().startsWith('/alert ')) {
    const parts = text.split(/\s+/);
    const rawSym = String(parts[1] || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const target = parseFloat(parts[2]);
    if (!rawSym || !Number.isFinite(target) || target <= 0) {
      await sendTelegram(env, '⚠️ সঠিক ফরম্যাট: <code>/alert SOL 180</code>', null, chatId);
      return;
    }
    const sym = rawSym.endsWith('USDT') ? rawSym : rawSym + 'USDT';
    const a = await addCustomPriceAlert(env, state, sym, target);
    await sendTelegram(env, `🔔 অ্যালার্ট সেট হয়েছে: <b>${sym.replace('USDT', '/USDT')}</b> ${a.direction === 'below' ? 'নিচে' : 'উপরে'} <b>$${formatSmartPrice(target)}</b> হলে জানাবো।`, null, chatId);
    return;
  }

  if (text === '/scan') {
    const res = await runSignalScan(env);
    await sendTelegram(env, `✅ স্ক্যান সম্পন্ন! (${res.scanned} কয়েন, BTC: ${res.btcGuard}, নতুন অ্যালার্ট: ${res.alertsSentCount} টি)`, null, chatId);
    return;
  }

  if (text === '/brief') {
    const { btcGuard, markets } = await scanAllMarketsWithBtcGuard(cfg, state);
    const brief = await buildBriefingText(state, cfg, btcGuard, markets, null);
    await sendTelegram(env, brief, null, chatId);
    return;
  }

  // Natural-language AI coin analysis chat
  const upper = text.toUpperCase();
  const knownMatch = (cfg.symbols || DEFAULT_SYMBOLS).find((s) => upper.includes(s.replace('USDT', '')));
  const tokenMatch = upper.match(/\b([A-Z]{2,8})(?:USDT)?\b/);
  const ignoreWords = new Set(['BUY', 'SELL', 'HOLD', 'AI', 'BOT', 'THE', 'HOW', 'NOW', 'FOR', 'PRICE', 'NEWS', 'CHECK', 'MARKET']);
  let targetSym = knownMatch || (tokenMatch && !ignoreWords.has(tokenMatch[1]) ? tokenMatch[1] + 'USDT' : 'BTCUSDT');

  const detail = await fetchCoinFullDetail(targetSym, cfg.interval);
  const funding = isBStockSymbol(targetSym) ? null : await fetchFundingRate(targetSym);
  const ai = await runMultiAiConsensus(env, detail, { state, funding, fastMode: true });
  const firstProv = Object.values(ai.providers || {})[0];
  await sendTelegram(
    env,
    `🤖 <b>AI বিশ্লেষণ — ${targetSym.replace('USDT', '/USDT')}</b>\n` +
      `💰 দাম: <b>$${formatSmartPrice(detail.price)}</b> | RSI: <b>${detail.indicators?.rsi ?? '--'}</b>\n` +
      (funding ? `📊 Funding: <b>${funding.ratePct}%</b>\n` : '') +
      `🎯 AI রায়: <b>${ai.decision}</b> (${ai.agreement || '--'})\n` +
      (firstProv?.summary_bn ? `\n📝 ${escapeHtml(firstProv.summary_bn)}` : '') +
      (firstProv?.news_bn ? `\n📰 ${escapeHtml(firstProv.news_bn)}` : ''),
    null, chatId
  );
}

async function fetchMarketSnapshot(cfg, symbol) {
  const { source, candles: rawCandles } = await fetchFullOhlcvWithFallback(symbol, cfg.interval, 100);
  // শেষ ক্যান্ডেল এখনো চলমান — ইন্ডিকেটর/সিগন্যাল শুধু ক্লোজড ক্যান্ডেল দিয়ে (repaint বন্ধ)
  const candles = rawCandles.slice(0, -1);
  const liveCandle = rawCandles[rawCandles.length - 1];
  const closes = candles.map((x) => x.c);
  const volumes = candles.map((x) => x.v);
  const idx = closes.length - 1;
  const lastClose = closes[idx];
  const price = liveCandle.c; // লাইভ দাম (এন্ট্রি/TP/SL লেভেলের জন্য)
  const prev3 = closes[Math.max(0, idx - 2)] || price;
  const change3Pct = prev3 > 0 ? ((price - prev3) / prev3) * 100 : 0;

  const ema9Arr = calcEMA(closes, 9);
  const ema21Arr = calcEMA(closes, 21);
  const rsiArr = calcRSI(closes, 14);
  const atrArr = calcATR(candles, 14);
  const adxArr = calcADX(candles, 14);
  const bb = calcBollinger(closes, 20, 2);
  const macd = calcMACD(closes);

  const ema9 = ema9Arr[idx];
  const ema21 = ema21Arr[idx];
  const prevEma9 = ema9Arr[idx - 1];
  const prevEma21 = ema21Arr[idx - 1];
  const rsi = rsiArr[idx];
  const atr = atrArr[idx];
  const bbLow = bb.lower[idx];
  const bbUp = bb.upper[idx];
  const macdHist = macd.hist[idx];
  const prevMacdHist = macd.hist[idx - 1];
  const adx = adxArr[idx];

  const avgVol = volumes.slice(Math.max(0, idx - 20), idx).reduce((a, b) => a + b, 0) / 20 || 1;
  const volRatio = volumes[idx] / avgVol;

  const emaTrend = ema9 != null && ema21 != null ? (ema9 >= ema21 ? 'বুলিশ ↑' : 'বেয়ারিশ ↓') : '--';
  const macdTrend = macdHist != null ? (macdHist >= 0 ? 'পজিটিভ ↑' : 'নেগেটিভ ↓') : '--';
  const atrPct = atr && price > 0 ? (atr / price) * 100 : null;

  let buyScore = 0;
  let sellScore = 0;
  const buyReasons = [];
  const sellReasons = [];

  // RSI + Bollinger একই ধরনের সিগন্যাল ("দাম অনেক নেমেছে/উঠেছে") — তাই একসাথে সর্বোচ্চ +২ (ডাবল গণনা বন্ধ)
  let rsiBuyPts = 0, rsiSellPts = 0, bbBuyPts = 0, bbSellPts = 0;
  if (rsi != null) {
    if (rsi <= cfg.rsiBuy) rsiBuyPts = 2;
    else if (rsi <= cfg.rsiBuy + 5) rsiBuyPts = 1;
    if (rsi >= cfg.rsiSell) rsiSellPts = 2;
    else if (rsi >= cfg.rsiSell - 5) rsiSellPts = 1;
  }
  if (bbLow != null && lastClose <= bbLow * 1.0015) bbBuyPts = 2;
  if (bbUp != null && lastClose >= bbUp * 0.9985) bbSellPts = 2;

  const buyGroup = Math.max(rsiBuyPts, bbBuyPts);
  const sellGroup = Math.max(rsiSellPts, bbSellPts);
  if (buyGroup > 0) {
    buyScore += buyGroup;
    if (rsiBuyPts > 0) buyReasons.push(`RSI ${rsi.toFixed(1)} ${rsiBuyPts === 2 ? 'ওভারসোল্ড' : 'লো জোন'}`);
    if (bbBuyPts > 0) buyReasons.push('BB লোয়ার ব্যান্ড বাউন্স');
  }
  if (sellGroup > 0) {
    sellScore += sellGroup;
    if (rsiSellPts > 0) sellReasons.push(`RSI ${rsi.toFixed(1)} ${rsiSellPts === 2 ? 'ওভারবট' : 'হাই জোন'}`);
    if (bbSellPts > 0) sellReasons.push('BB আপার ব্যান্ড টাচ');
  }

  // ADX ফিল্টার: ট্রেন্ড দুর্বল (সাইডওয়ে) হলে EMA ক্রস অবিশ্বাসযোগ্য — স্কোর দেওয়া হবে না
  const trendingEnough = adx == null || adx >= cfg.adxMin;

  if (trendingEnough && prevEma9 != null && prevEma21 != null && prevEma9 <= prevEma21 && ema9 > ema21) {
    buyScore += 2;
    buyReasons.push('EMA 9/21 বুলিশ ক্রস');
  }
  if (trendingEnough && prevEma9 != null && prevEma21 != null && prevEma9 >= prevEma21 && ema9 < ema21) {
    sellScore += 2;
    sellReasons.push('EMA 9/21 বেয়ারিশ ক্রস');
  }

  if (macdHist != null && prevMacdHist != null) {
    if (prevMacdHist < 0 && macdHist > prevMacdHist) {
      buyScore += 1;
      buyReasons.push('MACD মোমেন্টাম ঘুরছে');
    }
    if (prevMacdHist > 0 && macdHist < prevMacdHist) {
      sellScore += 1;
      sellReasons.push('MACD মোমেন্টাম দুর্বল');
    }
  }

  if (volRatio >= 1.5 && buyScore > 0) {
    buyScore += 1;
    buyReasons.push(`ভলিউম স্পাইক (${volRatio.toFixed(1)}x)`);
  }
  if (volRatio >= 1.5 && sellScore > 0) {
    sellScore += 1;
    sellReasons.push(`ভলিউম স্পাইক (${volRatio.toFixed(1)}x)`);
  }

  // --- v11.2 Pro Signal Engine: Candle Structure, S/R, ADX Pullback, RSI Divergence ---
  const lastC = candles[idx];
  const cBody = Math.abs(lastC.c - lastC.o);
  const cRange = Math.max(lastC.h - lastC.l, 1e-12);
  const cLowerWick = Math.min(lastC.o, lastC.c) - lastC.l;
  const isGreenCandle = lastC.c > lastC.o;
  const isRejectionPinBar = cLowerWick >= cBody * 1.5 && (lastC.c - lastC.l) / cRange >= 0.55;
  const hasBullishCandle = isGreenCandle || isRejectionPinBar;

  // Support & Resistance (last 40 closed candles excluding last 2)
  const srSlice = candles.slice(Math.max(0, idx - 42), Math.max(1, idx - 2));
  const swingHigh = srSlice.length > 0 ? Math.max(...srSlice.map((c) => c.h)) : null;
  const swingLow = srSlice.length > 0 ? Math.min(...srSlice.map((c) => c.l)) : null;
  const distToResPct = swingHigh && price > 0 ? ((swingHigh - price) / price) * 100 : null;
  const distToSupPct = swingLow && price > 0 ? ((price - swingLow) / price) * 100 : null;

  // 1) Support Zone Bounce (+1)
  if (distToSupPct != null && distToSupPct >= -0.3 && distToSupPct <= 1.2 && hasBullishCandle) {
    buyScore += 1;
    buyReasons.push('সাপোর্ট জোন বাউন্স');
  }

  // 2) Market Regime: ADX Trending Pullback to EMA 21 (+2)
  const regime = adx != null && adx >= 25 ? 'ট্রেন্ডিং' : adx != null && adx < 20 ? 'সাইডওয়ে' : 'স্বাভাবিক';
  if (
    adx != null && adx >= 25 &&
    ema9 != null && ema21 != null && ema9 > ema21 &&
    lastC.l <= ema21 * 1.003 && lastClose >= ema21 * 0.998 &&
    rsi != null && rsi >= 40 && rsi <= 58 && hasBullishCandle
  ) {
    buyScore += 2;
    buyReasons.push('ট্রেন্ড পুলব্যাক (EMA21 বাউন্স)');
  }

  // 3) RSI Bullish & Bearish Divergence (last 25 closed candles)
  let bullishDiv = false;
  let bearishDiv = false;
  if (idx >= 25) {
    let w1LowIdx = idx - 24, w2LowIdx = idx - 10;
    let w1HighIdx = idx - 24, w2HighIdx = idx - 10;
    for (let k = idx - 24; k <= idx - 11; k++) {
      if (closes[k] < closes[w1LowIdx]) w1LowIdx = k;
      if (closes[k] > closes[w1HighIdx]) w1HighIdx = k;
    }
    for (let k = idx - 10; k <= idx; k++) {
      if (closes[k] < closes[w2LowIdx]) w2LowIdx = k;
      if (closes[k] > closes[w2HighIdx]) w2HighIdx = k;
    }
    if (
      rsiArr[w1LowIdx] != null && rsiArr[w2LowIdx] != null &&
      closes[w2LowIdx] < closes[w1LowIdx] * 0.997 &&
      rsiArr[w2LowIdx] > rsiArr[w1LowIdx] + 2.5 &&
      rsiArr[w2LowIdx] < 45
    ) {
      bullishDiv = true;
      buyScore += 2;
      buyReasons.push('RSI বুলিশ ডাইভারজেন্স 🔥');
    }
    if (
      rsiArr[w1HighIdx] != null && rsiArr[w2HighIdx] != null &&
      closes[w2HighIdx] > closes[w1HighIdx] * 1.003 &&
      rsiArr[w2HighIdx] < rsiArr[w1HighIdx] - 2.5 &&
      rsiArr[w2HighIdx] > 55
    ) {
      bearishDiv = true;
      sellScore += 2;
      sellReasons.push('RSI বিয়ারিশ ডাইভারজেন্স ⚠️');
    }
  }

  // 24h (or available window) pump-chase check
  const bars24h = Math.min(idx, Math.max(1, Math.round((24 * 3600000) / intervalToMs(cfg.interval))));
  const base24h = closes[idx - bars24h] || price;
  const change24hPct = base24h > 0 ? ((price - base24h) / base24h) * 100 : 0;

  let volBlocked = false;
  let candleBlocked = false;
  let resBlocked = false;
  let pumpBlocked = false;
  let action = 'HOLD';
  let reason = 'অপেক্ষায় আছে';

  if (buyScore >= 4 && buyScore > sellScore) {
    action = 'STRONG BUY';
    reason = buyReasons.join(' + ');
  } else if (buyScore >= 3 && buyScore > sellScore) {
    action = 'BUY';
    reason = buyReasons.join(' + ');
  } else if (sellScore >= 4 && sellScore > buyScore) {
    action = 'STRONG SELL';
    reason = sellReasons.join(' + ');
  } else if (sellScore >= 3 && sellScore > buyScore) {
    action = 'SELL';
    reason = sellReasons.join(' + ');
  }

  // ভলিউম গেট: ভলিউম গড়ের তুলনায় খুব কম হলে সিগন্যাল বাতিল (ফাঁকা বাজারের ফেক মুভ)
  if (action !== 'HOLD' && volRatio < cfg.minVolRatio) {
    reason = `ভলিউম খুব কম (${volRatio.toFixed(2)}x) — সিগন্যাল বাতিল`;
    action = 'HOLD';
    volBlocked = true;
  }

  // v11.2 গেট ১: বুলিশ ক্যান্ডেল কনফার্মেশন (পড়ন্ত লাল ক্যান্ডেলে BUY ব্লক)
  if (action.includes('BUY') && !hasBullishCandle) {
    reason = 'শেষ ক্যান্ডেল লাল (Falling Knife) — সবুজ/উইক কনফার্মেশনের অপেক্ষা';
    action = 'HOLD';
    candleBlocked = true;
  }

  // v11.2 গেট ২: রেজিস্ট্যান্সের ঠিক নিচে (<0.85%) BUY ব্লক
  if (action.includes('BUY') && distToResPct != null && distToResPct > 0 && distToResPct < 0.85) {
    reason = `রেজিস্ট্যান্সের ($${formatSmartPrice(swingHigh)}) খুব কাছে (${distToResPct.toFixed(2)}%) — BUY বাতিল`;
    action = 'HOLD';
    resBlocked = true;
  }

  // v11.2 গেট ৩: >+15% পাম্প-চেজ ব্লক (টপ-এ আটকে যাওয়া রোধ)
  if (action.includes('BUY') && change24hPct >= 15) {
    reason = `ইতিমধ্যে +${change24hPct.toFixed(1)}% পাম্প করেছে — টপ-এ BUY বাতিল`;
    action = 'HOLD';
    pumpBlocked = true;
  }

  // ATR-aware dynamic SL (BTC/ETH max 2.2%, volatile altcoins max 3.5%) and >= 2.0 Risk/Reward TP2
  const maxSlCap = (symbol === 'BTCUSDT' || symbol === 'ETHUSDT') ? 2.2 : 3.5;
  const dynSlPct = atrPct != null ? Math.min(maxSlCap, Math.max(cfg.slPct, atrPct * 1.4)) : cfg.slPct;
  const dynTp1Pct = Math.max(cfg.tp1Pct, dynSlPct * 1.15);
  const dynTp2Pct = Math.max(cfg.tp2Pct, dynSlPct * 2.1); // Enforces R:R >= 2.0
  const rr = Number((dynTp2Pct / dynSlPct).toFixed(1));

  const isBuy = action.includes('BUY');
  const levels = action === 'HOLD'
    ? null
    : {
        tp1: isBuy ? price * (1 + dynTp1Pct / 100) : price * (1 - dynTp1Pct / 100),
        tp2: isBuy ? price * (1 + dynTp2Pct / 100) : price * (1 - dynTp2Pct / 100),
        sl: isBuy ? price * (1 - dynSlPct / 100) : price * (1 + dynSlPct / 100),
        tp1Pct: Number(dynTp1Pct.toFixed(2)),
        tp2Pct: Number(dynTp2Pct.toFixed(2)),
        slPct: Number(dynSlPct.toFixed(2)),
        rr
      };

  return {
    symbol,
    isBStock: isBStockSymbol(symbol),
    bStockName: BSTOCK_MAP[symbol]?.name || null,
    source,
    price,
    change3Pct,
    change24hPct: Number(change24hPct.toFixed(2)),
    indicators: {
      rsi: rsi != null ? Number(rsi.toFixed(2)) : null,
      emaTrend,
      macdTrend,
      atrPct: atrPct != null ? Number(atrPct.toFixed(2)) : null,
      adx: adx != null ? Number(adx.toFixed(1)) : null,
      regime,
      volRatio: Number(volRatio.toFixed(2)),
      swingHigh,
      swingLow,
      bullishDiv,
      bearishDiv
    },
    spark: closes.slice(-16).map((v) => Number(v.toPrecision(6))),
    recentCandles: rawCandles.slice(-4).map((c) => ({ t: c.t, h: c.h, l: c.l })),
    signal: { action, buyScore, sellScore, reason, levels, volBlocked, candleBlocked, resBlocked, pumpBlocked }
  };
}

function calcEMA(values, period) {
  const out = new Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let prev = sum / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

function calcRSI(values, period = 14) {
  const out = new Array(values.length).fill(null);
  if (values.length <= period) return out;
  let gains = 0, losses = 0;
  for (let i = 1; i <= period; i++) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  for (let i = period + 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1];
    avgGain = (avgGain * (period - 1) + (diff > 0 ? diff : 0)) / period;
    avgLoss = (avgLoss * (period - 1) + (diff < 0 ? -diff : 0)) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

function calcATR(candles, period = 14) {
  const out = new Array(candles.length).fill(null);
  if (candles.length <= period) return out;
  const tr = [0];
  for (let i = 1; i < candles.length; i++) {
    const h = candles[i].h, l = candles[i].l, pc = candles[i - 1].c;
    tr.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)));
  }
  let sum = 0;
  for (let i = 1; i <= period; i++) sum += tr[i];
  let atr = sum / period;
  out[period] = atr;
  for (let i = period + 1; i < candles.length; i++) {
    atr = (atr * (period - 1) + tr[i]) / period;
    out[i] = atr;
  }
  return out;
}

function calcADX(candles, period = 14) {
  const n = candles.length;
  const out = new Array(n).fill(null);
  if (n < period * 2 + 1) return out;
  const tr = [], pdm = [], mdm = [];
  for (let i = 1; i < n; i++) {
    const up = candles[i].h - candles[i - 1].h;
    const dn = candles[i - 1].l - candles[i].l;
    pdm.push(up > dn && up > 0 ? up : 0);
    mdm.push(dn > up && dn > 0 ? dn : 0);
    const pc = candles[i - 1].c;
    tr.push(Math.max(candles[i].h - candles[i].l, Math.abs(candles[i].h - pc), Math.abs(candles[i].l - pc)));
  }
  let str = 0, sp = 0, sm = 0;
  for (let j = 0; j < period; j++) { str += tr[j]; sp += pdm[j]; sm += mdm[j]; }
  const dx = [];
  for (let j = period - 1; j < tr.length; j++) {
    if (j > period - 1) {
      str = str - str / period + tr[j];
      sp = sp - sp / period + pdm[j];
      sm = sm - sm / period + mdm[j];
    }
    const pdi = str === 0 ? 0 : (100 * sp) / str;
    const mdi = str === 0 ? 0 : (100 * sm) / str;
    const sum = pdi + mdi;
    dx.push(sum === 0 ? 0 : (100 * Math.abs(pdi - mdi)) / sum);
  }
  if (dx.length < period) return out;
  let adx = dx.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period * 2 - 1] = adx;
  for (let m = period; m < dx.length; m++) {
    adx = (adx * (period - 1) + dx[m]) / period;
    out[period + m] = adx;
  }
  return out;
}

function intervalToMs(interval) {
  const map = { '5m': 5 * 60e3, '15m': 15 * 60e3, '1h': 60 * 60e3, '4h': 4 * 60 * 60e3, '1d': 24 * 60 * 60e3 };
  return map[interval] || 15 * 60e3;
}

function calcBollinger(values, period = 20, mult = 2) {
  const upper = new Array(values.length).fill(null);
  const lower = new Array(values.length).fill(null);
  for (let i = period - 1; i < values.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += values[j];
    const mean = sum / period;
    let sq = 0;
    for (let j = i - period + 1; j <= i; j++) sq += (values[j] - mean) ** 2;
    const std = Math.sqrt(sq / period);
    upper[i] = mean + mult * std;
    lower[i] = mean - mult * std;
  }
  return { upper, lower };
}

function calcMACD(values) {
  const ema12 = calcEMA(values, 12);
  const ema26 = calcEMA(values, 26);
  const macdLine = values.map((_, i) =>
    ema12[i] != null && ema26[i] != null ? ema12[i] - ema26[i] : null
  );
  const validMacd = macdLine.filter((v) => v != null);
  const sigShort = calcEMA(validMacd, 9);
  const hist = new Array(values.length).fill(null);
  let vi = 0;
  for (let i = 0; i < values.length; i++) {
    if (macdLine[i] != null) {
      if (sigShort[vi] != null) hist[i] = macdLine[i] - sigShort[vi];
      vi++;
    }
  }
  return { hist };
}

function formatSmartPrice(p) {
  if (p == null || isNaN(p)) return '--';
  if (p >= 100) return p.toFixed(2);
  if (p >= 1) return p.toFixed(4);
  if (p >= 0.01) return p.toFixed(5);
  return p.toFixed(8);
}

function formatQty(q) {
  if (!Number.isFinite(q) || q <= 0) return '0';
  if (q >= 100) return q.toFixed(1);
  if (q >= 1) return q.toFixed(3);
  return q.toFixed(5);
}

// ---------------- TELEGRAM ALERTS ----------------
async function sendTelegram(env, htmlText, replyMarkup = null, chatIdOverride = null) {
  const targetChatId = chatIdOverride || env.TELEGRAM_CHAT_ID;
  if (!env.TELEGRAM_BOT_TOKEN || !targetChatId) {
    return { ok: false, error: 'Missing Telegram credentials' };
  }
  try {
    const bodyObj = {
      chat_id: targetChatId,
      text: htmlText,
      parse_mode: 'HTML',
      disable_web_page_preview: true
    };
    if (replyMarkup) bodyObj.reply_markup = replyMarkup;
    const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyObj)
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.description || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
}

function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj, null, 2), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  });
}

// ---------------- MOBILE BANGLA v9 DASHBOARD HTML ----------------
function renderDashboardHtml() {
  return `<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>CryptoPulse AI — Free Crypto &amp; bStocks Screener</title>
  <link rel="manifest" href="/manifest.json" />
  <meta name="theme-color" content="#0f172a" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="description" content="Free live Crypto &amp; 41+ Binance bStocks AI Market Screener, Verified Signal Scoreboard, and Risk Calculator." />
  <meta property="og:title" content="CryptoPulse AI — Free Crypto &amp; bStocks Screener" />
  <meta property="og:description" content="Live Crypto + 41+ Binance bStocks Screener, Heatmap, Verified Signal Scoreboard &amp; Risk Calculator." />
  <meta property="og:type" content="website" />
  <meta name="twitter:card" content="summary" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans Bengali", Roboto, sans-serif;
      background: #0b1120;
      color: #e2e8f0;
      padding: 14px;
      max-width: 580px;
      margin: 0 auto;
      line-height: 1.45;
    }
    .card {
      background: #111a2e;
      border: 1px solid #1e293b;
      border-radius: 16px;
      padding: 14px;
      margin-bottom: 12px;
    }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .wrap { flex-wrap: wrap; }
    .title { font-size: 18px; font-weight: 700; color: #fff; }
    .sub { font-size: 12px; color: #94a3b8; }
    .badge {
      display: inline-flex; align-items: center; gap: 4px;
      font-size: 11px; font-weight: 700; padding: 3px 8px;
      border-radius: 999px; border: 1px solid transparent;
    }
    .b-green { background: rgba(16,185,129,0.18); color: #34d399; border-color: rgba(16,185,129,0.4); }
    .b-amber { background: rgba(245,158,11,0.18); color: #fbbf24; border-color: rgba(245,158,11,0.4); }
    .b-red   { background: rgba(244,63,94,0.18); color: #fb7185; border-color: rgba(244,63,94,0.4); }
    .b-sky   { background: rgba(14,165,233,0.18); color: #38bdf8; border-color: rgba(14,165,233,0.4); }
    .b-slate { background: #1e293b; color: #cbd5e1; border-color: #334155; }
    .banner {
      border-radius: 12px; padding: 11px 12px; font-size: 12px; margin-bottom: 12px;
      border: 1px solid #334155;
    }
    .banner.safe { background: rgba(16,185,129,0.12); border-color: rgba(16,185,129,0.4); color: #a7f3d0; }
    .banner.caution { background: rgba(245,158,11,0.12); border-color: rgba(245,158,11,0.4); color: #fde68a; }
    .banner.danger { background: rgba(244,63,94,0.16); border-color: rgba(244,63,94,0.5); color: #fecdd3; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .grid-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; }
    .sig-card {
      background: #0b1324; border: 1px solid #1e293b; border-radius: 12px;
      padding: 12px; margin-bottom: 10px;
    }
    .sig-card.buy { border-color: rgba(16,185,129,0.45); }
    .sig-card.sell { border-color: rgba(244,63,94,0.45); }
    .sig-card.blocked { border-color: rgba(245,158,11,0.5); opacity: 0.92; }
    .copy-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-top: 8px; }
    .copy-pill {
      background: #111a2e; border: 1px solid #334155; border-radius: 8px;
      padding: 6px 8px; font-size: 11px; color: #e2e8f0; cursor: pointer;
      display: flex; justify-content: space-between; align-items: center;
    }
    .advice-box {
      background: #111a2e; border-radius: 9px; padding: 8px 10px; margin-top: 8px;
      font-size: 11.5px; color: #cbd5e1; border-left: 3px solid #10b981;
    }
    .advice-box.warn { border-left-color: #f59e0b; }
    .advice-box.danger { border-left-color: #f43f5e; }
    .bar-bg { width: 100%; height: 7px; background: #1e293b; border-radius: 999px; overflow: hidden; margin: 7px 0; }
    .bar-fill { height: 100%; background: linear-gradient(90deg, #f43f5e, #fbbf24, #10b981); }
    .coin-row {
      display: flex; align-items: center; justify-content: space-between;
      padding: 9px 4px; border-bottom: 1px solid #1e293b; font-size: 12px; cursor: pointer;
    }
    .coin-row:hover { background: rgba(30,41,59,0.35); border-radius: 8px; }
    .coin-row:last-child { border-bottom: none; }
    .green { color: #34d399; }
    .red { color: #fb7185; }
    .chip-wrap { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
    .chip {
      padding: 5px 10px; border-radius: 999px; font-size: 11px; font-weight: 600;
      border: 1px solid #10b981; background: rgba(16,185,129,0.2); color: #34d399; cursor: pointer;
    }
    .search-list {
      max-height: 210px; overflow-y: auto; border: 1px solid #1e293b;
      border-radius: 10px; background: #0b1324; margin-top: 6px; display: none;
    }
    .search-item {
      display: flex; justify-content: space-between; align-items: center;
      padding: 8px 10px; border-bottom: 1px solid #1e293b; font-size: 12px; cursor: pointer;
    }
    .search-item:last-child { border-bottom: none; }
    .tf-btn {
      flex: 1; padding: 7px; border-radius: 9px; font-size: 12px; font-weight: 700;
      border: 1px solid #334155; background: #0b1324; color: #94a3b8; cursor: pointer;
    }
    .tf-btn.active { background: #0ea5e9; color: #082f49; border-color: #38bdf8; }
    .btn {
      border: none; border-radius: 10px; padding: 9px 11px; font-size: 12.5px; font-weight: 600;
      cursor: pointer; width: 100%; text-align: center; text-decoration: none; display: inline-block;
    }
    .btn-primary { background: #10b981; color: #052e16; }
    .btn-blue { background: #0ea5e9; color: #082f49; }
    .btn-amber { background: #f59e0b; color: #451a03; }
    .btn-dark { background: #1e293b; color: #e2e8f0; border: 1px solid #334155; }
    input {
      width: 100%; background: #0b1324; border: 1px solid #334155; color: #fff;
      border-radius: 10px; padding: 10px 12px; font-size: 13px; margin-bottom: 10px;
    }
    .modal-backdrop {
      position: fixed; inset: 0; background: rgba(2,6,23,0.85); z-index: 90;
      display: none; align-items: flex-end; justify-content: center; padding: 10px;
    }
    .modal-sheet {
      background: #111a2e; border: 1px solid #334155; border-radius: 18px;
      width: 100%; max-width: 560px; max-height: 92vh; overflow-y: auto; padding: 14px;
    }
    .stat-mini {
      background: #0b1324; border: 1px solid #1e293b; border-radius: 10px; padding: 8px;
    }
    canvas#candle-canvas {
      width: 100%; height: 220px; background: #0b1324; border: 1px solid #1e293b;
      border-radius: 12px; display: block; margin: 10px 0;
    }
    #toast {
      position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%);
      background: #0f172a; border: 1px solid #334155; color: #fff;
      padding: 10px 16px; border-radius: 12px; font-size: 12px; font-weight: 600;
      display: none; z-index: 99; max-width: 92vw; text-align: center;
      box-shadow: 0 10px 25px rgba(0,0,0,0.45);
    }
    .scr-wrap { overflow-x:auto; border:1px solid #1e293b; border-radius:10px; }
    .scr-table { width:100%; border-collapse:collapse; font-size:12px; min-width:540px; }
    .scr-table th { text-align:left; padding:7px 6px; color:#94a3b8; font-weight:600; background:#0b1220; border-bottom:1px solid #1e293b; white-space:nowrap; }
    .scr-table td { padding:7px 6px; border-bottom:1px solid #1e293b; vertical-align:middle; white-space:nowrap; }
    .scr-table tr:hover { background:#162032; }
    .pin-btn { background:none; border:none; cursor:pointer; font-size:14px; padding:0 4px; color:#64748b; }
    .pin-btn.pinned { color:#fbbf24; }
    .hm-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:6px; }
    .hm-tile { border-radius:10px; padding:8px 6px; text-align:center; cursor:pointer; border:1px solid rgba(255,255,255,0.08); }
    .hm-up { background:rgba(22,163,74,0.22); border-color:rgba(34,197,94,0.35); }
    .hm-dn { background:rgba(220,38,38,0.22); border-color:rgba(239,68,68,0.35); }
    .hm-flat { background:rgba(51,65,85,0.35); }
    .pill-row { display:flex; gap:5px; overflow-x:auto; padding-bottom:4px; margin-bottom:8px; }
    .pill-btn { background:#0b1220; color:#cbd5e1; border:1px solid #334155; border-radius:999px; padding:4px 10px; font-size:11px; white-space:nowrap; cursor:pointer; }
    .pill-btn.active { background:#0284c7; color:#fff; border-color:#38bdf8; font-weight:700; }
    .admin-only { display:none; }
    body.is-admin .admin-only { display:block; }
    .score-grid { display:grid; grid-template-columns:repeat(4,1fr); gap:6px; margin-bottom:8px; }
    .score-box { background:#0b1220; border:1px solid #1e293b; border-radius:10px; padding:8px 4px; text-align:center; }
    .score-num { font-size:15px; font-weight:800; color:#fff; }
    .pro-card { border:1px solid #0284c7; background:linear-gradient(135deg,#0f172a,#0c243b); }
  </style>
</head>
<body>
  <div id="toast"></div>

  <!-- Coin Detail, Candlestick & AI Modal -->
  <div id="detail-modal" class="modal-backdrop">
    <div class="modal-sheet">
      <div class="row" style="margin-bottom:8px;">
        <div>
          <div id="dm-title" class="title">BTC / USDT</div>
          <div id="dm-sub" class="sub">ক্যান্ডেলস্টিক চার্ট ও ১ বছরের ডিটেইল</div>
        </div>
        <button type="button" class="btn btn-dark" style="width:auto;padding:6px 12px;" onclick="closeDetailModal()">✕ বন্ধ</button>
      </div>

      <div class="row wrap" style="margin-bottom:4px;">
        <div id="dm-price" style="font-size:22px;font-weight:800;color:#fff;">$--</div>
        <span id="dm-24h-chg" class="badge b-slate">24h: --</span>
      </div>
      <div class="sub" style="margin-bottom:4px;">সবুজ/লাল ক্যান্ডেল • <span style="color:#fbbf24;">EMA 9</span> • <span style="color:#c084fc;">EMA 21</span></div>
      <div class="row" style="gap:5px;margin-bottom:8px;">
        <button type="button" class="tf-btn" data-dm-tf="5m">5m</button>
        <button type="button" class="tf-btn active" data-dm-tf="15m">15m</button>
        <button type="button" class="tf-btn" data-dm-tf="1h">1h</button>
        <button type="button" class="tf-btn" data-dm-tf="4h">4h</button>
        <button type="button" class="tf-btn" data-dm-tf="1d">1D</button>
      </div>
      <canvas id="candle-canvas" width="520" height="220"></canvas>
      <div id="dm-ob-box" class="stat-mini" style="margin-bottom:8px;display:none;">
        <div class="row sub" style="margin-bottom:4px;">
          <span>📊 অর্ডার বুক ডেপথ (<span id="dm-ob-src">--</span>)</span>
          <span id="dm-funding-badge" class="badge b-slate">Funding: --</span>
        </div>
        <div style="display:flex;height:8px;border-radius:999px;overflow:hidden;background:#334155;margin-bottom:4px;">
          <div id="dm-ob-buy-bar" style="background:#22c55e;width:50%;"></div>
          <div id="dm-ob-sell-bar" style="background:#ef4444;width:50%;"></div>
        </div>
        <div class="row sub">
          <span id="dm-ob-buy-txt" class="green">Buy: 50%</span>
          <span id="dm-ob-sell-txt" class="red">Sell: 50%</span>
        </div>
      </div>

      <div class="stat-mini" style="margin-bottom:8px;">
        <div class="row sub" style="margin-bottom:4px;">
          <strong style="color:#e2e8f0;">১ বছরের (৫২ সপ্তাহ) প্রাইস রেঞ্জ</strong>
          <span id="dm-yr-days">-- দিন</span>
        </div>
        <div class="row sub">
          <span>সর্বনিম্ন: <b id="dm-yr-low" class="red">--</b></span>
          <span>সর্বোচ্চ: <b id="dm-yr-high" class="green">--</b></span>
        </div>
        <div class="bar-bg"><div id="dm-yr-bar" class="bar-fill" style="width:50%"></div></div>
        <div class="row sub">
          <span id="dm-from-low">লো থেকে: --</span>
          <span id="dm-from-high">হাই থেকে: --</span>
        </div>
      </div>

      <div class="grid-2" style="margin-bottom:8px;">
        <div class="stat-mini">
          <div class="sub">২৪ ঘণ্টা হাই / লো</div>
          <div id="dm-24h-hl" style="font-size:12px;font-weight:700;margin-top:2px;">--</div>
        </div>
        <div class="stat-mini">
          <div class="sub">RSI (14) ও ATR ভোলাটিলিটি</div>
          <div id="dm-rsi-macd" style="font-size:12px;font-weight:700;margin-top:2px;">--</div>
        </div>
        <div class="stat-mini">
          <div class="sub">EMA 9 / EMA 21</div>
          <div id="dm-ema-vals" style="font-size:12px;font-weight:700;margin-top:2px;">--</div>
        </div>
        <div class="stat-mini">
          <div class="sub">Bollinger Upper / Lower</div>
          <div id="dm-bb-vals" style="font-size:12px;font-weight:700;margin-top:2px;">--</div>
        </div>
      </div>

      <div id="dm-ai-box" class="advice-box" style="display:none;margin-bottom:8px;"></div>

      <div class="grid-3" style="margin-bottom:6px;">
        <button type="button" id="dm-ai-btn" class="btn btn-blue">AI যাচাই 🤖</button>
        <a id="dm-binance-link" class="btn btn-primary" href="#" target="_blank" rel="noopener">Binance ↗</a>
        <button type="button" id="dm-copy-btn" class="btn btn-dark">দাম কপি</button>
      </div>
      <button type="button" class="btn btn-dark" onclick="downloadShareCardFromModal()">📸 রেজাল্ট শেয়ার কার্ড ডাউনলোড</button>
    </div>
  </div>

  <!-- Header -->
  <div class="card">
    <div class="row wrap" style="margin-bottom:8px;">
      <div>
        <div id="brand-logo-trigger" class="title" style="cursor:pointer;user-select:none;" onclick="handleLogoTap()">CryptoPulse AI</div>
        <div class="sub">ফ্রি Crypto &amp; ৪১+ bStocks স্ক্রিনার + ভেরিফায়েড স্কোরবোর্ড</div>
      </div>
      <div class="row" style="gap:6px;">
        <button type="button" id="lang-toggle-btn" class="badge b-slate" style="cursor:pointer;border:none;" onclick="toggleLang()">BN</button>
        <button type="button" id="bdt-toggle-btn" class="badge b-sky" style="cursor:pointer;border:none;" onclick="toggleBdtView()">৳ BDT: চালু</button>
        <span id="auto-refresh-badge" class="badge b-green">অটো-রিফ্রেশ: 15s</span>
      </div>
    </div>
    <div class="row wrap" style="gap:6px;">
      <span id="kv-badge" class="badge b-slate">KV: --</span>
      <span id="tg-badge" class="badge b-slate">Telegram: --</span>
      <span id="ai-badge" class="badge b-slate">AI: --</span>
      <span id="cap-badge" class="badge b-sky">ব্যালেন্স: $100</span>
      <span id="us-mkt-badge" class="badge b-slate">US মার্কেট: --</span>
      <span id="fng-badge" class="badge b-slate">F&amp;G: --</span>
      <span id="breadth-badge" class="badge b-slate">মার্কেট: --</span>
    </div>
  </div>

  <!-- v13 Public Verified Performance Scoreboard -->
  <div class="card">
    <div class="row wrap" style="margin-bottom:8px;">
      <strong style="font-size:14px;">🏆 পাবলিক ভেরিফায়েড স্কোরবোর্ড (অটো-লগ)</strong>
      <span id="cache-badge" class="badge b-slate">লাইভ ক্যাশ</span>
    </div>
    <div class="score-grid">
      <div class="score-box"><div id="ps-winrate" class="score-num green">--</div><div class="sub">উইন-রেট</div></div>
      <div class="score-box"><div id="ps-wins" class="score-num green">0</div><div class="sub">TP জয়</div></div>
      <div class="score-box"><div id="ps-losses" class="score-num red">0</div><div class="sub">SL লস</div></div>
      <div class="score-box"><div id="ps-vetoed" class="score-num" style="color:#fbbf24;">0</div><div class="sub">AI ব্লক</div></div>
    </div>
    <div id="ps-by-coin" class="sub">নতুন BUY সিগন্যাল এলে প্রতিটি TP/SL ফলাফল এখানে অটোমেটিক স্বচ্ছভাবে রেকর্ড হবে।</div>
  </div>

  <!-- v11.4 1-Glance Personal Action Hero Card -->
  <div id="hero-action-card" class="card" style="border-color:#1e3a5f;background:linear-gradient(135deg,#0f172a,#132238);">
    <div class="row" style="margin-bottom:4px;">
      <strong style="font-size:14px;color:#38bdf8;">🎯 আজকের সেরা সিদ্ধান্ত</strong>
      <span id="weekly-pnl-badge" class="badge b-slate">সাপ্তাহিক: $0</span>
    </div>
    <div id="hero-action-body" class="sub" style="color:#e2e8f0;font-size:13px;">মার্কেট বিশ্লেষণ হচ্ছে...</div>
  </div>

  <!-- v11 AI Agent Control & Memory Card (Admin Only) -->
  <div class="card admin-only">
    <div class="row wrap" style="margin-bottom:8px;">
      <strong style="font-size:14px;">🤖 AI এজেন্ট কন্ট্রোল ও মেমরি</strong>
      <span id="agent-status-badge" class="badge b-green">এজেন্ট: সক্রিয়</span>
    </div>
    <div id="winrate-summary" class="sub" style="margin-bottom:8px;">অটো সিগন্যাল উইন-রেট: ডেটা জমছে...</div>
    <div class="grid-3">
      <button type="button" id="btn-auto-ai" class="btn btn-blue" onclick="toggleAgentFlag('autoAiGate')">অটো AI: চালু</button>
      <button type="button" id="btn-pause-agent" class="btn btn-dark" onclick="toggleAgentFlag('agentPaused')">অ্যালার্ট পজ</button>
      <button type="button" id="btn-setup-wh" class="btn btn-primary" onclick="runAction('/setup-webhook')">২-মুখী চ্যাট ✓</button>
    </div>
  </div>

  <!-- Auto BTC Guard Banner -->
  <div id="btc-guard-banner" class="banner caution">
    <strong>🛡 BTC মার্কেট ফিল্টার:</strong> <span id="btc-guard-text">যাচাই হচ্ছে...</span>
  </div>

  <!-- My Tracked Positions (Admin Only) -->
  <div class="card admin-only">
    <div class="row" style="margin-bottom:8px;">
      <strong style="font-size:14px;">আমার কেনা কয়েন (লাইভ লাভ/লস)</strong>
      <span id="tracker-stats" class="sub">জয়: 0 | লস: 0</span>
    </div>
    <div id="loss-warning-box" class="banner danger" style="display:none;margin-bottom:8px;">
      🛑 <strong>সতর্কতা: আজ পরপর ২+ টি Stop-Loss হিট করেছে!</strong> আজকের মতো নতুন ট্রেড বন্ধ রাখুন।
    </div>
    <div id="my-positions-list" class="sub">এখন কোনো কেনা কয়েন ট্র্যাক করা হচ্ছে না।</div>
  </div>

  <!-- Active Signals -->
  <div class="card">
    <div class="row" style="margin-bottom:8px;">
      <strong style="font-size:14px;">অ্যাক্টিভ সিগন্যাল ও সহজ বাই-সেল</strong>
      <span id="active-sig-count" class="badge b-slate">0 টি</span>
    </div>
    <div id="active-signals" class="sub">মার্কেট স্ক্যান হচ্ছে...</div>
  </div>

  <!-- v15 Binance-Style Market Movers (Gainers / Losers / 24h Volume) -->
  <div class="card">
    <div class="row wrap" style="margin-bottom:8px;gap:6px;">
      <strong id="t-movers-title" style="font-size:14px;">🔥 মার্কেট মুভার্স (Binance স্টাইল)</strong>
      <div class="row" style="gap:5px;">
        <button type="button" id="mv-gainers" class="pill-btn active" onclick="setMoversTab('gainers')">🚀 Gainers</button>
        <button type="button" id="mv-losers" class="pill-btn" onclick="setMoversTab('losers')">🔻 Losers</button>
        <button type="button" id="mv-hot" class="pill-btn" onclick="setMoversTab('hot')">🔥 24h Vol</button>
      </div>
    </div>
    <div id="movers-list" class="sub">মার্কেট মুভার্স লোড হচ্ছে...</div>
  </div>

  <!-- v12 Unified Pro Market Screener (Table + Heatmap + Filters + Sort + Pin + CSV) -->
  <div class="card">
    <div class="row wrap" style="margin-bottom:8px;gap:6px;">
      <div>
        <strong style="font-size:14px;">📊 প্রো মার্কেট স্ক্রিনার (ক্রিপ্টো + bStocks)</strong>
        <div id="meta-info" class="sub">15m চার্ট</div>
      </div>
      <div class="row" style="gap:5px;">
        <button type="button" id="view-table-btn" class="pill-btn active" onclick="setScreenerView('table')">📋 টেবিল</button>
        <button type="button" id="view-heat-btn" class="pill-btn" onclick="setScreenerView('heatmap')">🟩 হিটম্যাপ</button>
        <button type="button" class="pill-btn" onclick="exportSignalsCsv()">⬇ CSV</button>
      </div>
    </div>

    <div class="grid-2" style="margin-bottom:8px;">
      <input id="screener-search" type="text" placeholder="ফিল্টার করুন (SOL, SOXSB, USARB...)" style="margin-bottom:0;" oninput="renderScreener()" />
      <select id="screener-sort" onchange="renderScreener()" style="width:100%;background:#0b1220;color:#e2e8f0;border:1px solid #334155;border-radius:10px;padding:9px;font-size:12px;">
        <option value="score">সাজান: সিগন্যাল স্কোর</option>
        <option value="rsi_asc">সাজান: RSI (কম আগে)</option>
        <option value="chg_desc">সাজান: ২৪ঘণ্টা % (বেশি আগে)</option>
        <option value="adx_desc">সাজান: ADX (ট্রেন্ড)</option>
        <option value="price_desc">সাজান: দাম (বেশি আগে)</option>
      </select>
    </div>

    <div class="pill-row">
      <button type="button" class="pill-btn active" id="sf-all" onclick="setScreenerFilter('all')">সব</button>
      <button type="button" class="pill-btn" id="sf-crypto" onclick="setScreenerFilter('crypto')">🪙 ক্রিপ্টো</button>
      <button type="button" class="pill-btn" id="sf-bstock" onclick="setScreenerFilter('bstock')">🇺🇸 bStocks</button>
      <button type="button" class="pill-btn" id="sf-pinned" onclick="setScreenerFilter('pinned')">⭐ পিন্ড</button>
      <button type="button" class="pill-btn" id="sf-buy" onclick="setScreenerFilter('buy')">🟢 শুধু BUY</button>
      <button type="button" class="pill-btn" id="sf-oversold" onclick="setScreenerFilter('oversold')">🔥 RSI&lt;35</button>
      <button type="button" class="pill-btn" id="sf-trending" onclick="setScreenerFilter('trending')">⚡ ADX≥25</button>
    </div>

    <div id="scanner-list" class="sub">লোড হচ্ছে...</div>
  </div>

  <!-- Dedicated Binance bStocks Section -->
  <div class="card" style="border-color:#1e3a5f;">
    <div class="row wrap" style="margin-bottom:6px;">
      <strong style="font-size:14px;color:#38bdf8;">🇺🇸 Binance bStocks ডিরেক্টরি (৪১+ স্টক/ETF ও USARB)</strong>
      <span id="bstock-count-badge" class="badge b-sky">ওয়াচলিস্ট: 0</span>
    </div>
    <div id="bstock-watchlist-list" class="sub" style="margin-bottom:10px;">ওয়াচলিস্টে কোনো bStock নেই — নিচ থেকে যেকোনোটি ট্যাপ করে চার্ট দেখুন বা যোগ করুন।</div>
    <div class="row" style="gap:6px;margin-bottom:8px;">
      <input id="bstock-search" type="text" placeholder="bStock খুঁজুন (SOXSB, NVDA, TSLA, TSM, BABA...)" style="margin-bottom:0;" oninput="renderBStockDirectory()" />
    </div>
    <div class="row" style="gap:6px;margin-bottom:8px;">
      <button type="button" class="tf-btn active" id="bcat-all" onclick="setBStockCat('all')">সব (৪১)</button>
      <button type="button" class="tf-btn" id="bcat-tech" onclick="setBStockCat('tech')">টেক/AI</button>
      <button type="button" class="tf-btn" id="bcat-etf" onclick="setBStockCat('etf')">ETF 3X</button>
      <button type="button" class="tf-btn" id="bcat-global" onclick="setBStockCat('global')">গ্লোবাল</button>
    </div>
    <div id="bstock-directory" style="max-height:240px;overflow-y:auto;border:1px solid #1e293b;border-radius:10px;padding:6px;"></div>
  </div>

  <!-- Settings (Admin Only) -->
  <div class="card admin-only">
    <div class="row" style="margin-bottom:8px;">
      <strong style="font-size:14px;">ব্যালেন্স, কয়েন ও টাইমফ্রেম সেটিংস</strong>
      <span id="selected-count" class="sub">0/15 কয়েন</span>
    </div>

    <div class="grid-2">
      <div>
        <div class="sub" style="margin-bottom:4px;">মোট ট্রেডিং ব্যালেন্স ($)</div>
        <input id="capital-input" type="number" min="10" step="10" value="100" oninput="dirtySettings=true" />
      </div>
      <div>
        <div class="sub" style="margin-bottom:4px;">প্রতি ট্রেডে % (১০-২০% সেরা)</div>
        <input id="trade-pct-input" type="number" min="5" max="50" step="5" value="15" oninput="dirtySettings=true" />
      </div>
    </div>

    <div class="sub" style="margin-bottom:5px;">চার্ট টাইমফ্রেম:</div>
    <div class="row" style="gap:6px;margin-bottom:10px;">
      <button type="button" class="tf-btn" onclick="selectTf('5m')">5m</button>
      <button type="button" class="tf-btn" onclick="selectTf('15m')">15m</button>
      <button type="button" class="tf-btn" onclick="selectTf('1h')">1h</button>
      <button type="button" class="tf-btn" onclick="selectTf('4h')">4h</button>
    </div>

    <div class="sub">নির্বাচিত কয়েন (ট্যাপ করে বাদ দিন):</div>
    <div id="selected-chips" class="chip-wrap"></div>

    <div class="row" style="gap:6px;margin-top:8px;">
      <input id="coin-search-input" type="text" placeholder="সব কয়েন খুঁজুন (PEPE, WIF, RENDER...)" style="margin-bottom:0;" oninput="filterBinanceCoins()" onfocus="loadAllBinanceCoins()" />
      <button type="button" class="btn btn-dark" style="width:auto;white-space:nowrap;font-size:12px;" onclick="selectTop15Coins()">Top 15</button>
      <button type="button" class="btn btn-blue" style="width:auto;white-space:nowrap;font-size:12px;" onclick="addPopularBStocks()">+ bStocks 🇺🇸</button>
    </div>
    <div id="binance-search-results" class="search-list"></div>

    <div style="border-top:1px solid #1e293b;margin:10px 0 8px;padding-top:8px;">
      <div class="sub" style="color:#38bdf8;font-weight:700;margin-bottom:6px;">💼 পাবলিক বিজনেস ও রেফারেল সেটিংস</div>
      <div class="grid-2">
        <input id="pub-ref-input" type="text" placeholder="Binance Referral ID (ঐচ্ছিক)" oninput="dirtySettings=true" />
        <input id="pub-price-input" type="text" placeholder="Pro মাসিক ফি (৳499)" value="499" oninput="dirtySettings=true" />
      </div>
      <input id="pub-tg-input" type="text" placeholder="ফ্রি Telegram চ্যানেল লিংক (https://t.me/...)" oninput="dirtySettings=true" />
      <input id="pub-pro-input" type="text" placeholder="Pro সাবস্ক্রিপশন যোগাযোগ লিংক (Telegram/WhatsApp)" oninput="dirtySettings=true" />
      <input id="pub-chan-input" type="text" placeholder="পাবলিক Telegram Channel ID (যেমন @mychannel বা -100...)" oninput="dirtySettings=true" />
    </div>

    <input id="secret-input" type="password" placeholder="আপনার ADMIN_SECRET লিখুন" style="margin-top:10px;" />

    <button type="button" class="btn btn-primary" style="margin-bottom:8px;" onclick="saveSettings()">সব সেটিংস সেভ করুন</button>
    <div class="grid-2" style="margin-bottom:8px;">
      <button type="button" class="btn btn-blue" onclick="runAction('/run')">এখনই Telegram-এ পাঠান</button>
      <button type="button" class="btn btn-dark" onclick="runAction('/test-telegram')">Telegram টেস্ট</button>
    </div>
    <div class="grid-2">
      <button type="button" class="btn btn-dark" onclick="loadStatus(true)">এখনই রিফ্রেশ</button>
      <button type="button" class="btn btn-dark" onclick="trackOutcome('reset')">দৈনিক লস রিসেট</button>
    </div>
    <button type="button" class="btn btn-dark" style="margin-top:8px;color:#fbbf24;" onclick="adminLogout()">🔒 অ্যাডমিন লগআউট (পাবলিক ভিউ দেখুন)</button>
  </div>

  <!-- Custom Price Alerts (Admin Only) -->
  <div class="card admin-only">
    <div class="row" style="margin-bottom:8px;">
      <strong style="font-size:14px;">🔔 কাস্টম প্রাইস অ্যালার্ট</strong>
      <span id="alert-count" class="sub">0 টি</span>
    </div>
    <div class="grid-3" style="margin-bottom:8px;">
      <input id="alert-sym" type="text" placeholder="কয়েন (BTC)" style="margin-bottom:0;" />
      <input id="alert-price" type="number" step="any" placeholder="দাম ($)" style="margin-bottom:0;" />
      <button type="button" class="btn btn-primary" onclick="addPriceAlertUI()">সেট করুন</button>
    </div>
    <div id="price-alerts-list" class="sub">কোনো প্রাইস অ্যালার্ট সেট নেই।</div>
  </div>

  <!-- v15 Live Crypto Market News Feed -->
  <div class="card">
    <div class="row" style="margin-bottom:8px;">
      <strong id="t-news-title" style="font-size:14px;">📰 লাইভ ক্রিপ্টো ও মার্কেট নিউজ</strong>
      <span id="news-src-badge" class="badge b-slate">লাইভ RSS</span>
    </div>
    <div id="news-list" class="sub">নিউজ লোড হচ্ছে...</div>
  </div>

  <!-- v14 Free Public Risk & Profit Calculator -->
  <div class="card">
    <div class="row wrap" style="margin-bottom:8px;">
      <strong id="t-calc-title" style="font-size:14px;">🧮 ফ্রি রিস্ক ও প্রফিট ক্যালকুলেটর</strong>
      <span class="badge b-sky">0.2% ফি সহ</span>
    </div>
    <div class="grid-2" style="margin-bottom:6px;">
      <div>
        <div class="sub">ব্যালেন্স ($)</div>
        <input id="calc-cap" type="number" value="100" step="10" oninput="calcRiskUI()" />
      </div>
      <div>
        <div class="sub">ঝুঁকি % (১-২% সেরা)</div>
        <input id="calc-risk" type="number" value="1" step="0.5" oninput="calcRiskUI()" />
      </div>
    </div>
    <div class="grid-3" style="margin-bottom:8px;">
      <div>
        <div class="sub">এন্ট্রি ($)</div>
        <input id="calc-entry" type="number" step="any" placeholder="100" oninput="calcRiskUI()" />
      </div>
      <div>
        <div class="sub">Stop-Loss ($)</div>
        <input id="calc-sl" type="number" step="any" placeholder="98" oninput="calcRiskUI()" />
      </div>
      <div>
        <div class="sub">টার্গেট ($)</div>
        <input id="calc-tp" type="number" step="any" placeholder="104.5" oninput="calcRiskUI()" />
      </div>
    </div>
    <div id="calc-result" class="advice-box">এন্ট্রি, SL ও টার্গেট দাম লিখলেই নিরাপদ পজিশন সাইজ ও নেট প্রফিট দেখাবে।</div>
  </div>

  <!-- Recent Signals History -->
  <div class="card">
    <div class="row" style="margin-bottom:6px;">
      <strong style="font-size:14px;">সাম্প্রতিক সিগন্যাল হিস্ট্রি</strong>
      <span id="today-count" class="sub">আজ: 0 টি</span>
    </div>
    <div id="history-list" class="sub">এখনো কোনো সিগন্যাল জেনারেট হয়নি।</div>
  </div>

  <!-- v13 Public Freemium & Pro Subscription Card -->
  <div id="pro-vip-card" class="card pro-card">
    <div class="row wrap" style="margin-bottom:6px;">
      <strong style="font-size:14px;color:#38bdf8;">🚀 ফ্রি ব্যবহার করুন — অথবা Pro VIP নিন</strong>
      <span id="pro-price-badge" class="badge b-green">Pro: ৳499/মাস</span>
    </div>
    <div class="sub" style="color:#cbd5e1;margin-bottom:10px;line-height:1.5;">
      <b>ফ্রি:</b> লাইভ Crypto + ৪১+ bStocks স্ক্রিনার, চার্ট ও ভেরিফায়েড স্কোরবোর্ড।<br/>
      <b>Pro VIP:</b> ইনস্ট্যান্ট অটো-AI ভেরিফায়েড Telegram সিগন্যাল, রিয়েল-টাইম bStocks অ্যালার্ট ও কাস্টম প্রাইস অ্যালার্ট।
    </div>
    <div class="grid-2">
      <a id="btn-free-tg" class="btn btn-dark" href="#" target="_blank" rel="noopener" style="display:none;">📢 ফ্রি Telegram চ্যানেল</a>
      <a id="btn-pro-join" class="btn btn-primary" href="#" target="_blank" rel="noopener" style="display:none;">⭐ Pro সাবস্ক্রিপশন নিন</a>
    </div>
    <div id="pro-setup-hint" class="sub admin-only" style="margin-top:6px;">অ্যাডমিন সেটিংস থেকে আপনার ফ্রি Telegram চ্যানেল ও Pro লিংক যুক্ত করুন।</div>
  </div>

  <!-- Educational Disclaimer Footer -->
  <div class="sub" style="text-align:center;padding:8px 4px 20px;line-height:1.5;font-size:11px;">
    ⚠️ <b>ডিসক্লেইমার:</b> এটি শুধুমাত্র একটি AI মার্কেট অ্যানালিটিক্স ও এডুকেশনাল টুল — কোনো আর্থিক বা বিনিয়োগ পরামর্শ নয়। ক্রিপ্টো ও স্টক ট্রেডিংয়ে উচ্চ ঝুঁকি রয়েছে; নিজের দায়িত্বে সিদ্ধান্ত নিন।
  </div>

  <script>
    let selectedSymbols = [];
    let selectedInterval = '15m';
    let allBinanceCoins = [];
    let loadingCoins = false;
    let countdown = 15;
    let dirtySettings = false;
    let activeDetailSymbol = 'BTCUSDT';
    let activeDetailTf = '15m';
    let pulseData = null;
    let activeMoversTab = 'gainers';
    let agentState = { paused: false, autoAiGate: true, webhookConfigured: false };
    const BDT_RATE = 125.4;
    let showBdt = true;
    let bstockCatalog = [];
    let activeBStockCat = 'all';
    let latestMarkets = [];
    let latestSignals = [];
    let screenerFilter = 'all';
    let screenerView = 'table';
    let pinnedSyms = [];
    let publicConfig = { brandName: 'CryptoPulse AI', binanceRefCode: '', publicTgLink: '', proContactLink: '', proPriceBdt: '499' };
    let logoTapCount = 0, logoTapTimer = null;
    function handleLogoTap() {
      logoTapCount++;
      clearTimeout(logoTapTimer);
      logoTapTimer = setTimeout(() => { logoTapCount = 0; }, 2000);
      if (logoTapCount >= 5) {
        logoTapCount = 0;
        const cur = secretInput.value.trim();
        const entered = prompt('Admin Secret লিখুন (লগআউট করতে খালি রাখুন):', cur);
        if (entered === null) return;
        secretInput.value = entered.trim();
        try { localStorage.setItem('cp_admin_secret', secretInput.value); } catch {}
        loadStatus(true);
      }
    }
    let uiLang = 'bn';
    try { const l = localStorage.getItem('cp_lang'); if (l === 'en' || l === 'bn') uiLang = l; } catch {}
    function applyLangUI() {
      const btn = document.getElementById('lang-toggle-btn');
      if (btn) btn.textContent = uiLang === 'en' ? '🇬🇧 EN' : '🇧🇩 BN';
      const setTxt = (id, bn, en) => { const el = document.getElementById(id); if (el) el.textContent = uiLang === 'en' ? en : bn; };
      setTxt('t-calc-title', '🧮 ফ্রি রিস্ক ও প্রফিট ক্যালকুলেটর', '🧮 Free Risk & Profit Calculator');
      setTxt('sf-all', 'সব', 'All');
      setTxt('sf-crypto', '🪙 ক্রিপ্টো', '🪙 Crypto');
      setTxt('sf-bstock', '🇺🇸 bStocks', '🇺🇸 bStocks');
      setTxt('sf-pinned', '⭐ পিন্ড', '⭐ Pinned');
      setTxt('sf-buy', '🟢 শুধু BUY', '🟢 BUY Only');
      setTxt('view-table-btn', '📋 টেবিল', '📋 Table');
      setTxt('view-heat-btn', '🟩 হিটম্যাপ', '🟩 Heatmap');
    }
    function toggleLang() {
      uiLang = uiLang === 'bn' ? 'en' : 'bn';
      try { localStorage.setItem('cp_lang', uiLang); } catch {}
      applyLangUI();
      showToast(uiLang === 'en' ? 'Switched to English' : 'বাংলা ভাষা চালু হয়েছে');
    }

    function calcRiskUI() {
      const cap = parseFloat(document.getElementById('calc-cap')?.value || '0');
      const riskPct = parseFloat(document.getElementById('calc-risk')?.value || '1');
      const entry = parseFloat(document.getElementById('calc-entry')?.value || '0');
      const sl = parseFloat(document.getElementById('calc-sl')?.value || '0');
      const tp = parseFloat(document.getElementById('calc-tp')?.value || '0');
      const out = document.getElementById('calc-result');
      if (!out) return;
      if (!(cap > 0 && entry > 0 && sl > 0 && sl !== entry)) {
        out.textContent = uiLang === 'en'
          ? 'Enter Entry, Stop-Loss & Target price to calculate safe position size.'
          : 'এন্ট্রি, SL ও টার্গেট দাম লিখলেই নিরাপদ পজিশন সাইজ ও নেট প্রফিট দেখাবে।';
        return;
      }
      const slDist = Math.abs(entry - sl) / entry;
      const fee = 0.002; // 0.2% round-trip fee
      const maxRiskUsdt = cap * (riskPct / 100);
      const posUsdt = Math.min(cap, maxRiskUsdt / (slDist + fee));
      const qty = posUsdt / entry;
      const netLoss = posUsdt * (slDist + fee);
      let tpLine = '';
      if (tp > 0) {
        const tpDist = Math.abs(tp - entry) / entry;
        const netGain = Math.max(0, posUsdt * (tpDist - fee));
        const rr = (tpDist / slDist).toFixed(2);
        tpLine = ' • ' + (uiLang === 'en' ? 'Net Target: ' : 'নেট লাভ: ') + '<b class="green">+' + fmtUsdBdt(netGain) + '</b> (R:R 1:' + rr + ')';
      }
      out.innerHTML =
        (uiLang === 'en' ? 'Safe Order: ' : 'নিরাপদ অর্ডার: ') + '<b>' + fmtUsdBdt(posUsdt) + '</b> (' + qty.toFixed(4) + ' qty)<br/>' +
        (uiLang === 'en' ? 'Max SL Loss: ' : 'সর্বোচ্চ SL লস: ') + '<b class="red">-' + fmtUsdBdt(netLoss) + '</b>' + tpLine;
    }

    function downloadTradeShareCard(sym, action, entry, tp, sl) {
      const c = document.createElement('canvas');
      c.width = 720; c.height = 400;
      const ctx = c.getContext('2d');
      const grad = ctx.createLinearGradient(0, 0, 720, 400);
      grad.addColorStop(0, '#0b1220'); grad.addColorStop(1, '#112240');
      ctx.fillStyle = grad; ctx.fillRect(0, 0, 720, 400);
      ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 4; ctx.strokeRect(14, 14, 692, 372);
      ctx.fillStyle = '#38bdf8'; ctx.font = 'bold 26px sans-serif';
      ctx.fillText((publicConfig.brandName || 'CryptoPulse AI') + '  •  Verified Signal', 40, 66);
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 46px sans-serif';
      ctx.fillText(sym.replace('USDT', '/USDT'), 40, 140);
      const isBuy = String(action).includes('BUY');
      ctx.fillStyle = isBuy ? '#22c55e' : '#ef4444';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText(String(action || 'SIGNAL'), 40, 185);
      ctx.fillStyle = '#e2e8f0'; ctx.font = '24px monospace';
      ctx.fillText('Entry:  ' + fmtPrice(entry), 40, 245);
      if (tp > 0) {
        const pct = entry > 0 ? (((tp - entry) / entry) * 100).toFixed(2) : '';
        ctx.fillStyle = '#4ade80';
        ctx.fillText('Target: ' + fmtPrice(tp) + (pct ? ' (+' + pct + '%)' : ''), 40, 285);
      }
      if (sl > 0) {
        ctx.fillStyle = '#f87171';
        ctx.fillText('SL:     ' + fmtPrice(sl), 40, 325);
      }
      ctx.fillStyle = '#94a3b8'; ctx.font = '16px sans-serif';
      ctx.fillText('Analytics & Educational Tool • ' + new Date().toLocaleDateString(), 40, 368);
      const a = document.createElement('a');
      a.href = c.toDataURL('image/png');
      a.download = 'cryptopulse_' + sym.toLowerCase() + '.png';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      showToast('শেয়ার কার্ড PNG ডাউনলোড হয়েছে!');
    }

    function downloadShareCardFromModal() {
      const m = (latestMarkets || []).find((x) => x.symbol === activeDetailSymbol);
      downloadTradeShareCard(activeDetailSymbol, m?.signal?.action || 'LIVE', m?.price || 0, m?.signal?.levels?.tp2 || 0, m?.signal?.levels?.sl || 0);
    }

    function extractRefCode(raw) {
      const s = String(raw || '').trim();
      if (!s) return '';
      const m = s.match(/[?&](?:ref|referral)=([A-Za-z0-9_-]+)/i);
      if (m) return m[1];
      if (s.startsWith('http')) return '';
      return s;
    }
    function binanceTradeUrl(sym) {
      const base = 'https://www.binance.com/en/trade/' + sym.replace('USDT', '_USDT') + '?type=spot';
      const code = extractRefCode(publicConfig.binanceRefCode);
      return code ? (base + '&ref=' + encodeURIComponent(code)) : base;
    }
    function adminLogout() {
      secretInput.value = '';
      try { localStorage.removeItem('cp_admin_secret'); } catch {}
      showToast('অ্যাডমিন লগআউট হয়েছে — এখন পাবলিক ভিউ দেখছেন।');
      loadStatus(false);
    }
    try { pinnedSyms = JSON.parse(localStorage.getItem('cp_pinned_syms') || '[]'); } catch { pinnedSyms = []; }
    try { const s = localStorage.getItem('cp_show_bdt'); if (s !== null) showBdt = s === '1'; } catch {}
    function fmtUsdBdt(usd) {
      const v = Number(usd || 0);
      const sign = v < 0 ? '-' : '';
      const abs = Math.abs(v);
      return sign + '$' + abs.toFixed(2) + (showBdt ? ' (৳' + Math.round(abs * BDT_RATE).toLocaleString('en-US') + ')' : '');
    }
    function toggleBdtView() {
      showBdt = !showBdt;
      try { localStorage.setItem('cp_show_bdt', showBdt ? '1' : '0'); } catch {}
      document.getElementById('bdt-toggle-btn').textContent = showBdt ? '৳ BDT: চালু' : '৳ BDT: বন্ধ';
      loadStatus(false);
    }

    const secretInput = document.getElementById('secret-input');
    try {
      const saved = localStorage.getItem('cp_admin_secret');
      if (saved) secretInput.value = saved;
      secretInput.addEventListener('change', () => {
        try { localStorage.setItem('cp_admin_secret', secretInput.value.trim()); } catch {}
      });
    } catch {}

    function showToast(msg) {
      const t = document.getElementById('toast');
      t.textContent = msg;
      t.style.display = 'block';
      clearTimeout(window._toastTimer);
      window._toastTimer = setTimeout(() => { t.style.display = 'none'; }, 3200);
    }

    function copyText(val, label) {
      const str = String(val);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(str).then(() => showToast(label + ' কপি হয়েছে: ' + str)).catch(() => fallbackCopy(str, label));
      } else {
        fallbackCopy(str, label);
      }
    }

    function fallbackCopy(str, label) {
      const ta = document.createElement('textarea');
      ta.value = str;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); showToast(label + ' কপি হয়েছে: ' + str); } catch {}
      ta.remove();
    }

    function fmtPrice(p) {
      if (p == null || isNaN(p)) return '--';
      if (p >= 100) return '$' + Number(p).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      if (p >= 1) return '$' + Number(p).toFixed(4);
      if (p >= 0.01) return '$' + Number(p).toFixed(5);
      return '$' + Number(p).toFixed(8);
    }

    function rawPrice(p) {
      if (p == null || isNaN(p)) return '0';
      if (p >= 100) return Number(p).toFixed(2);
      if (p >= 1) return Number(p).toFixed(4);
      if (p >= 0.01) return Number(p).toFixed(5);
      return Number(p).toFixed(8);
    }

    function closeDetailModal() {
      document.getElementById('detail-modal').style.display = 'none';
    }

    async function runAiCheck(sym) {
      const secret = secretInput.value.trim();
      if (!secret) {
        showToast('আগে ADMIN_SECRET লিখুন।');
        return;
      }
      const box = document.getElementById('dm-ai-box');
      box.style.display = 'block';
      box.className = 'advice-box';
      box.textContent = '🤖 AI দিয়ে মার্কেট ডেটা যাচাই হচ্ছে...';
      try {
        const res = await fetch('/ai-check?secret=' + encodeURIComponent(secret), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ symbol: sym })
        });
        const d = await res.json();
        if (!d.ok) {
          box.className = 'advice-box danger';
          box.textContent = 'ত্রুটি: ' + (d.error || 'AI যাচাই ব্যর্থ হয়েছে');
          return;
        }
        if (!d.configured) {
          box.className = 'advice-box warn';
          box.textContent = d.message;
          return;
        }
        box.className = 'advice-box ' + (d.decision === 'BUY' ? '' : d.decision === 'WATCH' ? 'warn' : 'danger');
        const provEntries = Object.entries(d.providers || {});
        const firstProv = d.providers?.gemini || provEntries[0]?.[1];
        const voteLine = provEntries.map(([k, v]) => k.toUpperCase() + ': ' + v.decision + (v.score != null ? ' (' + v.score + ')' : '')).join(' • ');
        const errText = Object.entries(d.errors || {}).map(([k, v]) => k + ': ' + v).join(' | ');
        const fgTxt = d.fearGreed ? (' • Fear & Greed: ' + d.fearGreed.value + ' (' + d.fearGreed.classification + ')') : '';
        const webBadge = firstProv?.used_web_search ? ' 🌐 লাইভ ইন্টারনেট' : '';
        const srcLinks = (firstProv?.web_sources || []).map((s) =>
          '<a href="' + s.url + '" target="_blank" rel="noopener" style="color:#38bdf8;text-decoration:underline;margin-right:8px;">' + s.title.slice(0, 32) + '</a>'
        ).join('');
        const summariesHtml = provEntries.map(([k, v]) =>
          v.summary_bn ? '<div style="margin-top:5px;"><b style="color:#38bdf8;">' + k.toUpperCase() + ':</b> ' + v.summary_bn + '</div>' : ''
        ).join('');
        box.innerHTML =
          '<b>AI সিদ্ধান্ত: ' + d.decision + '</b> (' + d.agreement + webBadge + ')' +
          (voteLine ? '<div class="sub" style="margin-top:2px;color:#cbd5e1;">' + voteLine + '</div>' : '') +
          '<div class="sub" style="margin-top:2px;">মার্কেট সেন্টিমেন্ট' + (fgTxt || ': যাচাই সম্পন্ন') + '</div>' +
          summariesHtml +
          (firstProv?.news_bn ? '<div style="margin-top:4px;color:#93c5fd;"><b>🌐 নিউজ:</b> ' + firstProv.news_bn + '</div>' : '') +
          (errText ? '<div style="margin-top:4px;color:#fca5a5;">কারণ: ' + errText + '</div>' : '') +
          (firstProv?.risks?.length ? '<div style="margin-top:4px;color:#fca5a5;"><b>ঝুঁকি:</b> ' + firstProv.risks.slice(0, 2).join(', ') + '</div>' : '') +
          (srcLinks ? '<div style="margin-top:5px;font-size:11px;"><b>সোর্স:</b> ' + srcLinks + '</div>' : '');
      } catch (err) {
        box.className = 'advice-box danger';
        box.textContent = 'ত্রুটি: ' + err.message;
      }
    }

    async function openCoinDetail(sym, tfOverride) {
      activeDetailSymbol = sym;
      activeDetailTf = tfOverride || selectedInterval || '15m';
      document.querySelectorAll('[data-dm-tf]').forEach((b) => b.classList.toggle('active', b.getAttribute('data-dm-tf') === activeDetailTf));
      const modal = document.getElementById('detail-modal');
      modal.style.display = 'flex';
      document.getElementById('dm-ai-box').style.display = 'none';
      document.getElementById('dm-ob-box').style.display = 'none';
      document.getElementById('dm-title').textContent = sym.replace('USDT', ' / USDT');
      document.getElementById('dm-sub').textContent = activeDetailTf + ' ক্যান্ডেলস্টিক চার্ট ও অর্ডার বুক লোড হচ্ছে...';
      document.getElementById('dm-price').textContent = '$--';
      document.getElementById('dm-binance-link').href = binanceTradeUrl(sym);
      document.getElementById('dm-ai-btn').onclick = () => runAiCheck(sym);

      try {
        const res = await fetch('/coin-detail?symbol=' + encodeURIComponent(sym) + '&interval=' + encodeURIComponent(activeDetailTf));
        const d = await res.json();
        if (!d.ok) throw new Error(d.error || 'Detail error');

        document.getElementById('dm-sub').textContent = d.interval + ' ক্যান্ডেল চার্ট • সোর্স: ' + d.source;
        if (d.orderBook || d.funding) {
          document.getElementById('dm-ob-box').style.display = 'block';
          const ob = d.orderBook;
          document.getElementById('dm-ob-src').textContent = ob ? ob.source : 'Spot';
          const bp = ob ? ob.buyPressurePct : 50;
          const sp = ob ? ob.sellPressurePct : 50;
          document.getElementById('dm-ob-buy-bar').style.width = bp + '%';
          document.getElementById('dm-ob-sell-bar').style.width = sp + '%';
          document.getElementById('dm-ob-buy-txt').textContent = 'Buy চাপ: ' + bp + '%';
          document.getElementById('dm-ob-sell-txt').textContent = 'Sell চাপ: ' + sp + '%';
          const fb = document.getElementById('dm-funding-badge');
          if (d.funding && d.funding.ratePct != null) {
            fb.textContent = 'Funding: ' + (d.funding.ratePct >= 0 ? '+' : '') + d.funding.ratePct + '%';
            fb.className = 'badge ' + (d.funding.ratePct >= 0.05 ? 'b-red' : d.funding.ratePct <= -0.02 ? 'b-green' : 'b-slate');
          } else {
            fb.textContent = 'Spot';
            fb.className = 'badge b-slate';
          }
        }
        document.getElementById('dm-price').textContent = fmtPrice(d.price);

        const chgEl = document.getElementById('dm-24h-chg');
        const chg = d.day24h?.changePct;
        if (chg != null) {
          chgEl.textContent = '24h: ' + (chg >= 0 ? '+' : '') + chg.toFixed(2) + '%';
          chgEl.className = 'badge ' + (chg >= 0 ? 'b-green' : 'b-red');
        } else {
          chgEl.textContent = '24h: --';
          chgEl.className = 'badge b-slate';
        }

        const yr = d.yearly || {};
        document.getElementById('dm-yr-days').textContent = (yr.days || 0) + ' দিন';
        document.getElementById('dm-yr-low').textContent = fmtPrice(yr.low);
        document.getElementById('dm-yr-high').textContent = fmtPrice(yr.high);
        const yrBar = (yr.high && yr.low && yr.high > yr.low)
          ? Math.max(0, Math.min(100, ((d.price - yr.low) / (yr.high - yr.low)) * 100))
          : 50;
        document.getElementById('dm-yr-bar').style.width = yrBar.toFixed(1) + '%';
        document.getElementById('dm-from-low').textContent = yr.fromLowPct != null ? ('লো থেকে: +' + yr.fromLowPct.toFixed(1) + '%') : '--';
        document.getElementById('dm-from-high').textContent = yr.fromHighPct != null ? ('হাই থেকে: ' + yr.fromHighPct.toFixed(1) + '%') : '--';

        document.getElementById('dm-24h-hl').textContent = fmtPrice(d.day24h?.high) + ' / ' + fmtPrice(d.day24h?.low);
        document.getElementById('dm-rsi-macd').textContent = 'RSI ' + (d.indicators?.rsi ?? '--') + ' • ATR ' + (d.indicators?.atrPct ?? '--') + '%';
        document.getElementById('dm-ema-vals').textContent = fmtPrice(d.indicators?.ema9) + ' / ' + fmtPrice(d.indicators?.ema21);
        document.getElementById('dm-bb-vals').textContent = fmtPrice(d.indicators?.bbUpper) + ' / ' + fmtPrice(d.indicators?.bbLower);
        document.getElementById('dm-copy-btn').onclick = () => copyText(rawPrice(d.price), sym.replace('USDT', '') + ' দাম');

        drawCandlestickChart(d.candles || []);
      } catch (err) {
        showToast('ডিটেইল লোড ত্রুটি: ' + err.message);
      }
    }

    function drawCandlestickChart(candles) {
      const canvas = document.getElementById('candle-canvas');
      const ctx = canvas.getContext('2d');
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      if (!candles.length) return;

      const slice = candles.slice(-45);
      let minP = Infinity;
      let maxP = -Infinity;
      for (const c of slice) {
        if (c.l < minP) minP = c.l;
        if (c.h > maxP) maxP = c.h;
      }
      if (maxP <= minP) { maxP = minP * 1.01; }
      const pad = (maxP - minP) * 0.08;
      minP -= pad;
      maxP += pad;

      const plotL = 8, plotR = W - 56, plotT = 12, plotB = H - 16;
      const plotW = plotR - plotL;
      const plotH = plotB - plotT;
      const yOf = (p) => plotT + ((maxP - p) / (maxP - minP)) * plotH;

      ctx.strokeStyle = 'rgba(51,65,85,0.45)';
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px sans-serif';
      ctx.lineWidth = 1;
      for (let g = 0; g <= 3; g++) {
        const y = plotT + (g / 3) * plotH;
        const val = maxP - (g / 3) * (maxP - minP);
        ctx.beginPath();
        ctx.moveTo(plotL, y);
        ctx.lineTo(plotR, y);
        ctx.stroke();
        ctx.fillText(rawPrice(val), plotR + 4, y + 3);
      }

      const step = plotW / slice.length;
      const bodyW = Math.max(3, Math.floor(step * 0.62));

      slice.forEach((c, i) => {
        const x = plotL + i * step + step / 2;
        const isUp = c.c >= c.o;
        const color = isUp ? '#10b981' : '#f43f5e';
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = 1.2;

        ctx.beginPath();
        ctx.moveTo(x, yOf(c.h));
        ctx.lineTo(x, yOf(c.l));
        ctx.stroke();

        const yTop = yOf(Math.max(c.o, c.c));
        const yBot = yOf(Math.min(c.o, c.c));
        const h = Math.max(2, yBot - yTop);
        ctx.fillRect(x - bodyW / 2, yTop, bodyW, h);
      });

      const drawLine = (key, color) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        let started = false;
        slice.forEach((c, i) => {
          if (c[key] == null) return;
          const x = plotL + i * step + step / 2;
          const y = yOf(c[key]);
          if (!started) { ctx.moveTo(x, y); started = true; }
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      };
      drawLine('ema9', '#fbbf24');
      drawLine('ema21', '#c084fc');
    }

    function renderSettingsUI() {
      document.getElementById('selected-count').textContent = selectedSymbols.length + '/15 কয়েন';
      document.querySelectorAll('.tf-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.textContent === selectedInterval);
      });
      document.getElementById('selected-chips').innerHTML = selectedSymbols.map((sym) =>
        '<button type="button" class="chip" data-remove-sym="' + sym + '">✕ ' + sym.replace('USDT', '') + '</button>'
      ).join('');
    }

    function selectTf(tf) {
      dirtySettings = true;
      selectedInterval = tf;
      renderSettingsUI();
    }

    function removeCoin(sym) {
      if (selectedSymbols.length <= 1) {
        showToast('অন্তত ১টি কয়েন রাখতে হবে।');
        return;
      }
      dirtySettings = true;
      selectedSymbols = selectedSymbols.filter((s) => s !== sym);
      renderSettingsUI();
      filterBinanceCoins();
    }

    function addCoin(sym) {
      if (selectedSymbols.includes(sym)) return;
      if (selectedSymbols.length >= 15) {
        showToast('একসাথে সর্বোচ্চ ১৫টি কয়েন রাখা যাবে।');
        return;
      }
      dirtySettings = true;
      selectedSymbols.push(sym);
      renderSettingsUI();
      filterBinanceCoins();
      showToast(sym.replace('USDT', '') + ' যোগ হয়েছে — নিচে "সব সেটিংস সেভ করুন" চাপুন।');
    }

    async function loadAllBinanceCoins() {
      if (allBinanceCoins.length > 0 || loadingCoins) return;
      loadingCoins = true;
      const box = document.getElementById('binance-search-results');
      box.style.display = 'block';
      box.innerHTML = '<div class="search-item sub">সব কয়েনের লিস্ট লোড হচ্ছে...</div>';
      try {
        const res = await fetch('/coins');
        const d = await res.json();
        if (d.ok && Array.isArray(d.coins)) {
          allBinanceCoins = d.coins;
          filterBinanceCoins();
        }
      } catch (err) {
        box.innerHTML = '<div class="search-item red">কয়েন লিস্ট লোড করা যায়নি।</div>';
      } finally {
        loadingCoins = false;
      }
    }

    function filterBinanceCoins() {
      const box = document.getElementById('binance-search-results');
      if (allBinanceCoins.length === 0) return;
      const q = document.getElementById('coin-search-input').value.trim().toUpperCase();
      const matches = (q
        ? allBinanceCoins.filter((c) => c.symbol.includes(q))
        : allBinanceCoins.slice(0, 30)
      ).slice(0, 30);

      box.style.display = 'block';
      if (matches.length === 0) {
        box.innerHTML = '<div class="search-item sub">কোনো কয়েন পাওয়া যায়নি।</div>';
        return;
      }
      box.innerHTML = matches.map((c) => {
        const added = selectedSymbols.includes(c.symbol);
        const chgCls = c.changePct >= 0 ? 'green' : 'red';
        return (
          '<div class="search-item" ' + (added ? '' : 'data-add-sym="' + c.symbol + '"') + '>' +
            '<div><b>' + c.symbol.replace('USDT', '') + '</b><span class="sub">/USDT • Vol $' + c.volM + 'M</span></div>' +
            '<div style="text-align:right;">' +
              '<span>' + fmtPrice(c.price) + '</span> ' +
              '<span class="' + chgCls + '">(' + (c.changePct >= 0 ? '+' : '') + c.changePct.toFixed(1) + '%)</span> ' +
              (added ? '<span class="badge b-green">যুক্ত</span>' : '<span class="badge b-sky">+ যোগ</span>') +
            '</div>' +
          '</div>'
        );
      }).join('');
    }

    function setMoversTab(tab) {
      activeMoversTab = tab;
      ['gainers', 'losers', 'hot'].forEach((t) => {
        document.getElementById('mv-' + t)?.classList.toggle('active', t === tab);
      });
      renderMovers();
    }

    function renderMovers() {
      const box = document.getElementById('movers-list');
      if (!box || !pulseData) return;
      const list = pulseData[activeMoversTab] || [];
      if (list.length === 0) {
        box.textContent = 'ডেটা পাওয়া যায়নি।';
        return;
      }
      box.innerHTML = list.slice(0, 8).map((c, idx) => {
        const chg = Number(c.changePct || 0);
        const volM = c.quoteVolume >= 1e6 ? ('$' + (c.quoteVolume / 1e6).toFixed(1) + 'M') : ('$' + Math.round((c.quoteVolume || 0) / 1e3) + 'K');
        return (
          '<div class="coin-row" data-detail-sym="' + c.symbol + '">' +
            '<div><span class="sub">#' + (idx + 1) + '</span> <strong style="color:#fff;">' + c.symbol.replace('USDT', '') + '</strong> <span class="sub">Vol ' + volM + '</span></div>' +
            '<div style="text-align:right;">' +
              '<span style="font-weight:700;color:#fff;margin-right:8px;">' + fmtPrice(c.price) + '</span>' +
              '<span class="badge ' + (chg >= 0 ? 'b-green' : 'b-red') + '">' + (chg >= 0 ? '+' : '') + chg.toFixed(2) + '%</span>' +
            '</div>' +
          '</div>'
        );
      }).join('');
    }

    function renderNews() {
      const box = document.getElementById('news-list');
      if (!box || !pulseData) return;
      const items = pulseData.news || [];
      if (items.length === 0) {
        box.textContent = 'এই মুহূর্তে কোনো নিউজ লোড হয়নি।';
        return;
      }
      document.getElementById('news-src-badge').textContent = items[0].source || 'RSS';
      box.innerHTML = items.slice(0, 6).map((n) => (
        '<div style="padding:7px 0;border-bottom:1px solid #1e293b;">' +
          '<a href="' + n.link + '" target="_blank" rel="noopener" style="color:#e2e8f0;text-decoration:none;font-size:12px;font-weight:600;line-height:1.4;display:block;">' +
            n.title.replace(/&/g, '&amp;').replace(/</g, '&lt;') + ' ↗' +
          '</a>' +
        '</div>'
      )).join('');
    }

    async function loadMarketPulse() {
      try {
        const res = await fetch('/market-pulse');
        const d = await res.json();
        if (!d.ok) return;
        pulseData = d;
        if (d.fearGreed) {
          const fg = document.getElementById('fng-badge');
          fg.textContent = 'F&G: ' + d.fearGreed.value + ' (' + d.fearGreed.label + ')';
          fg.className = 'badge ' + (d.fearGreed.value >= 55 ? 'b-green' : d.fearGreed.value <= 35 ? 'b-red' : 'b-amber');
        }
        if (d.breadth) {
          const br = document.getElementById('breadth-badge');
          br.textContent = (d.breadth.greenPct >= 50 ? '🟢 ' : '🔴 ') + d.breadth.greenPct + '% সবুজ';
          br.className = 'badge ' + (d.breadth.greenPct >= 50 ? 'b-green' : 'b-red');
        }
        renderMovers();
        renderNews();
      } catch {}
    }

    function setScreenerFilter(f) {
      screenerFilter = f;
      ['all', 'crypto', 'bstock', 'pinned', 'buy', 'oversold', 'trending'].forEach((k) => {
        const el = document.getElementById('sf-' + k);
        if (el) el.classList.toggle('active', k === f);
      });
      renderScreener();
    }

    function setScreenerView(v) {
      screenerView = v;
      document.getElementById('view-table-btn')?.classList.toggle('active', v === 'table');
      document.getElementById('view-heat-btn')?.classList.toggle('active', v === 'heatmap');
      renderScreener();
    }

    function togglePin(sym) {
      if (pinnedSyms.includes(sym)) pinnedSyms = pinnedSyms.filter((s) => s !== sym);
      else pinnedSyms.push(sym);
      try { localStorage.setItem('cp_pinned_syms', JSON.stringify(pinnedSyms)); } catch {}
      renderScreener();
    }

    function makeSparkSvg(arr) {
      if (!Array.isArray(arr) || arr.length < 2) return '<span class="sub">--</span>';
      const min = Math.min(...arr), max = Math.max(...arr);
      const span = max - min || 1;
      const w = 54, h = 20;
      const pts = arr.map((v, i) => ((i / (arr.length - 1)) * w).toFixed(1) + ',' + (h - 2 - ((v - min) / span) * (h - 4)).toFixed(1)).join(' ');
      const col = arr[arr.length - 1] >= arr[0] ? '#22c55e' : '#ef4444';
      return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '"><polyline fill="none" stroke="' + col + '" stroke-width="1.8" points="' + pts + '" /></svg>';
    }

    function renderScreener() {
      const container = document.getElementById('scanner-list');
      if (!container) return;
      const q = (document.getElementById('screener-search')?.value || '').trim().toUpperCase();
      const sortBy = document.getElementById('screener-sort')?.value || 'score';

      let list = [...latestMarkets].filter((m) => {
        if (screenerFilter === 'crypto' && m.isBStock) return false;
        if (screenerFilter === 'bstock' && !m.isBStock) return false;
        if (screenerFilter === 'pinned' && !pinnedSyms.includes(m.symbol)) return false;
        if (screenerFilter === 'buy' && !(m.signal?.action || '').includes('BUY')) return false;
        if (screenerFilter === 'oversold' && !(m.indicators?.rsi != null && m.indicators.rsi < 35)) return false;
        if (screenerFilter === 'trending' && !(m.indicators?.adx != null && m.indicators.adx >= 25)) return false;
        if (q) {
          const hay = (m.symbol + ' ' + (m.bStockName || '')).toUpperCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      list.sort((a, b) => {
        const pa = pinnedSyms.includes(a.symbol) ? 1 : 0;
        const pb = pinnedSyms.includes(b.symbol) ? 1 : 0;
        if (pa !== pb) return pb - pa;
        if (sortBy === 'rsi_asc') return (a.indicators?.rsi ?? 999) - (b.indicators?.rsi ?? 999);
        if (sortBy === 'chg_desc') return (b.change24hPct ?? -999) - (a.change24hPct ?? -999);
        if (sortBy === 'adx_desc') return (b.indicators?.adx ?? -1) - (a.indicators?.adx ?? -1);
        if (sortBy === 'price_desc') return (b.price ?? 0) - (a.price ?? 0);
        return ((b.signal?.buyScore || 0) - (a.signal?.buyScore || 0));
      });

      if (list.length === 0) {
        container.innerHTML = '<div class="sub" style="padding:10px;text-align:center;">এই ফিল্টারে কোনো কয়েন/bStock মেলেনি।</div>';
        return;
      }

      if (screenerView === 'heatmap') {
        container.innerHTML = '<div class="hm-grid">' + list.map((m) => {
          const chg = Number(m.change24hPct ?? m.change3Pct ?? 0);
          const isBuy = (m.signal?.action || '').includes('BUY');
          const cls = chg > 0.2 ? 'hm-up' : chg < -0.2 ? 'hm-dn' : 'hm-flat';
          return (
            '<div class="hm-tile ' + cls + '" style="' + (isBuy ? 'box-shadow:0 0 0 1.5px #22c55e;' : '') + '" data-detail-sym="' + m.symbol + '">' +
              '<div style="font-weight:700;color:#fff;font-size:12px;">' + (pinnedSyms.includes(m.symbol) ? '⭐' : '') + m.symbol.replace('USDT', '') + (m.isBStock ? ' 🇺🇸' : '') + '</div>' +
              '<div style="font-size:11px;color:#e2e8f0;margin:2px 0;">' + fmtPrice(m.price) + '</div>' +
              '<div class="' + (chg >= 0 ? 'green' : 'red') + '" style="font-size:11px;font-weight:700;">' + (chg >= 0 ? '+' : '') + chg.toFixed(1) + '%</div>' +
              '<div class="sub" style="font-size:10px;">RSI ' + (m.indicators?.rsi ?? '--') + '</div>' +
            '</div>'
          );
        }).join('') + '</div>';
        return;
      }

      container.innerHTML =
        '<div class="scr-wrap"><table class="scr-table">' +
          '<thead><tr><th>⭐</th><th>কয়েন / টাইপ</th><th>ট্রেন্ড</th><th>দাম</th><th>২৪ঘণ্টা</th><th>RSI</th><th>ADX</th><th>সিগন্যাল</th><th>চার্ট</th></tr></thead>' +
          '<tbody>' +
            list.map((m) => {
              const isPin = pinnedSyms.includes(m.symbol);
              const blocked = m.advice?.blockedByBtc;
              const sigCls = blocked ? 'b-amber' : m.signal.action.includes('BUY') ? 'b-green' : m.signal.action.includes('SELL') ? 'b-red' : 'b-slate';
              const sigLabel = blocked ? '⚠ ব্লক' : m.signal.action;
              const chg = Number(m.change24hPct ?? m.change3Pct ?? 0);
              const rsiVal = m.indicators?.rsi;
              const rsiCls = rsiVal != null ? (rsiVal <= 35 ? 'green' : rsiVal >= 68 ? 'red' : '') : '';
              return (
                '<tr>' +
                  '<td><button type="button" class="pin-btn ' + (isPin ? 'pinned' : '') + '" data-pin-sym="' + m.symbol + '">' + (isPin ? '★' : '☆') + '</button></td>' +
                  '<td style="cursor:pointer;" data-detail-sym="' + m.symbol + '"><strong style="color:#fff;">' + m.symbol.replace('USDT', '') + '</strong> ' +
                    (m.isBStock ? '<span class="badge b-sky" style="font-size:9px;padding:1px 4px;">🇺🇸</span>' : '') +
                    (m.bStockName ? '<div class="sub" style="font-size:10px;">' + m.bStockName + '</div>' : '') +
                  '</td>' +
                  '<td>' + makeSparkSvg(m.spark) + '</td>' +
                  '<td style="font-weight:700;color:#fff;font-variant-numeric:tabular-nums;">' + fmtPrice(m.price) +
                    (showBdt && m.price ? '<div class="sub" style="font-size:10px;">৳' + (m.price * BDT_RATE < 10 ? (m.price * BDT_RATE).toFixed(3) : Math.round(m.price * BDT_RATE).toLocaleString('en-US')) + '</div>' : '') +
                  '</td>' +
                  '<td class="' + (chg >= 0 ? 'green' : 'red') + '" style="font-weight:600;">' + (chg >= 0 ? '+' : '') + chg.toFixed(1) + '%</td>' +
                  '<td class="' + rsiCls + '" style="font-weight:700;">' + (rsiVal ?? '--') + '</td>' +
                  '<td>' + (m.indicators?.adx ?? '--') + '<div class="sub" style="font-size:9px;">' + (m.indicators?.regime || '') + '</div></td>' +
                  '<td><span class="badge ' + sigCls + '">' + sigLabel + '</span></td>' +
                  '<td><button type="button" class="btn btn-dark" style="width:auto;padding:4px 8px;font-size:11px;" data-detail-sym="' + m.symbol + '">📊</button></td>' +
                '</tr>'
              );
            }).join('') +
          '</tbody>' +
        '</table></div>';
    }

    function exportSignalsCsv() {
      const rows = [['Time', 'Symbol', 'Action', 'Price', 'TP1', 'TP2', 'SL', 'RSI', 'Status']];
      for (const s of latestSignals || []) {
        rows.push([s.time || '', s.symbol || '', s.action || '', s.price ?? '', s.tp1 ?? '', s.tp2 ?? '', s.sl ?? '', s.rsi ?? '', s.status || '']);
      }
      const csv = rows.map((r) => r.map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join(String.fromCharCode(10));
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'cryptopulse_signals.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showToast('CSV ফাইল ডাউনলোড হয়েছে!');
    }

    function setBStockCat(cat) {
      activeBStockCat = cat;
      ['all', 'tech', 'etf', 'global'].forEach((c) => {
        const el = document.getElementById('bcat-' + c);
        if (el) el.classList.toggle('active', c === cat);
      });
      renderBStockDirectory();
    }

    function renderBStockDirectory() {
      const box = document.getElementById('bstock-directory');
      if (!box) return;
      const q = (document.getElementById('bstock-search')?.value || '').trim().toUpperCase();
      const filtered = (bstockCatalog || []).filter((b) => {
        if (activeBStockCat !== 'all' && b.cat !== activeBStockCat) return false;
        if (!q) return true;
        return b.symbol.includes(q) || b.ticker.includes(q) || b.name.toUpperCase().includes(q);
      });
      if (filtered.length === 0) {
        box.innerHTML = '<div class="sub" style="padding:8px;">কোনো bStock মেলেনি।</div>';
        return;
      }
      box.innerHTML = filtered.map((b) => {
        const inList = selectedSymbols.includes(b.symbol);
        return (
          '<div class="row" style="padding:6px 4px;border-bottom:1px solid #1e293b;gap:6px;">' +
            '<div style="flex:1;cursor:pointer;" data-detail-sym="' + b.symbol + '">' +
              '<strong style="color:#fff;font-size:13px;">' + b.symbol.replace('USDT', '') + '</strong> ' +
              '<span class="sub">(' + b.name + ')</span>' +
            '</div>' +
            '<button type="button" class="btn btn-dark" style="width:auto;padding:4px 8px;font-size:11px;" data-detail-sym="' + b.symbol + '">চার্ট 📊</button>' +
            (inList
              ? '<button type="button" class="btn btn-dark" style="width:auto;padding:4px 8px;font-size:11px;color:#22c55e;" disabled>✓ যুক্ত</button>'
              : '<button type="button" class="btn btn-blue" style="width:auto;padding:4px 8px;font-size:11px;" data-add-sym="' + b.symbol + '">+ যোগ</button>') +
          '</div>'
        );
      }).join('');
    }

    function addPopularBStocks() {
      const picks = ['SOXSBUSDT', 'NVDABUSDT', 'TSLABUSDT', 'COINBUSDT', 'AMDBUSDT', 'QQQBUSDT'];
      let added = 0;
      for (const s of picks) {
        if (!selectedSymbols.includes(s) && selectedSymbols.length < 15) {
          selectedSymbols.push(s);
          added++;
        }
      }
      dirtySettings = true;
      renderSettingsUI();
      showToast(added > 0 ? (added + 'টি bStock যোগ হয়েছে! নিচে সেভ করুন।') : 'সর্বোচ্চ ১৫টি কয়েন পূর্ণ — আগে কয়েকটি বাদ দিন।');
    }

    async function selectTop15Coins() {
      await loadAllBinanceCoins();
      if (allBinanceCoins.length === 0) return;
      dirtySettings = true;
      selectedSymbols = allBinanceCoins.slice(0, 15).map((c) => c.symbol);
      renderSettingsUI();
      filterBinanceCoins();
      showToast('Top 15 কয়েন সিলেক্ট হয়েছে — "সব সেটিংস সেভ করুন" চাপুন।');
    }

    async function saveSettings() {
      const secret = secretInput.value.trim();
      if (!secret) {
        showToast('আগে ADMIN_SECRET লিখুন।');
        return;
      }
      try { localStorage.setItem('cp_admin_secret', secret); } catch {}
      showToast('সেটিংস সেভ হচ্ছে...');
      try {
        const res = await fetch('/settings?secret=' + encodeURIComponent(secret), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            symbols: selectedSymbols,
            interval: selectedInterval,
            capitalUsdt: parseFloat(document.getElementById('capital-input').value || '100'),
            tradePct: parseFloat(document.getElementById('trade-pct-input').value || '15'),
            publicConfig: {
              binanceRefCode: document.getElementById('pub-ref-input').value.trim(),
              proPriceBdt: document.getElementById('pub-price-input').value.trim() || '499',
              publicTgLink: document.getElementById('pub-tg-input').value.trim(),
              proContactLink: document.getElementById('pub-pro-input').value.trim(),
              publicChannelId: document.getElementById('pub-chan-input').value.trim()
            }
          })
        });
        const d = await res.json();
        if (!d.ok) showToast('ব্যর্থ: ' + (d.error || 'ত্রুটি'));
        else {
          dirtySettings = false;
          showToast(d.message || 'সেভ হয়েছে!');
          loadStatus(false);
        }
      } catch (err) {
        showToast('ত্রুটি: ' + err.message);
      }
    }

    async function markBought(sym, entryPrice, costUsdt, tp1, tp2, sl) {
      const secret = secretInput.value.trim();
      if (!secret) {
        showToast('আগে নিচে ADMIN_SECRET লিখুন।');
        return;
      }
      try { localStorage.setItem('cp_admin_secret', secret); } catch {}
      try {
        const res = await fetch('/my-positions?secret=' + encodeURIComponent(secret), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'buy', symbol: sym, entryPrice, costUsdt, tp1, tp2, sl })
        });
        const d = await res.json();
        if (!d.ok) showToast('ব্যর্থ: ' + (d.error || 'ত্রুটি'));
        else {
          showToast(d.message);
          loadStatus(false);
        }
      } catch (err) {
        showToast('ত্রুটি: ' + err.message);
      }
    }

    async function closeMyPos(sym, closePrice) {
      const secret = secretInput.value.trim();
      if (!secret) {
        showToast('আগে নিচে ADMIN_SECRET লিখুন।');
        return;
      }
      try { localStorage.setItem('cp_admin_secret', secret); } catch {}
      try {
        const res = await fetch('/my-positions?secret=' + encodeURIComponent(secret), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'close', symbol: sym, closePrice })
        });
        const d = await res.json();
        if (!d.ok) showToast('ব্যর্থ: ' + (d.error || 'ত্রুটি'));
        else {
          showToast(d.message);
          loadStatus(false);
        }
      } catch (err) {
        showToast('ত্রুটি: ' + err.message);
      }
    }

    async function trackOutcome(outcome) {
      const secret = secretInput.value.trim();
      if (!secret) {
        showToast('আগে ADMIN_SECRET লিখুন।');
        return;
      }
      try { localStorage.setItem('cp_admin_secret', secret); } catch {}
      try {
        const res = await fetch('/track-trade?secret=' + encodeURIComponent(secret), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ outcome })
        });
        const d = await res.json();
        if (!d.ok) showToast('ব্যর্থ: ' + (d.error || 'ত্রুটি'));
        else {
          showToast('দৈনিক হিসাব রিসেট হয়েছে।');
          loadStatus(false);
        }
      } catch (err) {
        showToast('ত্রুটি: ' + err.message);
      }
    }

    async function loadStatus(manual = false) {
      try {
        const sec = secretInput.value.trim();
        const stUrl = manual && sec ? '/status?live=1' : '/status';
        const res = await fetch(stUrl, sec ? { headers: { 'x-admin-secret': sec } } : {});
        const d = await res.json();
        if (!d.ok) throw new Error(d.error || 'Error');

        document.body.classList.toggle('is-admin', Boolean(d.isAdmin));
        if (d.publicConfig) {
          publicConfig = d.publicConfig;
          document.getElementById('brand-logo-trigger').textContent = d.publicConfig.brandName || 'CryptoPulse AI';
          document.getElementById('pro-price-badge').textContent = 'Pro: ৳' + (d.publicConfig.proPriceBdt || '499') + '/মাস';
          const fBtn = document.getElementById('btn-free-tg');
          const pBtn = document.getElementById('btn-pro-join');
          if (d.publicConfig.publicTgLink) { fBtn.href = d.publicConfig.publicTgLink; fBtn.style.display = 'inline-block'; } else { fBtn.style.display = 'none'; }
          if (d.publicConfig.proContactLink) { pBtn.href = d.publicConfig.proContactLink; pBtn.style.display = 'inline-block'; } else { pBtn.style.display = 'none'; }
          const hasLinks = Boolean(d.publicConfig.publicTgLink || d.publicConfig.proContactLink);
          document.getElementById('pro-setup-hint').style.display = hasLinks ? 'none' : '';
          document.getElementById('pro-vip-card').style.display = (hasLinks || d.isAdmin) ? 'block' : 'none';
        }
        if (d.publicScoreboard) {
          const ps = d.publicScoreboard;
          document.getElementById('ps-winrate').textContent = ps.winRatePct != null ? (ps.winRatePct + '%') : '--';
          document.getElementById('ps-wins').textContent = ps.wins || 0;
          document.getElementById('ps-losses').textContent = ps.losses || 0;
          document.getElementById('ps-vetoed').textContent = ps.vetoedCount || 0;
          document.getElementById('ps-by-coin').innerHTML = (ps.bySymbol && ps.bySymbol.length > 0)
            ? ps.bySymbol.slice(0, 6).map((x) => '<span class="badge b-slate" style="margin:2px;">' + x.symbol.replace('USDT', '') + ': <b>' + x.winRatePct + '%</b> (' + (x.tp1 + x.tp2) + '/' + x.total + ')</span>').join(' ')
            : 'নতুন BUY সিগন্যাল এলে প্রতিটি TP/SL ফলাফল এখানে অটোমেটিক স্বচ্ছভাবে রেকর্ড হবে।';
        }
        const cbEl = document.getElementById('cache-badge');
        if (cbEl) cbEl.textContent = d.servedFromCache ? ('ক্যাশ: ' + (d.cacheAgeSec || 0) + 's আগে') : 'লাইভ ডেটা';

        if (!dirtySettings) {
          selectedSymbols = [...(d.symbols || [])];
          selectedInterval = d.interval || '15m';
          document.getElementById('capital-input').value = d.config.capitalUsdt || 100;
          document.getElementById('trade-pct-input').value = d.config.tradePct || 15;
          if (d.publicConfig) {
            document.getElementById('pub-ref-input').value = d.publicConfig.binanceRefCode || '';
            document.getElementById('pub-price-input').value = d.publicConfig.proPriceBdt || '499';
            document.getElementById('pub-tg-input').value = d.publicConfig.publicTgLink || '';
            document.getElementById('pub-pro-input').value = d.publicConfig.proContactLink || '';
            document.getElementById('pub-chan-input').value = d.publicConfig.publicChannelId || '';
          }
          renderSettingsUI();
        }

        const kvEl = document.getElementById('kv-badge');
        kvEl.textContent = d.kvConnected ? 'KV: যুক্ত' : 'KV: যুক্ত নয়';
        kvEl.className = 'badge ' + (d.kvConnected ? 'b-green' : 'b-red');

        const tgEl = document.getElementById('tg-badge');
        tgEl.textContent = d.telegramConnected ? 'Telegram: চালু' : 'Telegram: সেট নয়';
        tgEl.className = 'badge ' + (d.telegramConnected ? 'b-green' : 'b-slate');

        const aiEl = document.getElementById('ai-badge');
        const hasAi = d.aiProviders && d.aiProviders.length > 0;
        aiEl.textContent = hasAi ? ('AI: ' + d.aiProviders.join('+')) : 'AI: ঐচ্ছিক';
        aiEl.className = 'badge ' + (hasAi ? 'b-green' : 'b-slate');

        document.getElementById('bdt-toggle-btn').textContent = showBdt ? '৳ BDT: চালু' : '৳ BDT: বন্ধ';
        document.getElementById('cap-badge').textContent = 'ব্যালেন্স: ' + fmtUsdBdt(d.config.capitalUsdt) + ' (' + d.config.tradePct + '%)';
        if (d.usMarket) {
          const usEl = document.getElementById('us-mkt-badge');
          usEl.textContent = d.usMarket.label;
          usEl.className = 'badge ' + (d.usMarket.open ? 'b-green' : 'b-amber');
        }

        const btcBox = document.getElementById('btc-guard-banner');
        const g = d.btcGuard || { status: 'CAUTION', label: 'যাচাই হচ্ছে...' };
        btcBox.className = 'banner ' + (g.status === 'SAFE' ? 'safe' : g.status === 'DANGER' ? 'danger' : 'caution');
        document.getElementById('btc-guard-text').textContent = g.label + (g.price ? ' (' + fmtPrice(g.price) + ')' : '');

        if (d.agent) {
          agentState = d.agent;
          const asb = document.getElementById('agent-status-badge');
          asb.textContent = d.agent.paused ? 'এজেন্ট: পজড' : (d.agent.webhookConfigured ? '২-মুখী চ্যাট চালু ✓' : 'এজেন্ট: সক্রিয়');
          asb.className = 'badge ' + (d.agent.paused ? 'b-amber' : 'b-green');
          document.getElementById('btn-auto-ai').textContent = d.agent.autoAiGate ? 'অটো AI: চালু' : 'অটো AI: বন্ধ';
          document.getElementById('btn-pause-agent').textContent = d.agent.paused ? 'চালু করুন ▶' : 'অ্যালার্ট পজ ⏸';
          const statsArr = Object.entries(d.agent.signalStats || {}).filter(([, v]) => (v.total || 0) > 0);
          const totS = statsArr.reduce((s, [, v]) => s + (v.total || 0), 0);
          const winS = statsArr.reduce((s, [, v]) => s + (v.tp1 || 0) + (v.tp2 || 0), 0);
          document.getElementById('winrate-summary').innerHTML = totS > 0
            ? '🧠 অটো সিগন্যাল উইন-রেট: <b class="green">' + Math.round((winS / totS) * 100) + '%</b> (' + winS + '/' + totS + ' জয়) • ' +
              statsArr.slice(0, 4).map(([k, v]) => k.replace('USDT', '') + ' ' + Math.round((((v.tp1 || 0) + (v.tp2 || 0)) / v.total) * 100) + '%').join(' | ')
            : '🧠 অটো সিগন্যাল উইন-রেট: নতুন BUY সিগন্যাল এলেই অটো হিসাব জমবে।';
          const pa = d.agent.priceAlerts || [];
          document.getElementById('alert-count').textContent = pa.length + ' টি';
          document.getElementById('price-alerts-list').innerHTML = pa.length === 0
            ? 'কোনো প্রাইস অ্যালার্ট সেট নেই। (Telegram-এ <code>/alert BTC 95000</code> লিখেও সেট করতে পারবেন)'
            : pa.map((a) => '<div class="row" style="padding:4px 0;border-bottom:1px solid #1e293b;">' +
                '<span><b>' + a.symbol.replace('USDT', '') + '</b> ' + (a.direction === 'below' ? '≤' : '≥') + ' ' + fmtPrice(a.targetPrice) + '</span>' +
                '<button type="button" class="btn btn-dark" style="width:auto;padding:4px 8px;font-size:11px;" data-del-alert="' + a.id + '">মুছুন</button>' +
              '</div>').join('');
        }

        const tt = d.tradeTracker || { winsToday: 0, lossesToday: 0, consecutiveLosses: 0 };
        document.getElementById('tracker-stats').textContent =
          'জয়: ' + tt.winsToday + ' | লস: ' + tt.lossesToday + ' (টানা লস: ' + tt.consecutiveLosses + ')';
        document.getElementById('loss-warning-box').style.display = tt.consecutiveLosses >= 2 ? 'block' : 'none';

        document.getElementById('meta-info').textContent = d.interval + ' চার্ট • ' + d.symbols.length + ' কয়েন';
        document.getElementById('today-count').textContent = 'আজ: ' + (d.signalsToday || 0) + ' টি';

        const marketMap = Object.fromEntries((d.markets || []).map((m) => [m.symbol, m]));

        const myPosKeys = Object.keys(d.myPositions || {});
        const myPosEl = document.getElementById('my-positions-list');
        if (myPosKeys.length === 0) {
          myPosEl.innerHTML = 'এখন কোনো কেনা কয়েন ট্র্যাক করা হচ্ছে না। নিচের যেকোনো BUY কার্ডে <b>"আমি কিনেছি"</b> চাপলে এখানে লাইভ লাভ/লস পাবেন।';
        } else {
          myPosEl.innerHTML = myPosKeys.map((sym) => {
            const p = d.myPositions[sym];
            const cur = marketMap[sym]?.price ?? p.entryPrice;
            const uPnl = p.qty * cur - p.costUsdt;
            const uPct = (uPnl / p.costUsdt) * 100;
            const bar = Math.max(0, Math.min(100, ((cur - p.sl) / (p.tp2 - p.sl)) * 100));
            const hitTp1 = cur >= p.tp1;
            return (
              '<div class="sig-card ' + (uPnl >= 0 ? 'buy' : 'sell') + '">' +
                '<div class="row" style="margin-bottom:4px;">' +
                  '<strong style="color:#fff;font-size:14px;">' + sym.replace('USDT', '/USDT') + '</strong>' +
                  '<span class="' + (uPnl >= 0 ? 'green' : 'red') + '" style="font-weight:700;">' +
                    (uPnl >= 0 ? '+' : '') + fmtUsdBdt(uPnl) + ' (' + (uPct >= 0 ? '+' : '') + uPct.toFixed(2) + '%)' +
                  '</span>' +
                '</div>' +
                '<div class="row sub"><span>কেনা: ' + fmtPrice(p.entryPrice) + '</span><span>এখন: <b style="color:#fff;">' + fmtPrice(cur) + '</b></span></div>' +
                '<div class="bar-bg"><div class="bar-fill" style="width:' + bar.toFixed(1) + '%"></div></div>' +
                '<div class="row sub"><span>SL: <b class="red">' + fmtPrice(p.sl) + '</b></span><span>TP1: <b class="green">' + fmtPrice(p.tp1) + '</b></span><span>TP2: <b class="green">' + fmtPrice(p.tp2) + '</b></span></div>' +
                (hitTp1 ? '<div class="advice-box">🎯 <b>TP1 ছুঁয়েছে!</b> এখন ৫০% বেচে SL এন্ট্রি দামে (' + fmtPrice(p.entryPrice) + ') তুলুন।</div>' : '') +
                '<div class="grid-3" style="margin-top:8px;">' +
                  '<button type="button" class="btn btn-dark" data-detail-sym="' + sym + '">চার্ট 📊</button>' +
                  '<a class="btn btn-dark" href="https://www.binance.com/en/trade/' + sym.replace('USDT', '_USDT') + '?type=spot" target="_blank" rel="noopener">Binance ↗</a>' +
                  '<button type="button" class="btn btn-amber" data-close-pos="' + sym + '" data-close-price="' + cur + '">বিক্রি (ক্লোজ)</button>' +
                '</div>' +
              '</div>'
            );
          }).join('');
        }

        const actives = (d.markets || []).filter((m) => !m.error && d.symbols.includes(m.symbol) && m.signal.action !== 'HOLD');
        const rg = d.riskGate || {};
        const wBadge = document.getElementById('weekly-pnl-badge');
        const wPnl = Number(rg.weeklyPnlUsdt || 0);
        wBadge.textContent = 'সাপ্তাহিক: ' + (wPnl >= 0 ? '+' : '') + fmtUsdBdt(wPnl);
        wBadge.className = 'badge ' + (rg.weeklyDrawdownLocked ? 'b-red' : wPnl >= 0 ? 'b-green' : 'b-amber');
        const heroEl = document.getElementById('hero-action-body');
        const bestBuy = actives.find((m) => m.signal.action.includes('BUY') && !m.advice?.blockedByBtc);
        if (rg.weeklyDrawdownLocked) {
          heroEl.innerHTML = '<b class="red">🛑 সাপ্তাহিক ৫% ড্রডাউন লক চালু!</b> এই সপ্তাহে নতুন BUY বন্ধ রাখা হয়েছে (ক্যাপিটাল সুরক্ষা)।';
        } else if (d.agent?.paused) {
          heroEl.innerHTML = '<b class="amber">⏸ এজেন্ট পজ করা আছে।</b> নতুন অ্যালার্ট পেতে নিচে "চালু করুন" চাপুন।';
        } else if (tt.consecutiveLosses >= 2) {
          heroEl.innerHTML = '<b class="red">🛑 আজ পরপর ২+ লস হয়েছে।</b> আজ আর নতুন এন্ট্রি নেবেন না — বিশ্রাম নিন।';
        } else if (bestBuy && bestBuy.signal.levels) {
          const lv = bestBuy.signal.levels;
          const ord = bestBuy.advice?.recommendedUsdt || 15;
          const riskU = ord * (lv.slPct / 100);
          const gainU = ord * (lv.tp2Pct / 100);
          heroEl.innerHTML = '<div style="margin-bottom:6px;"><b class="green">⭐ সেরা সুযোগ: ' + bestBuy.symbol.replace('USDT', '/USDT') + '</b> (' + bestBuy.signal.action + ')</div>' +
            '<div>সাইজ: <b>' + fmtUsdBdt(ord) + '</b> • ঝুঁকি: <b class="red">-' + fmtUsdBdt(riskU) + '</b> • লক্ষ্য TP2: <b class="green">+' + fmtUsdBdt(gainU) + '</b></div>' +
            '<button type="button" class="btn btn-blue" style="margin-top:8px;" data-detail-sym="' + bestBuy.symbol + '">চার্ট ও AI যাচাই দেখুন 🤖</button>';
        } else {
          heroEl.innerHTML = '✅ <b>অপেক্ষা করুন:</b> এই মুহূর্তে কোনো হাই-কোয়ালিটি এন্ট্রি নেই। শর্ত মিললেই Telegram-এ অ্যালার্ট পাবেন।';
        }
        document.getElementById('active-sig-count').textContent = actives.length + ' টি';
        const actEl = document.getElementById('active-signals');
        if (actives.length === 0) {
          actEl.textContent = 'এই মুহূর্তে কোনো শক্তিশালী BUY/SELL সেটআপ নেই। শর্ত মিললেই Telegram-এ অটো অ্যালার্ট পাবেন।';
        } else {
          actEl.innerHTML = actives.map((m) => {
            const isBuy = m.signal.action.includes('BUY');
            const blocked = m.advice?.blockedByBtc;
            const lv = m.signal.levels;
            const cardCls = blocked ? 'blocked' : isBuy ? 'buy' : 'sell';
            const advCls = blocked ? 'danger' : (m.indicators?.emaTrend === 'বুলিশ ↑' ? '' : 'warn');
            const alreadyTracked = Boolean(d.myPositions && d.myPositions[m.symbol]);
            return (
              '<div class="sig-card ' + cardCls + '">' +
                '<div class="row" style="margin-bottom:5px;">' +
                  '<strong style="color:#fff;font-size:14px;">' + m.symbol.replace('USDT', '/USDT') + '</strong>' +
                  '<span class="badge ' + (blocked ? 'b-amber' : isBuy ? 'b-green' : 'b-red') + '">' +
                    (blocked ? '⛔ BTC ডাম্প ব্লক' : m.signal.action) +
                  '</span>' +
                '</div>' +
                '<div class="sub" style="color:#e2e8f0;font-weight:600;margin-bottom:4px;">' + (m.advice?.grade || '') + '</div>' +
                (lv ? (
                  '<div class="copy-grid">' +
                    '<button type="button" class="copy-pill" data-copy="' + rawPrice(m.price) + '" data-label="এন্ট্রি"><span>এন্ট্রি: <b>' + fmtPrice(m.price) + '</b></span><span>📋</span></button>' +
                    '<button type="button" class="copy-pill" data-copy="' + rawPrice(lv.tp1) + '" data-label="TP1"><span>TP1: <b class="green">' + fmtPrice(lv.tp1) + '</b></span><span>📋</span></button>' +
                    '<button type="button" class="copy-pill" data-copy="' + rawPrice(lv.tp2) + '" data-label="TP2"><span>TP2 (1:' + lv.rr + '): <b class="green">' + fmtPrice(lv.tp2) + '</b></span><span>📋</span></button>' +
                    '<button type="button" class="copy-pill" data-copy="' + rawPrice(lv.sl) + '" data-label="SL"><span>ATR SL: <b class="red">' + fmtPrice(lv.sl) + '</b></span><span>📋</span></button>' +
                  '</div>'
                ) : '') +
                '<div class="advice-box ' + advCls + '">' +
                  '<div><b>করনীয়:</b> ' + (m.advice?.entryPlan || '') + '</div>' +
                  (m.advice?.ocoPlan ? '<div style="margin-top:4px;"><b>OCO প্ল্যান:</b> ' + m.advice.ocoPlan + '</div>' : '') +
                '</div>' +
                '<div class="grid-3" style="margin-top:8px;">' +
                  '<button type="button" class="btn btn-dark" data-detail-sym="' + m.symbol + '">চার্ট ও AI 📊</button>' +
                  '<a class="btn btn-dark" href="' + binanceTradeUrl(m.symbol) + '" target="_blank" rel="noopener">Binance ↗</a>' +
                  (isBuy && !blocked && lv
                    ? (alreadyTracked
                        ? '<button type="button" class="btn btn-dark" disabled>✓ ট্র্যাক হচ্ছে</button>'
                        : '<button type="button" class="btn btn-primary" data-buy-sym="' + m.symbol + '" data-buy-price="' + m.price + '" data-buy-usdt="' + (m.advice?.recommendedUsdt || 15) + '" data-buy-tp1="' + lv.tp1 + '" data-buy-tp2="' + lv.tp2 + '" data-buy-sl="' + lv.sl + '">আমি কিনেছি ✓</button>')
                    : '<button type="button" class="btn btn-dark" data-copy="' + rawPrice(m.price) + '" data-label="দাম">দাম কপি</button>') +
                '</div>' +
              '</div>'
            );
          }).join('');
        }

        function renderMarketRow(m) {
          const blocked = m.advice?.blockedByBtc;
          const sigCls = blocked ? 'b-amber' : m.signal.action.includes('BUY') ? 'b-green' : m.signal.action.includes('SELL') ? 'b-red' : 'b-slate';
          const sigLabel = blocked ? '⚠ ঝুঁকিপূর্ণ' : m.signal.action;
          return (
            '<div class="coin-row" data-detail-sym="' + m.symbol + '">' +
              '<div><strong style="color:#fff;">' + m.symbol.replace('USDT', '') + '</strong> ' +
                (m.bStockName ? '<span class="sub">(' + m.bStockName + ')</span> ' : '<span class="sub">/USDT</span> ') +
                '<span class="sub">• চার্ট 📊</span>' +
                '<div class="sub">RSI ' + (m.indicators.rsi ?? '--') + ' • EMA ' + (m.indicators.emaTrend || '--') + ' • ATR ' + (m.indicators.atrPct ?? '--') + '%</div>' +
                '<div class="sub">ADX ' + (m.indicators.adx ?? '--') + (m.htf ? ' • ' + m.htf.tf + ' ' + (m.htf.trend === 'UP' ? 'আপ ✅' : m.htf.trend === 'WEAK' ? 'দুর্বল ⚠️' : 'ডাউন ❌') : '') + '</div>' +
                ((m.signal.htfBlocked || m.signal.volBlocked || m.signal.candleBlocked || m.signal.resBlocked || m.signal.pumpBlocked) ? '<div class="sub" style="color:#fbbf24;">⛔ ' + String(m.signal.reason).replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</div>' : '') +
              '</div>' +
              '<div style="text-align:right;">' +
                '<div style="font-weight:700;color:#fff;font-variant-numeric:tabular-nums;">' + fmtPrice(m.price) + '</div>' +
                '<span class="badge ' + sigCls + '" style="margin-top:2px;">' + sigLabel + '</span>' +
              '</div>' +
            '</div>'
          );
        }

        const watchMarkets = (d.markets || []).filter((m) => d.symbols.includes(m.symbol));
        latestMarkets = watchMarkets;
        latestSignals = d.recentSignals || [];
        const bstockMarkets = watchMarkets.filter((m) => m.isBStock);
        renderScreener();

        document.getElementById('bstock-count-badge').textContent = 'ওয়াচলিস্ট: ' + bstockMarkets.length + ' টি';
        document.getElementById('bstock-watchlist-list').innerHTML = bstockMarkets.length > 0
          ? bstockMarkets.map(renderMarketRow).join('')
          : 'ওয়াচলিস্টে এখনো কোনো bStock যোগ করা হয়নি। নিচের তালিকা থেকে যেকোনো bStock-এ <b>চার্ট</b> দেখুন বা <b>+ যোগ</b> করুন।';

        if (Array.isArray(d.bstockCatalog)) {
          bstockCatalog = d.bstockCatalog;
          renderBStockDirectory();
        }

        const histEl = document.getElementById('history-list');
        if (!d.recentSignals || d.recentSignals.length === 0) {
          histEl.textContent = 'এখনো কোনো সিগন্যাল জেনারেট হয়নি।';
        } else {
          histEl.innerHTML = d.recentSignals.slice(0, 15).map((s) => {
            const isBuy = s.action.includes('BUY');
            return (
              '<div class="coin-row" data-detail-sym="' + s.symbol + '">' +
                '<div><span class="badge ' + (s.action === 'AI_VETOED' ? 'b-amber' : isBuy ? 'b-green' : 'b-red') + '">' + s.action + '</span> ' +
                (s.status && s.status !== 'INFO' && s.status !== 'OPEN' ? '<span class="badge b-slate">' + s.status + '</span> ' : '') +
                '<b>' + s.symbol.replace('USDT', '') + '</b> @ ' + fmtPrice(s.price) +
                  '<div class="sub">TP1: ' + fmtPrice(s.tp1) + ' | SL: ' + fmtPrice(s.sl) + '</div>' +
                '</div>' +
                '<div style="text-align:right;">' +
                  '<div class="sub">' + new Date(s.time).toLocaleTimeString('bn-BD') + '</div>' +
                  '<button type="button" class="btn btn-dark" style="width:auto;padding:3px 7px;font-size:10px;margin-top:3px;" data-share-sig="' + s.symbol + '|' + s.action + '|' + (s.price || 0) + '|' + (s.tp2 || s.tp1 || 0) + '|' + (s.sl || 0) + '">📸 শেয়ার</button>' +
                '</div>' +
              '</div>'
            );
          }).join('');
        }

        countdown = 15;
        if (manual) showToast('লাইভ ডেটা আপডেট হয়েছে!');
      } catch (err) {
        showToast('ত্রুটি: ' + err.message);
      }
    }

    async function toggleAgentFlag(field) {
      const secret = secretInput.value.trim();
      if (!secret) { showToast('আগে ADMIN_SECRET লিখুন।'); return; }
      const payload = field === 'autoAiGate'
        ? { autoAiGate: !agentState.autoAiGate }
        : { agentPaused: !agentState.paused };
      try {
        const res = await fetch('/agent-toggle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-admin-secret': secret },
          body: JSON.stringify(payload)
        });
        const d = await res.json();
        showToast(d.ok ? d.message : ('ব্যর্থ: ' + (d.error || 'ত্রুটি')));
        if (d.ok) loadStatus(false);
      } catch (err) {
        showToast('ত্রুটি: ' + err.message);
      }
    }

    async function addPriceAlertUI() {
      const secret = secretInput.value.trim();
      if (!secret) { showToast('আগে ADMIN_SECRET লিখুন।'); return; }
      const sym = document.getElementById('alert-sym').value.trim();
      const targetPrice = parseFloat(document.getElementById('alert-price').value);
      if (!sym || !targetPrice) { showToast('কয়েন ও টার্গেট দাম দিন।'); return; }
      try {
        const res = await fetch('/price-alerts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-admin-secret': secret },
          body: JSON.stringify({ symbol: sym, targetPrice })
        });
        const d = await res.json();
        showToast(d.ok ? d.message : ('ব্যর্থ: ' + (d.error || 'ত্রুটি')));
        if (d.ok) {
          document.getElementById('alert-sym').value = '';
          document.getElementById('alert-price').value = '';
          loadStatus(false);
        }
      } catch (err) {
        showToast('ত্রুটি: ' + err.message);
      }
    }

    async function deletePriceAlertUI(id) {
      const secret = secretInput.value.trim();
      if (!secret) { showToast('আগে ADMIN_SECRET লিখুন।'); return; }
      try {
        const res = await fetch('/price-alerts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-admin-secret': secret },
          body: JSON.stringify({ action: 'delete', id })
        });
        const d = await res.json();
        if (d.ok) { showToast(d.message); loadStatus(false); }
      } catch {}
    }

    async function runAction(endpoint) {
      const secret = secretInput.value.trim();
      if (!secret) {
        showToast('আগে ADMIN_SECRET লিখুন।');
        return;
      }
      try { localStorage.setItem('cp_admin_secret', secret); } catch {}
      showToast('কাজ চলছে...');
      try {
        const res = await fetch(endpoint + '?secret=' + encodeURIComponent(secret));
        const d = await res.json();
        if (!d.ok) showToast('ব্যর্থ: ' + (d.error || 'ত্রুটি'));
        else {
          showToast(d.message || ('স্ক্যান সম্পন্ন! নতুন অ্যালার্ট: ' + (d.result?.alertsSentCount ?? 0) + 'টি'));
          loadStatus(false);
        }
      } catch (err) {
        showToast('ত্রুটি: ' + err.message);
      }
    }

    document.addEventListener('click', (e) => {
      const copyBtn = e.target.closest('[data-copy]');
      if (copyBtn) {
        copyText(copyBtn.getAttribute('data-copy'), copyBtn.getAttribute('data-label') || 'মান');
        return;
      }
      const buyBtn = e.target.closest('[data-buy-sym]');
      if (buyBtn) {
        markBought(
          buyBtn.getAttribute('data-buy-sym'),
          parseFloat(buyBtn.getAttribute('data-buy-price')),
          parseFloat(buyBtn.getAttribute('data-buy-usdt')),
          parseFloat(buyBtn.getAttribute('data-buy-tp1')),
          parseFloat(buyBtn.getAttribute('data-buy-tp2')),
          parseFloat(buyBtn.getAttribute('data-buy-sl'))
        );
        return;
      }
      const closeBtn = e.target.closest('[data-close-pos]');
      if (closeBtn) {
        closeMyPos(
          closeBtn.getAttribute('data-close-pos'),
          parseFloat(closeBtn.getAttribute('data-close-price'))
        );
        return;
      }
      const remBtn = e.target.closest('[data-remove-sym]');
      if (remBtn) {
        removeCoin(remBtn.getAttribute('data-remove-sym'));
        return;
      }
      const addItem = e.target.closest('[data-add-sym]');
      if (addItem) {
        addCoin(addItem.getAttribute('data-add-sym'));
        return;
      }
      const dmTfBtn = e.target.closest('[data-dm-tf]');
      if (dmTfBtn) {
        openCoinDetail(activeDetailSymbol, dmTfBtn.getAttribute('data-dm-tf'));
        return;
      }
      const shareBtn = e.target.closest('[data-share-sig]');
      if (shareBtn) {
        const parts = shareBtn.getAttribute('data-share-sig').split('|');
        downloadTradeShareCard(parts[0], parts[1], parseFloat(parts[2]), parseFloat(parts[3]), parseFloat(parts[4]));
        return;
      }
      const pinBtn = e.target.closest('[data-pin-sym]');
      if (pinBtn) {
        togglePin(pinBtn.getAttribute('data-pin-sym'));
        return;
      }
      const delAlertBtn = e.target.closest('[data-del-alert]');
      if (delAlertBtn) {
        deletePriceAlertUI(delAlertBtn.getAttribute('data-del-alert'));
        return;
      }
      const detailEl = e.target.closest('[data-detail-sym]');
      if (detailEl) {
        openCoinDetail(detailEl.getAttribute('data-detail-sym'));
      }
    });

    document.getElementById('detail-modal').addEventListener('click', (e) => {
      if (e.target.id === 'detail-modal') closeDetailModal();
    });

    applyLangUI();
    loadStatus(false);
    loadMarketPulse();
    setInterval(() => {
      countdown -= 1;
      if (countdown <= 0) {
        countdown = 15;
        loadStatus(false);
      }
      document.getElementById('auto-refresh-badge').textContent = 'অটো-রিফ্রেশ: ' + countdown + 's';
    }, 1000);
  </script>
</body>
</html>`;
}
