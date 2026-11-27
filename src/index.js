/**
 * CryptoPulse TA Bot — 24/7 Cloudflare Worker (Zero Dependencies)
 * ----------------------------------------------------------------
 * মোবাইল ব্রাউজার থেকেই Cloudflare Workers-এ পেস্ট করে ডিপ্লয়যোগ্য।
 * Features:
 *  - Technical Analysis: RSI (14), EMA 9, EMA 21, Bollinger Bands (20, 2)
 *  - Small Regular Profit Strategy: Take-Profit, Stop-Loss, Trailing Stop
 *  - Safety: Binance Spot Testnet by default + Daily Max Loss Kill-Switch
 *  - Persistence: Cloudflare KV (Binding name: BOT_STATE)
 *  - Alerts: Telegram Bot notifications on Buy / Sell / Daily Limit
 *
 * Required Secrets (Cloudflare Dashboard -> Settings -> Variables and Secrets):
 *  - BINANCE_API_KEY       (Secret)
 *  - BINANCE_API_SECRET    (Secret)
 *  - ADMIN_SECRET          (Secret - protects /run and /reset-daily endpoints)
 *
 * Optional Secrets (for Telegram notifications):
 *  - TELEGRAM_BOT_TOKEN    (Secret)
 *  - TELEGRAM_CHAT_ID      (Text/Secret)
 *
 * Optional Text Variables (defaults shown below):
 *  - USE_TESTNET           = "true"     ("false" for live Binance Spot)
 *  - SYMBOL                = "BTCUSDT"
 *  - INTERVAL              = "5m"
 *  - ORDER_SIZE_USDT       = "25"       (USDT per trade)
 *  - TAKE_PROFIT_PCT       = "0.8"      (+0.8% small regular profit)
 *  - STOP_LOSS_PCT         = "0.5"      (-0.5% stop loss)
 *  - TRAILING_STOP         = "true"
 *  - RSI_BUY               = "35"
 *  - RSI_SELL              = "68"
 *  - MAX_DAILY_LOSS_USDT   = "10"       (Auto-pause bot if daily loss hits -$10)
 */

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (path === '/' || path === '/status') {
        const cfg = getConfig(env);
        const state = await loadState(env);
        const market = await fetchMarketSnapshot(cfg);
        return jsonResponse({
          ok: true,
          bot: 'CryptoPulse TA Bot (Cloudflare Worker)',
          mode: cfg.useTestnet ? 'TESTNET (Safe Demo)' : 'LIVE SPOT',
          symbol: cfg.symbol,
          interval: cfg.interval,
          kvConnected: Boolean(env.BOT_STATE),
          price: market.price,
          indicators: market.indicators,
          signal: market.signal,
          position: state.position,
          dailyPnlUsdt: Number((state.dailyPnlUsdt || 0).toFixed(4)),
          dailyPaused: Boolean(state.dailyPaused),
          tradesToday: state.tradesToday || 0,
          lastRunAt: state.lastRunAt || null,
          lastAction: state.lastAction || 'No trades yet'
        });
      }

      if (path === '/run') {
        if (!isAuthorized(url, env)) {
          return jsonResponse({ ok: false, error: 'Unauthorized: invalid or missing ?secret=...' }, 401);
        }
        const result = await runTradingCycle(env);
        return jsonResponse({ ok: true, result });
      }

      if (path === '/reset-daily') {
        if (!isAuthorized(url, env)) {
          return jsonResponse({ ok: false, error: 'Unauthorized: invalid or missing ?secret=...' }, 401);
        }
        const state = await loadState(env);
        state.dailyPnlUsdt = 0;
        state.dailyPaused = false;
        state.tradesToday = 0;
        state.dayKey = utcDayKey();
        await saveState(env, state);
        return jsonResponse({ ok: true, message: 'Daily P&L and pause status reset.' });
      }

      return jsonResponse({
        ok: false,
        error: 'Not Found',
        endpoints: ['/status', '/run?secret=YOUR_ADMIN_SECRET', '/reset-daily?secret=YOUR_ADMIN_SECRET']
      }, 404);
    } catch (err) {
      return jsonResponse({ ok: false, error: err.message || String(err) }, 500);
    }
  },

  // Runs automatically on Cloudflare Cron Trigger (e.g. */5 * * * *)
  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      runTradingCycle(env).catch(async (err) => {
        console.error('Scheduled cycle error:', err);
        await sendTelegram(env, `⚠️ <b>CryptoPulse Bot Error</b>\n${err.message || String(err)}`);
      })
    );
  }
};

// ---------------- CONFIGURATION ----------------
function getConfig(env) {
  const useTestnet = String(env.USE_TESTNET ?? 'true').toLowerCase() !== 'false';
  return {
    useTestnet,
    baseUrl: useTestnet ? 'https://testnet.binance.vision' : 'https://api.binance.com',
    symbol: (env.SYMBOL || 'BTCUSDT').toUpperCase(),
    interval: env.INTERVAL || '5m',
    orderSizeUsdt: Math.max(10, parseFloat(env.ORDER_SIZE_USDT || '25')),
    tpPct: Math.max(0.2, parseFloat(env.TAKE_PROFIT_PCT || '0.8')),
    slPct: Math.max(0.2, parseFloat(env.STOP_LOSS_PCT || '0.5')),
    trailingStop: String(env.TRAILING_STOP ?? 'true').toLowerCase() !== 'false',
    rsiBuy: parseFloat(env.RSI_BUY || '35'),
    rsiSell: parseFloat(env.RSI_SELL || '68'),
    maxDailyLossUsdt: Math.max(1, parseFloat(env.MAX_DAILY_LOSS_USDT || '10')),
    apiKey: env.BINANCE_API_KEY || '',
    apiSecret: env.BINANCE_API_SECRET || ''
  };
}

function isAuthorized(url, env) {
  if (!env.ADMIN_SECRET) return true; // If user didn't set ADMIN_SECRET, allow for initial testing
  return url.searchParams.get('secret') === env.ADMIN_SECRET;
}

function utcDayKey() {
  return new Date().toISOString().slice(0, 10);
}

// ---------------- KV STATE HELPERS ----------------
const STATE_KEY = 'cryptopulse_bot_state_v1';

async function loadState(env) {
  const defaults = {
    position: null,
    dayKey: utcDayKey(),
    dailyPnlUsdt: 0,
    dailyPaused: false,
    tradesToday: 0,
    lastRunAt: null,
    lastAction: null
  };
  if (!env.BOT_STATE) return defaults;
  try {
    const raw = await env.BOT_STATE.get(STATE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (parsed.dayKey !== utcDayKey()) {
      parsed.dayKey = utcDayKey();
      parsed.dailyPnlUsdt = 0;
      parsed.dailyPaused = false;
      parsed.tradesToday = 0;
    }
    return { ...defaults, ...parsed };
  } catch {
    return defaults;
  }
}

async function saveState(env, state) {
  if (!env.BOT_STATE) return;
  await env.BOT_STATE.put(STATE_KEY, JSON.stringify(state));
}

// ---------------- CORE TRADING CYCLE ----------------
async function runTradingCycle(env) {
  const cfg = getConfig(env);
  if (!cfg.apiKey || !cfg.apiSecret) {
    throw new Error('BINANCE_API_KEY এবং BINANCE_API_SECRET সেট করা হয়নি।');
  }

  const state = await loadState(env);
  state.lastRunAt = new Date().toISOString();

  if (state.dailyPaused) {
    state.lastAction = 'Paused: Daily Max Loss reached';
    await saveState(env, state);
    return { status: 'PAUSED_DAILY_LOSS', dailyPnlUsdt: state.dailyPnlUsdt };
  }

  const market = await fetchMarketSnapshot(cfg);
  const { price, indicators, signal } = market;

  // 1. If we hold an open position -> check TP / SL / Trailing Stop / TA Sell
  if (state.position) {
    const pos = state.position;
    if (price > pos.peakPrice) pos.peakPrice = price;

    const pnlPct = ((price - pos.entryPrice) / pos.entryPrice) * 100;
    const dropFromPeakPct = ((pos.peakPrice - price) / pos.peakPrice) * 100;

    let sellReason = null;
    if (pnlPct >= cfg.tpPct) {
      sellReason = `Take-Profit (+${pnlPct.toFixed(2)}%)`;
    } else if (pnlPct <= -cfg.slPct) {
      sellReason = `Stop-Loss (${pnlPct.toFixed(2)}%)`;
    } else if (cfg.trailingStop && pnlPct >= cfg.tpPct * 0.5 && dropFromPeakPct >= Math.max(0.25, cfg.tpPct * 0.35)) {
      sellReason = `Trailing Stop (+${pnlPct.toFixed(2)}%)`;
    } else if (signal.action === 'SELL' && pnlPct > 0.15) {
      sellReason = `TA Sell (${signal.reason}, +${pnlPct.toFixed(2)}%)`;
    }

    if (sellReason) {
      const order = await placeMarketSell(cfg, pos.qty);
      const exitUsdt = parseFloat(order.cummulativeQuoteQty || String(pos.qty * price));
      const pnlUsdt = exitUsdt - pos.costUsdt;

      state.dailyPnlUsdt = (state.dailyPnlUsdt || 0) + pnlUsdt;
      state.tradesToday = (state.tradesToday || 0) + 1;
      state.position = null;
      state.lastAction = `SELL @ ${price} | ${sellReason} | P&L: ${pnlUsdt >= 0 ? '+' : ''}$${pnlUsdt.toFixed(2)}`;

      if (state.dailyPnlUsdt <= -cfg.maxDailyLossUsdt) {
        state.dailyPaused = true;
      }

      await saveState(env, state);
      await sendTelegram(
        env,
        `${pnlUsdt >= 0 ? '✅' : '🛑'} <b>SELL ${cfg.symbol}</b> (${cfg.useTestnet ? 'Testnet' : 'LIVE'})\n` +
          `দাম: $${price.toFixed(2)}\nকারণ: ${sellReason}\nলাভ/লস: <b>${pnlUsdt >= 0 ? '+' : ''}$${pnlUsdt.toFixed(2)}</b>\n` +
          `আজকের মোট P&L: $${state.dailyPnlUsdt.toFixed(2)}` +
          (state.dailyPaused ? '\n⚠️ দৈনিক সর্বোচ্চ লস লিমিট ছুঁয়েছে — বট আজকের মতো পজ করা হয়েছে।' : '')
      );
      return { status: 'SOLD', price, sellReason, pnlUsdt };
    }

    state.lastAction = `HOLD @ ${price} (Unrealized: ${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%)`;
    await saveState(env, state);
    return { status: 'HOLDING', price, pnlPct: Number(pnlPct.toFixed(2)), indicators };
  }

  // 2. No open position -> check TA Buy signal
  if (signal.action === 'BUY') {
    const order = await placeMarketBuy(cfg, cfg.orderSizeUsdt);
    const executedQty = parseFloat(order.executedQty || '0');
    const spentUsdt = parseFloat(order.cummulativeQuoteQty || String(cfg.orderSizeUsdt));
    const entryPrice = executedQty > 0 ? spentUsdt / executedQty : price;

    state.position = {
      qty: executedQty,
      entryPrice,
      peakPrice: entryPrice,
      costUsdt: spentUsdt,
      openedAt: new Date().toISOString(),
      reason: signal.reason
    };
    state.lastAction = `BUY ${executedQty} @ ${entryPrice.toFixed(2)} (${signal.reason})`;
    await saveState(env, state);

    await sendTelegram(
      env,
      `🟢 <b>BUY ${cfg.symbol}</b> (${cfg.useTestnet ? 'Testnet' : 'LIVE'})\n` +
        `দাম: $${entryPrice.toFixed(2)}\nপরিমাণ: ${executedQty}\nখরচ: $${spentUsdt.toFixed(2)}\n` +
        `কারণ: ${signal.reason}\nRSI: ${indicators.rsi} | TP: +${cfg.tpPct}% | SL: -${cfg.slPct}%`
    );
    return { status: 'BOUGHT', entryPrice, executedQty, reason: signal.reason };
  }

  state.lastAction = `WAIT @ ${price} (RSI: ${indicators.rsi})`;
  await saveState(env, state);
  return { status: 'WAITING', price, indicators, signal };
}

// ---------------- TECHNICAL ANALYSIS ----------------
async function fetchMarketSnapshot(cfg) {
  const url = `${cfg.baseUrl}/api/v3/klines?symbol=${cfg.symbol}&interval=${cfg.interval}&limit=100`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Binance Klines error: HTTP ${res.status}`);
  const raw = await res.json();
  const closes = raw.map((k) => parseFloat(k[4]));
  const idx = closes.length - 1;
  const price = closes[idx];

  const ema9Arr = calcEMA(closes, 9);
  const ema21Arr = calcEMA(closes, 21);
  const rsiArr = calcRSI(closes, 14);
  const bb = calcBollinger(closes, 20, 2);

  const ema9 = ema9Arr[idx];
  const ema21 = ema21Arr[idx];
  const rsi = rsiArr[idx];
  const bbLow = bb.lower[idx];
  const bbUp = bb.upper[idx];

  let action = 'HOLD';
  let reason = 'No signal';

  if (rsi != null && bbLow != null && ema9 != null && ema21 != null) {
    if (rsi <= cfg.rsiBuy || (price <= bbLow * 1.001 && rsi <= cfg.rsiBuy + 8)) {
      action = 'BUY';
      reason = `RSI=${rsi.toFixed(1)} Oversold / BB Lower Bounce`;
    } else if (rsi >= cfg.rsiSell || price >= bbUp) {
      action = 'SELL';
      reason = `RSI=${rsi.toFixed(1)} Overbought / BB Upper Touch`;
    }
  }

  return {
    price,
    indicators: {
      rsi: rsi != null ? Number(rsi.toFixed(2)) : null,
      ema9: ema9 != null ? Number(ema9.toFixed(2)) : null,
      ema21: ema21 != null ? Number(ema21.toFixed(2)) : null,
      bbUpper: bbUp != null ? Number(bbUp.toFixed(2)) : null,
      bbLower: bbLow != null ? Number(bbLow.toFixed(2)) : null
    },
    signal: { action, reason }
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

// ---------------- BINANCE SIGNED REST ORDERS ----------------
async function hmacSha256Hex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function signedBinancePost(cfg, path, params) {
  const qs = new URLSearchParams({
    ...params,
    recvWindow: '10000',
    timestamp: String(Date.now())
  }).toString();
  const signature = await hmacSha256Hex(cfg.apiSecret, qs);
  const res = await fetch(`${cfg.baseUrl}${path}?${qs}&signature=${signature}`, {
    method: 'POST',
    headers: { 'X-MBX-APIKEY': cfg.apiKey }
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(`Binance Order Error (${res.status}): ${data.msg || JSON.stringify(data)}`);
  }
  return data;
}

async function placeMarketBuy(cfg, quoteOrderQtyUsdt) {
  return signedBinancePost(cfg, '/api/v3/order', {
    symbol: cfg.symbol,
    side: 'BUY',
    type: 'MARKET',
    quoteOrderQty: quoteOrderQtyUsdt.toFixed(2)
  });
}

async function placeMarketSell(cfg, rawQty) {
  // Fetch symbol LOT_SIZE stepSize so Binance never rejects quantity precision
  const infoRes = await fetch(`${cfg.baseUrl}/api/v3/exchangeInfo?symbol=${cfg.symbol}`);
  let qtyStr = rawQty.toFixed(5);
  if (infoRes.ok) {
    const info = await infoRes.json();
    const lotFilter = info.symbols?.[0]?.filters?.find((f) => f.filterType === 'LOT_SIZE');
    if (lotFilter && lotFilter.stepSize) {
      const step = parseFloat(lotFilter.stepSize);
      const precision = Math.max(0, Math.round(-Math.log10(step)));
      const floored = Math.floor(rawQty / step) * step;
      qtyStr = floored.toFixed(precision);
    }
  }
  return signedBinancePost(cfg, '/api/v3/order', {
    symbol: cfg.symbol,
    side: 'SELL',
    type: 'MARKET',
    quantity: qtyStr
  });
}

// ---------------- TELEGRAM ALERTS ----------------
async function sendTelegram(env, htmlText) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;
  try {
    await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: env.TELEGRAM_CHAT_ID,
        text: htmlText,
        parse_mode: 'HTML'
      })
    });
  } catch (err) {
    console.error('Telegram send failed:', err);
  }
}

function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj, null, 2), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  });
}
