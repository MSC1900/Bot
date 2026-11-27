/**
 * CryptoPulse TA Bot v2 — 24/7 Cloudflare Worker + Mobile Bangla Live Dashboard + Telegram Alerts
 * -----------------------------------------------------------------------------------------------
 * GitHub-এর `src/index.js` ফাইলে পেস্ট করে Commit করলেই Cloudflare অটো-ডিপ্লয় করবে।
 *
 * Endpoints:
 *  - GET /                                    -> মোবাইল-ফ্রেন্ডলি বাংলা লাইভ ড্যাশবোর্ড
 *  - GET /status                              -> লাইভ JSON স্ট্যাটাস
 *  - GET /run?secret=ADMIN_SECRET             -> ম্যানুয়ালি ১ বার ট্রেডিং সাইকেল চালান
 *  - GET /test-telegram?secret=ADMIN_SECRET   -> Telegram অ্যালার্ট টেস্ট মেসেজ পাঠান
 *  - GET /reset-daily?secret=ADMIN_SECRET     -> দৈনিক লস পজ রিসেট করুন
 */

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

      if (path === '/status') {
        const cfg = getConfig(env);
        const state = await loadState(env);
        const market = await fetchMarketSnapshot(cfg);
        return jsonResponse({
          ok: true,
          bot: 'CryptoPulse TA Bot v2',
          mode: cfg.useTestnet ? 'TESTNET' : 'LIVE',
          symbol: cfg.symbol,
          interval: cfg.interval,
          kvConnected: Boolean(env.BOT_STATE),
          telegramConnected: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID),
          config: {
            orderSizeUsdt: cfg.orderSizeUsdt,
            tpPct: cfg.tpPct,
            slPct: cfg.slPct,
            trailingStop: cfg.trailingStop,
            rsiBuy: cfg.rsiBuy,
            rsiSell: cfg.rsiSell,
            maxDailyLossUsdt: cfg.maxDailyLossUsdt
          },
          price: market.price,
          indicators: market.indicators,
          signal: market.signal,
          position: state.position,
          dailyPnlUsdt: Number((state.dailyPnlUsdt || 0).toFixed(4)),
          dailyPaused: Boolean(state.dailyPaused),
          tradesToday: state.tradesToday || 0,
          recentTrades: state.recentTrades || [],
          lastRunAt: state.lastRunAt || null,
          lastAction: state.lastAction || 'এখনো কোনো ট্রেড হয়নি'
        });
      }

      if (path === '/run') {
        if (!isAuthorized(url, env)) {
          return jsonResponse({ ok: false, error: 'ভুল ADMIN_SECRET দেওয়া হয়েছে।' }, 401);
        }
        const result = await runTradingCycle(env);
        return jsonResponse({ ok: true, result });
      }

      if (path === '/test-telegram') {
        if (!isAuthorized(url, env)) {
          return jsonResponse({ ok: false, error: 'ভুল ADMIN_SECRET দেওয়া হয়েছে।' }, 401);
        }
        if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
          return jsonResponse({
            ok: false,
            error: 'Cloudflare Settings-এ TELEGRAM_BOT_TOKEN এবং TELEGRAM_CHAT_ID যুক্ত করা হয়নি।'
          }, 400);
        }
        const cfg = getConfig(env);
        const sent = await sendTelegram(
          env,
          `🔔 <b>CryptoPulse TA Bot সংযুক্ত হয়েছে!</b>\n` +
            `মোড: <b>${cfg.useTestnet ? 'TESTNET (Demo)' : 'LIVE SPOT'}</b>\n` +
            `পেয়ার: <b>${cfg.symbol}</b> | TP: +${cfg.tpPct}% | SL: -${cfg.slPct}%\n` +
            `এখন থেকে প্রতিটি Buy/Sell অ্যালার্ট এখানে পাবেন।`
        );
        if (!sent.ok) {
          return jsonResponse({ ok: false, error: sent.error || 'Telegram API ব্যর্থ হয়েছে।' }, 500);
        }
        return jsonResponse({ ok: true, message: 'Telegram টেস্ট মেসেজ সফলভাবে পাঠানো হয়েছে!' });
      }

      if (path === '/reset-daily') {
        if (!isAuthorized(url, env)) {
          return jsonResponse({ ok: false, error: 'ভুল ADMIN_SECRET দেওয়া হয়েছে।' }, 401);
        }
        const state = await loadState(env);
        state.dailyPnlUsdt = 0;
        state.dailyPaused = false;
        state.tradesToday = 0;
        state.dayKey = utcDayKey();
        await saveState(env, state);
        return jsonResponse({ ok: true, message: 'দৈনিক P&L এবং পজ রিসেট করা হয়েছে।' });
      }

      return jsonResponse({ ok: false, error: 'Not Found' }, 404);
    } catch (err) {
      return jsonResponse({ ok: false, error: err.message || String(err) }, 500);
    }
  },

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
  if (!env.ADMIN_SECRET) return true;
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
    recentTrades: [],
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
    if (!Array.isArray(parsed.recentTrades)) parsed.recentTrades = [];
    return { ...defaults, ...parsed };
  } catch {
    return defaults;
  }
}

async function saveState(env, state) {
  if (!env.BOT_STATE) return;
  await env.BOT_STATE.put(STATE_KEY, JSON.stringify(state));
}

function pushTradeHistory(state, entry) {
  if (!Array.isArray(state.recentTrades)) state.recentTrades = [];
  state.recentTrades.unshift(entry);
  if (state.recentTrades.length > 15) state.recentTrades.pop();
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

  // 1. Open Position -> Check TP / SL / Trailing Stop / TA Sell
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

      pushTradeHistory(state, {
        time: new Date().toISOString(),
        side: 'SELL',
        symbol: cfg.symbol,
        price,
        qty: pos.qty,
        reason: sellReason,
        pnlUsdt: Number(pnlUsdt.toFixed(4)),
        pnlPct: Number(pnlPct.toFixed(2))
      });

      if (state.dailyPnlUsdt <= -cfg.maxDailyLossUsdt) {
        state.dailyPaused = true;
      }

      await saveState(env, state);
      await sendTelegram(
        env,
        `${pnlUsdt >= 0 ? '✅' : '🛑'} <b>SELL ${cfg.symbol}</b> (${cfg.useTestnet ? 'Testnet' : 'LIVE'})\n` +
          `দাম: $${price.toFixed(2)}\nকারণ: ${sellReason}\nলাভ/লস: <b>${pnlUsdt >= 0 ? '+' : ''}$${pnlUsdt.toFixed(2)} (${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%)</b>\n` +
          `আজকের মোট P&L: $${state.dailyPnlUsdt.toFixed(2)}` +
          (state.dailyPaused ? '\n⚠️ দৈনিক সর্বোচ্চ লস লিমিট ছুঁয়েছে — বট আজকের মতো পজ করা হয়েছে।' : '')
      );
      return { status: 'SOLD', price, sellReason, pnlUsdt };
    }

    state.lastAction = `HOLD @ ${price} (Unrealized: ${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%)`;
    await saveState(env, state);
    return { status: 'HOLDING', price, pnlPct: Number(pnlPct.toFixed(2)), indicators };
  }

  // 2. No Open Position -> Check TA Buy Signal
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

    pushTradeHistory(state, {
      time: new Date().toISOString(),
      side: 'BUY',
      symbol: cfg.symbol,
      price: entryPrice,
      qty: executedQty,
      reason: signal.reason,
      pnlUsdt: null,
      pnlPct: null
    });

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
  let reason = 'কোনো সিগন্যাল নেই';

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
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
    return { ok: false, error: 'Missing Telegram credentials' };
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: env.TELEGRAM_CHAT_ID,
        text: htmlText,
        parse_mode: 'HTML'
      })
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

// ---------------- MOBILE BANGLA LIVE DASHBOARD HTML ----------------
function renderDashboardHtml() {
  return `<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>CryptoPulse TA Bot — লাইভ ড্যাশবোর্ড</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans Bengali", Roboto, sans-serif;
      background: #0b1120;
      color: #e2e8f0;
      padding: 14px;
      max-width: 560px;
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
      display: inline-flex; align-items: center; gap: 5px;
      font-size: 11px; font-weight: 600; padding: 3px 9px;
      border-radius: 999px; border: 1px solid transparent;
    }
    .b-green { background: rgba(16,185,129,0.15); color: #34d399; border-color: rgba(16,185,129,0.35); }
    .b-amber { background: rgba(245,158,11,0.15); color: #fbbf24; border-color: rgba(245,158,11,0.35); }
    .b-red   { background: rgba(244,63,94,0.15); color: #fb7185; border-color: rgba(244,63,94,0.35); }
    .b-slate { background: #1e293b; color: #cbd5e1; border-color: #334155; }
    .price { font-size: 28px; font-weight: 800; color: #fff; font-variant-numeric: tabular-nums; margin-top: 4px; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .stat-box { background: #0b1324; border: 1px solid #1e293b; border-radius: 12px; padding: 10px; }
    .stat-lbl { font-size: 11px; color: #94a3b8; }
    .stat-val { font-size: 15px; font-weight: 700; margin-top: 3px; font-variant-numeric: tabular-nums; }
    .green { color: #34d399; }
    .red { color: #fb7185; }
    .amber { color: #fbbf24; }
    .sky { color: #38bdf8; }
    .bar-bg { width: 100%; height: 8px; background: #1e293b; border-radius: 999px; overflow: hidden; margin: 8px 0; }
    .bar-fill { height: 100%; background: linear-gradient(90deg, #f43f5e, #fbbf24, #10b981); transition: width 0.3s; }
    .btn {
      border: none; border-radius: 11px; padding: 10px 12px; font-size: 13px; font-weight: 600;
      cursor: pointer; width: 100%; transition: opacity 0.15s;
    }
    .btn:active { opacity: 0.8; }
    .btn-primary { background: #10b981; color: #052e16; }
    .btn-blue { background: #0ea5e9; color: #082f49; }
    .btn-dark { background: #1e293b; color: #e2e8f0; border: 1px solid #334155; }
    .btn-danger { background: rgba(244,63,94,0.18); color: #fda4af; border: 1px solid rgba(244,63,94,0.35); }
    input {
      width: 100%; background: #0b1324; border: 1px solid #334155; color: #fff;
      border-radius: 10px; padding: 10px 12px; font-size: 13px; margin-bottom: 10px;
    }
    .trade-item {
      padding: 8px 0; border-bottom: 1px solid #1e293b; font-size: 12px;
      display: flex; justify-content: space-between; align-items: center; gap: 8px;
    }
    .trade-item:last-child { border-bottom: none; }
    #toast {
      position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%);
      background: #0f172a; border: 1px solid #334155; color: #fff;
      padding: 10px 16px; border-radius: 12px; font-size: 12px; font-weight: 600;
      display: none; z-index: 99; max-width: 92vw; text-align: center;
      box-shadow: 0 10px 25px rgba(0,0,0,0.45);
    }
  </style>
</head>
<body>
  <div id="toast"></div>

  <!-- Header -->
  <div class="card">
    <div class="row wrap" style="margin-bottom:8px;">
      <div>
        <div class="title">CryptoPulse TA Bot</div>
        <div class="sub">২৪/৭ অটো শর্ট-প্রফিট বট (Cloudflare)</div>
      </div>
      <span id="mode-badge" class="badge b-amber">লোড হচ্ছে...</span>
    </div>
    <div class="row wrap" style="gap:6px;">
      <span id="kv-badge" class="badge b-slate">KV: --</span>
      <span id="tg-badge" class="badge b-slate">Telegram: --</span>
      <span id="last-run" class="sub" style="margin-left:auto;">আপডেট হচ্ছে...</span>
    </div>
  </div>

  <!-- Live Price & Signal -->
  <div class="card">
    <div class="row">
      <div>
        <div id="pair-lbl" class="sub">BTCUSDT (5m)</div>
        <div id="live-price" class="price">$--</div>
      </div>
      <div style="text-align:right;">
        <span id="signal-badge" class="badge b-amber">HOLD</span>
        <div id="signal-reason" class="sub" style="margin-top:5px;">অপেক্ষায় আছে</div>
      </div>
    </div>
  </div>

  <!-- Active Position -->
  <div class="card">
    <div class="row" style="margin-bottom:8px;">
      <strong style="font-size:14px;">বর্তমান ওপেন পজিশন</strong>
      <span id="pos-pnl" style="font-size:14px;font-weight:700;">--</span>
    </div>
    <div id="pos-body" class="sub">লোড হচ্ছে...</div>
  </div>

  <!-- Technical Indicators -->
  <div class="card">
    <div style="font-size:14px;font-weight:700;margin-bottom:10px;">টেকনিক্যাল ইন্ডিকেটর (TA)</div>
    <div class="grid-2">
      <div class="stat-box">
        <div class="stat-lbl">RSI (14)</div>
        <div id="ind-rsi" class="stat-val sky">--</div>
      </div>
      <div class="stat-box">
        <div class="stat-lbl">EMA 9 / EMA 21</div>
        <div id="ind-ema" class="stat-val amber">--</div>
      </div>
      <div class="stat-box">
        <div class="stat-lbl">BB Upper</div>
        <div id="ind-bb-up" class="stat-val">--</div>
      </div>
      <div class="stat-box">
        <div class="stat-lbl">BB Lower</div>
        <div id="ind-bb-low" class="stat-val">--</div>
      </div>
    </div>
  </div>

  <!-- Daily Stats -->
  <div class="card">
    <div style="font-size:14px;font-weight:700;margin-bottom:10px;">আজকের পারফরম্যান্স</div>
    <div class="grid-2">
      <div class="stat-box">
        <div class="stat-lbl">আজকের মোট লাভ/লস</div>
        <div id="daily-pnl" class="stat-val green">$0.00</div>
      </div>
      <div class="stat-box">
        <div class="stat-lbl">সম্পন্ন ট্রেড / স্ট্যাটাস</div>
        <div id="daily-trades" class="stat-val">0 টি (চালু)</div>
      </div>
    </div>
    <div id="last-action" class="sub" style="margin-top:10px;">সর্বশেষ অ্যাকশন: --</div>
  </div>

  <!-- Quick Controls -->
  <div class="card">
    <div style="font-size:14px;font-weight:700;margin-bottom:8px;">কুইক কন্ট্রোল</div>
    <input id="secret-input" type="password" placeholder="আপনার ADMIN_SECRET লিখুন (শুধু ফোনে সেভ থাকবে)" />
    <div class="grid-2" style="margin-bottom:8px;">
      <button class="btn btn-primary" onclick="runAction('/run')">এখনই রান করুন</button>
      <button class="btn btn-blue" onclick="runAction('/test-telegram')">Telegram টেস্ট</button>
    </div>
    <div class="grid-2">
      <button class="btn btn-dark" onclick="loadStatus(true)">রিফ্রেশ করুন</button>
      <button class="btn btn-danger" onclick="runAction('/reset-daily')">দৈনিক পজ রিসেট</button>
    </div>
  </div>

  <!-- Recent Trades -->
  <div class="card">
    <div style="font-size:14px;font-weight:700;margin-bottom:8px;">সাম্প্রতিক ট্রেড হিস্ট্রি</div>
    <div id="trades-list" class="sub">এখনো কোনো ট্রেড রেকর্ড নেই।</div>
  </div>

  <script>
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

    function fmtUsd(n) {
      if (n == null || isNaN(n)) return '--';
      return (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    async function loadStatus(manual = false) {
      try {
        const res = await fetch('/status');
        const d = await res.json();
        if (!d.ok) throw new Error(d.error || 'Status error');

        const modeEl = document.getElementById('mode-badge');
        modeEl.textContent = d.mode === 'LIVE' ? 'LIVE SPOT' : 'TESTNET (ডেমো)';
        modeEl.className = 'badge ' + (d.mode === 'LIVE' ? 'b-red' : 'b-amber');

        const kvEl = document.getElementById('kv-badge');
        kvEl.textContent = d.kvConnected ? 'KV: যুক্ত' : 'KV: যুক্ত নয়';
        kvEl.className = 'badge ' + (d.kvConnected ? 'b-green' : 'b-red');

        const tgEl = document.getElementById('tg-badge');
        tgEl.textContent = d.telegramConnected ? 'Telegram: চালু' : 'Telegram: সেট নয়';
        tgEl.className = 'badge ' + (d.telegramConnected ? 'b-green' : 'b-slate');

        document.getElementById('last-run').textContent = d.lastRunAt
          ? 'শেষ চেক: ' + new Date(d.lastRunAt).toLocaleTimeString('bn-BD')
          : 'এখনো রান হয়নি';

        document.getElementById('pair-lbl').textContent = d.symbol + ' (' + d.interval + ')';
        document.getElementById('live-price').textContent = fmtUsd(d.price);

        const sigEl = document.getElementById('signal-badge');
        sigEl.textContent = d.signal.action;
        sigEl.className = 'badge ' + (d.signal.action === 'BUY' ? 'b-green' : d.signal.action === 'SELL' ? 'b-red' : 'b-amber');
        document.getElementById('signal-reason').textContent = d.signal.reason || '';

        document.getElementById('ind-rsi').textContent = d.indicators.rsi ?? '--';
        const trend = (d.indicators.ema9 != null && d.indicators.ema21 != null)
          ? (d.indicators.ema9 >= d.indicators.ema21 ? 'বুলিশ ↑' : 'বেয়ারিশ ↓') : '--';
        document.getElementById('ind-ema').textContent = trend;
        document.getElementById('ind-bb-up').textContent = fmtUsd(d.indicators.bbUpper);
        document.getElementById('ind-bb-low').textContent = fmtUsd(d.indicators.bbLower);

        const pnlEl = document.getElementById('daily-pnl');
        pnlEl.textContent = (d.dailyPnlUsdt >= 0 ? '+' : '') + fmtUsd(d.dailyPnlUsdt);
        pnlEl.className = 'stat-val ' + (d.dailyPnlUsdt >= 0 ? 'green' : 'red');

        document.getElementById('daily-trades').textContent = d.tradesToday + ' টি (' + (d.dailyPaused ? 'পজ করা' : 'চালু') + ')';
        document.getElementById('last-action').textContent = 'সর্বশেষ: ' + (d.lastAction || '--');

        // Position box
        const posBody = document.getElementById('pos-body');
        const posPnl = document.getElementById('pos-pnl');
        if (d.position) {
          const p = d.position;
          const curVal = p.qty * d.price;
          const uPnl = curVal - p.costUsdt;
          const uPct = (uPnl / p.costUsdt) * 100;
          const tp = p.entryPrice * (1 + d.config.tpPct / 100);
          const sl = p.entryPrice * (1 - d.config.slPct / 100);
          const pctBar = Math.max(0, Math.min(100, ((d.price - sl) / (tp - sl)) * 100));

          posPnl.textContent = (uPnl >= 0 ? '+' : '') + fmtUsd(uPnl) + ' (' + (uPct >= 0 ? '+' : '') + uPct.toFixed(2) + '%)';
          posPnl.className = uPnl >= 0 ? 'green' : 'red';
          posBody.innerHTML =
            '<div class="row" style="margin-bottom:4px;"><span>পরিমাণ: <b>' + p.qty + '</b></span><span>এন্ট্রি: <b>' + fmtUsd(p.entryPrice) + '</b></span></div>' +
            '<div class="bar-bg"><div class="bar-fill" style="width:' + pctBar.toFixed(1) + '%"></div></div>' +
            '<div class="row"><span>SL: <b class="red">' + fmtUsd(sl) + '</b></span><span>TP: <b class="green">' + fmtUsd(tp) + '</b></span></div>';
        } else {
          posPnl.textContent = 'খালি';
          posPnl.className = 'sub';
          posBody.textContent = 'এখন কোনো ওপেন পজিশন নেই। RSI/BB সিগন্যাল মিললেই বট অটো কিনবে।';
        }

        // Recent trades
        const tl = document.getElementById('trades-list');
        if (!d.recentTrades || d.recentTrades.length === 0) {
          tl.textContent = 'এখনো কোনো ট্রেড রেকর্ড নেই।';
        } else {
          tl.innerHTML = d.recentTrades.map((t) => {
            const side = t.side === 'BUY'
              ? '<span class="badge b-green">BUY</span>'
              : '<span class="badge b-red">SELL</span>';
            const pnl = t.pnlUsdt == null ? '' : '<span class="' + (t.pnlUsdt >= 0 ? 'green' : 'red') + '" style="font-weight:700;">' + (t.pnlUsdt >= 0 ? '+' : '') + fmtUsd(t.pnlUsdt) + '</span>';
            return '<div class="trade-item"><div>' + side + ' <b>' + fmtUsd(t.price) + '</b><div class="sub">' + (t.reason || '') + '</div></div><div style="text-align:right;">' + pnl + '<div class="sub">' + new Date(t.time).toLocaleTimeString('bn-BD') + '</div></div></div>';
          }).join('');
        }

        if (manual) showToast('ড্যাশবোর্ড আপডেট হয়েছে!');
      } catch (err) {
        showToast('ত্রুটি: ' + err.message);
      }
    }

    async function runAction(endpoint) {
      const secret = secretInput.value.trim();
      if (!secret) {
        showToast('আগে ADMIN_SECRET বক্সে আপনার পাসওয়ার্ড লিখুন।');
        return;
      }
      try { localStorage.setItem('cp_admin_secret', secret); } catch {}
      showToast('অনুরোধ পাঠানো হচ্ছে...');
      try {
        const res = await fetch(endpoint + '?secret=' + encodeURIComponent(secret));
        const d = await res.json();
        if (!d.ok) {
          showToast('ব্যর্থ: ' + (d.error || 'অজানা ত্রুটি'));
        } else {
          showToast(d.message || ('সম্পন্ন: ' + (d.result?.status || 'OK')));
          loadStatus(false);
        }
      } catch (err) {
        showToast('ত্রুটি: ' + err.message);
      }
    }

    loadStatus(false);
    setInterval(() => loadStatus(false), 30000);
  </script>
</body>
</html>`;
}
