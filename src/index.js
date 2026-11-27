/**
 * CryptoPulse Real-Market Signal Bot v4 (Signal-Only — No Auto Trading)
 * ----------------------------------------------------------------------
 * রিয়েল মার্কেটের লাইভ ডেটা থেকে টেকনিক্যাল অ্যানালাইসিস (RSI + EMA 9/21 + Bollinger Bands + MACD)
 * বিশ্লেষণ করে Telegram-এ অটোমেটিক Buy/Sell সিগন্যাল (Entry, TP1, TP2, SL) পাঠায়।
 *
 * নিরাপত্তা: কোনো Binance API Key বা Secret লাগে না এবং কোনো অটো অর্ডার দেয় না।
 * ডেটা সোর্স: Binance অফিসিয়াল রিয়েল মার্কেট পাবলিক ডেটা (data-api.binance.vision)।
 *
 * GitHub-এ শুধু `src/index.js` রিপ্লেস করে Commit করলেই চালু হয়ে যাবে।
 *
 * Optional vars:
 *  - SYMBOLS                = "BTCUSDT,ETHUSDT,SOLUSDT,BNBUSDT,XRPUSDT,DOGEUSDT,ADAUSDT,AVAXUSDT,LINKUSDT,SUIUSDT,DOTUSDT,NEARUSDT"
 *  - INTERVAL               = "5m"    (বা 15m — কম নয়েজের জন্য 15m ভালো)
 *  - TP1_PCT                = "0.8"   (প্রথম ছোট প্রফিট টার্গেট %)
 *  - TP2_PCT                = "1.5"   (দ্বিতীয় প্রফিট টার্গেট %)
 *  - SL_PCT                 = "0.6"   (স্টপ-লস %)
 *  - RSI_BUY                = "33"    (ওভারসোল্ড বাই জোন)
 *  - RSI_SELL               = "68"    (ওভারবট সেল জোন)
 *  - ALERT_COOLDOWN_MIN     = "30"    (একই কয়েনে ৩০ মিনিটের মধ্যে রিপিট অ্যালার্ট দেবে না)
 */

const DEFAULT_SYMBOLS =
  'BTCUSDT,ETHUSDT,SOLUSDT,BNBUSDT,XRPUSDT,DOGEUSDT,ADAUSDT,AVAXUSDT,LINKUSDT,SUIUSDT,DOTUSDT,NEARUSDT';

const PUBLIC_MARKET_URLS = [
  'https://data-api.binance.vision',
  'https://api.binance.com'
];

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
        const markets = await scanAllMarkets(cfg);
        return jsonResponse({
          ok: true,
          bot: 'CryptoPulse Real-Market Signal Bot v4',
          mode: 'SIGNAL ONLY (Real Market)',
          interval: cfg.interval,
          symbols: cfg.symbols,
          kvConnected: Boolean(env.BOT_STATE),
          telegramConnected: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID),
          config: {
            tp1Pct: cfg.tp1Pct,
            tp2Pct: cfg.tp2Pct,
            slPct: cfg.slPct,
            rsiBuy: cfg.rsiBuy,
            rsiSell: cfg.rsiSell,
            cooldownMin: cfg.cooldownMin
          },
          markets,
          recentSignals: state.recentSignals || [],
          signalsToday: state.signalsToday || 0,
          lastRunAt: state.lastRunAt || null
        });
      }

      if (path === '/run') {
        if (!isAuthorized(url, env)) {
          return jsonResponse({ ok: false, error: 'ভুল ADMIN_SECRET দেওয়া হয়েছে।' }, 401);
        }
        const result = await runSignalScan(env);
        return jsonResponse({ ok: true, result });
      }

      if (path === '/test-telegram') {
        if (!isAuthorized(url, env)) {
          return jsonResponse({ ok: false, error: 'ভুল ADMIN_SECRET দেওয়া হয়েছে।' }, 401);
        }
        if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
          return jsonResponse({
            ok: false,
            error: 'Cloudflare Settings-এ TELEGRAM_BOT_TOKEN ও TELEGRAM_CHAT_ID যুক্ত করুন।'
          }, 400);
        }
        const cfg = getConfig(env);
        const sent = await sendTelegram(
          env,
          `📡 <b>CryptoPulse রিয়েল-মার্কেট সিগন্যাল বট চালু!</b>\n` +
            `মোড: <b>শুধু সিগন্যাল (রিয়েল মার্কেট ডেটা)</b>\n` +
            `টাইমফ্রেম: <b>${cfg.interval}</b> | কয়েন: <b>${cfg.symbols.length}টি</b>\n` +
            `টার্গেট: TP1 +${cfg.tp1Pct}% | TP2 +${cfg.tp2Pct}% | SL -${cfg.slPct}%\n` +
            `মার্কেটে BUY বা SELL সেটআপ মিললেই এখানে Entry, TP ও SL-সহ অ্যালার্ট পাবেন।`
        );
        if (!sent.ok) {
          return jsonResponse({ ok: false, error: sent.error || 'Telegram API ব্যর্থ হয়েছে।' }, 500);
        }
        return jsonResponse({ ok: true, message: 'Telegram টেস্ট মেসেজ সফলভাবে পাঠানো হয়েছে!' });
      }

      return jsonResponse({ ok: false, error: 'Not Found' }, 404);
    } catch (err) {
      return jsonResponse({ ok: false, error: err.message || String(err) }, 500);
    }
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      runSignalScan(env).catch(async (err) => {
        console.error('Signal scan error:', err);
      })
    );
  }
};

// ---------------- CONFIGURATION ----------------
function getConfig(env) {
  const rawSymbols = env.SYMBOLS || DEFAULT_SYMBOLS;
  const symbols = rawSymbols
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 15);

  return {
    symbols: symbols.length ? symbols : DEFAULT_SYMBOLS.split(','),
    interval: env.INTERVAL || '5m',
    tp1Pct: Math.max(0.2, parseFloat(env.TP1_PCT || env.TAKE_PROFIT_PCT || '0.8')),
    tp2Pct: Math.max(0.4, parseFloat(env.TP2_PCT || '1.5')),
    slPct: Math.max(0.2, parseFloat(env.SL_PCT || env.STOP_LOSS_PCT || '0.6')),
    rsiBuy: parseFloat(env.RSI_BUY || '33'),
    rsiSell: parseFloat(env.RSI_SELL || '68'),
    cooldownMin: Math.max(5, parseInt(env.ALERT_COOLDOWN_MIN || '30', 10))
  };
}

function isAuthorized(url, env) {
  if (!env.ADMIN_SECRET) return true;
  return url.searchParams.get('secret') === env.ADMIN_SECRET;
}

function utcDayKey() {
  return new Date().toISOString().slice(0, 10);
}

// ---------------- KV STATE ----------------
const STATE_KEY = 'cryptopulse_signal_state_v4';

async function loadState(env) {
  const defaults = {
    dayKey: utcDayKey(),
    signalsToday: 0,
    lastAlertBySymbol: {},
    recentSignals: [],
    lastRunAt: null
  };
  if (!env.BOT_STATE) return defaults;
  try {
    const raw = await env.BOT_STATE.get(STATE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (parsed.dayKey !== utcDayKey()) {
      parsed.dayKey = utcDayKey();
      parsed.signalsToday = 0;
    }
    if (!parsed.lastAlertBySymbol) parsed.lastAlertBySymbol = {};
    if (!Array.isArray(parsed.recentSignals)) parsed.recentSignals = [];
    return { ...defaults, ...parsed };
  } catch {
    return defaults;
  }
}

async function saveState(env, state) {
  if (!env.BOT_STATE) return;
  await env.BOT_STATE.put(STATE_KEY, JSON.stringify(state));
}

// ---------------- SIGNAL SCANNER ENGINE ----------------
async function runSignalScan(env) {
  const cfg = getConfig(env);
  const state = await loadState(env);
  state.lastRunAt = new Date().toISOString();

  const markets = await scanAllMarkets(cfg);
  const nowMs = Date.now();
  const cooldownMs = cfg.cooldownMin * 60 * 1000;
  const alertsSent = [];

  for (const m of markets) {
    if (m.error || !m.signal || m.signal.action === 'HOLD') continue;

    const lastSent = state.lastAlertBySymbol[m.symbol];
    const sameSideRecent =
      lastSent &&
      lastSent.action === m.signal.action &&
      nowMs - lastSent.ts < cooldownMs;

    if (sameSideRecent) continue;

    const isBuy = m.signal.action === 'BUY' || m.signal.action === 'STRONG BUY';
    const tp1 = isBuy ? m.price * (1 + cfg.tp1Pct / 100) : m.price * (1 - cfg.tp1Pct / 100);
    const tp2 = isBuy ? m.price * (1 + cfg.tp2Pct / 100) : m.price * (1 - cfg.tp2Pct / 100);
    const sl = isBuy ? m.price * (1 - cfg.slPct / 100) : m.price * (1 + cfg.slPct / 100);

    const icon = m.signal.action === 'STRONG BUY' ? '🚀' : isBuy ? '🟢' : m.signal.action === 'STRONG SELL' ? '🔻' : '🔴';
    const msg =
      `${icon} <b>${m.signal.action} সিগন্যাল — ${m.symbol.replace('USDT', '/USDT')}</b>\n` +
      `⏱ টাইমফ্রেম: <b>${cfg.interval}</b> (রিয়েল মার্কেট)\n` +
      `💰 এন্ট্রি দাম: <b>$${formatSmartPrice(m.price)}</b>\n` +
      `🎯 TP 1 (${cfg.tp1Pct}%): <b>$${formatSmartPrice(tp1)}</b>\n` +
      `🎯 TP 2 (${cfg.tp2Pct}%): <b>$${formatSmartPrice(tp2)}</b>\n` +
      `🛑 Stop-Loss (${cfg.slPct}%): <b>$${formatSmartPrice(sl)}</b>\n` +
      `📊 RSI: <b>${m.indicators.rsi}</b> | EMA: <b>${m.indicators.emaTrend}</b> | MACD: <b>${m.indicators.macdTrend}</b>\n` +
      `💡 কারণ: ${m.signal.reason}`;

    await sendTelegram(env, msg);

    state.lastAlertBySymbol[m.symbol] = { action: m.signal.action, ts: nowMs };
    state.signalsToday = (state.signalsToday || 0) + 1;
    state.recentSignals.unshift({
      time: new Date().toISOString(),
      symbol: m.symbol,
      action: m.signal.action,
      price: m.price,
      tp1,
      tp2,
      sl,
      rsi: m.indicators.rsi,
      reason: m.signal.reason
    });
    if (state.recentSignals.length > 30) state.recentSignals.pop();
    alertsSent.push({ symbol: m.symbol, action: m.signal.action, price: m.price });
  }

  await saveState(env, state);
  return {
    scanned: markets.length,
    alertsSentCount: alertsSent.length,
    alertsSent
  };
}

// ---------------- LIVE PUBLIC MARKET DATA + TA ----------------
async function scanAllMarkets(cfg) {
  return Promise.all(
    cfg.symbols.map(async (symbol) => {
      try {
        return await fetchMarketSnapshot(cfg, symbol);
      } catch (err) {
        return {
          symbol,
          error: err.message || 'Fetch error',
          price: null,
          indicators: {},
          signal: { action: 'HOLD', score: 0, reason: 'ডেটা ত্রুটি' }
        };
      }
    })
  );
}

async function fetchKlinesWithFallback(symbol, interval) {
  let lastErr = null;
  for (const base of PUBLIC_MARKET_URLS) {
    try {
      const res = await fetch(`${base}/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=100`);
      if (res.ok) return await res.json();
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('Market API unreachable');
}

async function fetchMarketSnapshot(cfg, symbol) {
  const raw = await fetchKlinesWithFallback(symbol, cfg.interval);
  const closes = raw.map((k) => parseFloat(k[4]));
  const volumes = raw.map((k) => parseFloat(k[5]));
  const idx = closes.length - 1;
  const price = closes[idx];

  const ema9Arr = calcEMA(closes, 9);
  const ema21Arr = calcEMA(closes, 21);
  const rsiArr = calcRSI(closes, 14);
  const bb = calcBollinger(closes, 20, 2);
  const macd = calcMACD(closes);

  const ema9 = ema9Arr[idx];
  const ema21 = ema21Arr[idx];
  const prevEma9 = ema9Arr[idx - 1];
  const prevEma21 = ema21Arr[idx - 1];
  const rsi = rsiArr[idx];
  const bbLow = bb.lower[idx];
  const bbUp = bb.upper[idx];
  const macdHist = macd.hist[idx];
  const prevMacdHist = macd.hist[idx - 1];

  // Volume spike vs 20-candle average
  const avgVol = volumes.slice(Math.max(0, idx - 20), idx).reduce((a, b) => a + b, 0) / 20 || 1;
  const volRatio = volumes[idx] / avgVol;

  const emaTrend = ema9 != null && ema21 != null ? (ema9 >= ema21 ? 'বুলিশ ↑' : 'বেয়ারিশ ↓') : '--';
  const macdTrend = macdHist != null ? (macdHist >= 0 ? 'পজিটিভ ↑' : 'নেগেটিভ ↓') : '--';

  let buyScore = 0;
  let sellScore = 0;
  const buyReasons = [];
  const sellReasons = [];

  if (rsi != null) {
    if (rsi <= cfg.rsiBuy) { buyScore += 2; buyReasons.push(`RSI ${rsi.toFixed(1)} ওভারসোল্ড`); }
    else if (rsi <= cfg.rsiBuy + 5) { buyScore += 1; buyReasons.push(`RSI ${rsi.toFixed(1)} লো জোন`); }
    if (rsi >= cfg.rsiSell) { sellScore += 2; sellReasons.push(`RSI ${rsi.toFixed(1)} ওভারবট`); }
    else if (rsi >= cfg.rsiSell - 5) { sellScore += 1; sellReasons.push(`RSI ${rsi.toFixed(1)} হাই জোন`); }
  }

  if (bbLow != null && price <= bbLow * 1.0015) {
    buyScore += 2;
    buyReasons.push('BB লোয়ার ব্যান্ড বাউন্স');
  }
  if (bbUp != null && price >= bbUp * 0.9985) {
    sellScore += 2;
    sellReasons.push('BB আপার ব্যান্ড টাচ');
  }

  if (prevEma9 != null && prevEma21 != null && prevEma9 <= prevEma21 && ema9 > ema21) {
    buyScore += 2;
    buyReasons.push('EMA 9/21 বুলিশ ক্রস');
  }
  if (prevEma9 != null && prevEma21 != null && prevEma9 >= prevEma21 && ema9 < ema21) {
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

  const isBuy = action.includes('BUY');
  const levels = action === 'HOLD'
    ? null
    : {
        tp1: isBuy ? price * (1 + cfg.tp1Pct / 100) : price * (1 - cfg.tp1Pct / 100),
        tp2: isBuy ? price * (1 + cfg.tp2Pct / 100) : price * (1 - cfg.tp2Pct / 100),
        sl: isBuy ? price * (1 - cfg.slPct / 100) : price * (1 + cfg.slPct / 100)
      };

  return {
    symbol,
    price,
    indicators: {
      rsi: rsi != null ? Number(rsi.toFixed(2)) : null,
      emaTrend,
      macdTrend,
      volRatio: Number(volRatio.toFixed(2))
    },
    signal: { action, buyScore, sellScore, reason, levels }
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
  return p.toFixed(5);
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

// ---------------- MOBILE BANGLA REAL-MARKET SIGNAL DASHBOARD ----------------
function renderDashboardHtml() {
  return `<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>CryptoPulse রিয়েল-মার্কেট সিগন্যাল</title>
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
    .b-red   { background: rgba(244,63,94,0.18); color: #fb7185; border-color: rgba(244,63,94,0.4); }
    .b-sky   { background: rgba(14,165,233,0.18); color: #38bdf8; border-color: rgba(14,165,233,0.4); }
    .b-slate { background: #1e293b; color: #cbd5e1; border-color: #334155; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .sig-card {
      background: #0b1324; border: 1px solid #1e293b; border-radius: 12px;
      padding: 11px; margin-bottom: 8px;
    }
    .sig-card.buy { border-color: rgba(16,185,129,0.45); }
    .sig-card.sell { border-color: rgba(244,63,94,0.45); }
    .coin-row {
      display: flex; align-items: center; justify-content: space-between;
      padding: 9px 0; border-bottom: 1px solid #1e293b; font-size: 12px;
    }
    .coin-row:last-child { border-bottom: none; }
    .green { color: #34d399; }
    .red { color: #fb7185; }
    .btn {
      border: none; border-radius: 11px; padding: 10px 12px; font-size: 13px; font-weight: 600;
      cursor: pointer; width: 100%;
    }
    .btn-primary { background: #10b981; color: #052e16; }
    .btn-blue { background: #0ea5e9; color: #082f49; }
    .btn-dark { background: #1e293b; color: #e2e8f0; border: 1px solid #334155; }
    input {
      width: 100%; background: #0b1324; border: 1px solid #334155; color: #fff;
      border-radius: 10px; padding: 10px 12px; font-size: 13px; margin-bottom: 10px;
    }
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
        <div class="title">CryptoPulse লাইভ সিগন্যাল</div>
        <div class="sub">রিয়েল মার্কেট TA স্ক্যানার (RSI + EMA + BB + MACD)</div>
      </div>
      <span class="badge b-sky">শুধু সিগন্যাল</span>
    </div>
    <div class="row wrap" style="gap:6px;">
      <span id="kv-badge" class="badge b-slate">KV: --</span>
      <span id="tg-badge" class="badge b-slate">Telegram: --</span>
      <span id="last-run" class="sub" style="margin-left:auto;">লোড হচ্ছে...</span>
    </div>
  </div>

  <!-- Active Signals Now -->
  <div class="card">
    <div class="row" style="margin-bottom:8px;">
      <strong style="font-size:14px;">এই মুহূর্তের অ্যাক্টিভ সিগন্যাল</strong>
      <span id="active-sig-count" class="badge b-slate">0 টি</span>
    </div>
    <div id="active-signals" class="sub">মার্কেট স্ক্যান হচ্ছে...</div>
  </div>

  <!-- All Coins Real-Market Scanner -->
  <div class="card">
    <div class="row" style="margin-bottom:6px;">
      <strong style="font-size:14px;">সব কয়েনের লাইভ রিয়েল দাম ও TA</strong>
      <span id="meta-info" class="sub">5m চার্ট</span>
    </div>
    <div id="scanner-list" class="sub">লোড হচ্ছে...</div>
  </div>

  <!-- Quick Controls -->
  <div class="card">
    <div style="font-size:14px;font-weight:700;margin-bottom:8px;">কন্ট্রোল ও Telegram টেস্ট</div>
    <input id="secret-input" type="password" placeholder="আপনার ADMIN_SECRET লিখুন" />
    <div class="grid-2" style="margin-bottom:8px;">
      <button class="btn btn-primary" onclick="runAction('/run')">এখনই স্ক্যান করুন</button>
      <button class="btn btn-blue" onclick="runAction('/test-telegram')">Telegram টেস্ট</button>
    </div>
    <button class="btn btn-dark" onclick="loadStatus(true)">লাইভ ডেটা রিফ্রেশ</button>
  </div>

  <!-- Recent Signals Sent to Telegram -->
  <div class="card">
    <div class="row" style="margin-bottom:6px;">
      <strong style="font-size:14px;">সাম্প্রতিক সিগন্যাল হিস্ট্রি</strong>
      <span id="today-count" class="sub">আজ: 0 টি</span>
    </div>
    <div id="history-list" class="sub">এখনো কোনো সিগন্যাল জেনারেট হয়নি।</div>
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

    function fmtPrice(p) {
      if (p == null || isNaN(p)) return '--';
      if (p >= 100) return '$' + Number(p).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      if (p >= 1) return '$' + Number(p).toFixed(4);
      return '$' + Number(p).toFixed(5);
    }

    async function loadStatus(manual = false) {
      try {
        const res = await fetch('/status');
        const d = await res.json();
        if (!d.ok) throw new Error(d.error || 'Error');

        const kvEl = document.getElementById('kv-badge');
        kvEl.textContent = d.kvConnected ? 'KV: যুক্ত' : 'KV: যুক্ত নয়';
        kvEl.className = 'badge ' + (d.kvConnected ? 'b-green' : 'b-red');

        const tgEl = document.getElementById('tg-badge');
        tgEl.textContent = d.telegramConnected ? 'Telegram: চালু' : 'Telegram: সেট নয়';
        tgEl.className = 'badge ' + (d.telegramConnected ? 'b-green' : 'b-slate');

        document.getElementById('last-run').textContent = d.lastRunAt
          ? 'শেষ স্ক্যান: ' + new Date(d.lastRunAt).toLocaleTimeString('bn-BD')
          : 'লাইভ ডেটা';
        document.getElementById('meta-info').textContent = d.interval + ' চার্ট • ' + d.symbols.length + ' কয়েন';
        document.getElementById('today-count').textContent = 'আজ: ' + (d.signalsToday || 0) + ' টি';

        // Active signals right now
        const actives = (d.markets || []).filter((m) => !m.error && m.signal.action !== 'HOLD');
        document.getElementById('active-sig-count').textContent = actives.length + ' টি';
        const actEl = document.getElementById('active-signals');
        if (actives.length === 0) {
          actEl.textContent = 'এই মুহূর্তে কোনো শক্তিশালী BUY/SELL সেটআপ নেই। শর্ত মিললেই Telegram-এ অটো অ্যালার্ট পাবেন।';
        } else {
          actEl.innerHTML = actives.map((m) => {
            const isBuy = m.signal.action.includes('BUY');
            const lv = m.signal.levels;
            return (
              '<div class="sig-card ' + (isBuy ? 'buy' : 'sell') + '">' +
                '<div class="row" style="margin-bottom:5px;">' +
                  '<strong style="color:#fff;font-size:14px;">' + m.symbol.replace('USDT', '/USDT') + '</strong>' +
                  '<span class="badge ' + (isBuy ? 'b-green' : 'b-red') + '">' + m.signal.action + '</span>' +
                '</div>' +
                '<div class="row sub" style="margin-bottom:4px;"><span>এন্ট্রি: <b style="color:#fff;">' + fmtPrice(m.price) + '</b></span><span>RSI: <b>' + m.indicators.rsi + '</b></span></div>' +
                (lv ? '<div class="row sub"><span>TP1: <b class="green">' + fmtPrice(lv.tp1) + '</b></span><span>TP2: <b class="green">' + fmtPrice(lv.tp2) + '</b></span><span>SL: <b class="red">' + fmtPrice(lv.sl) + '</b></span></div>' : '') +
                '<div class="sub" style="margin-top:4px;">' + m.signal.reason + '</div>' +
              '</div>'
            );
          }).join('');
        }

        // All coins table
        document.getElementById('scanner-list').innerHTML = (d.markets || []).map((m) => {
          const sigCls = m.signal.action.includes('BUY') ? 'b-green' : m.signal.action.includes('SELL') ? 'b-red' : 'b-slate';
          return (
            '<div class="coin-row">' +
              '<div><strong style="color:#fff;">' + m.symbol.replace('USDT', '') + '</strong> <span class="sub">/USDT</span>' +
                '<div class="sub">RSI ' + (m.indicators.rsi ?? '--') + ' • EMA ' + (m.indicators.emaTrend || '--') + '</div>' +
              '</div>' +
              '<div style="text-align:right;">' +
                '<div style="font-weight:700;color:#fff;font-variant-numeric:tabular-nums;">' + fmtPrice(m.price) + '</div>' +
                '<span class="badge ' + sigCls + '" style="margin-top:2px;">' + m.signal.action + '</span>' +
              '</div>' +
            '</div>'
          );
        }).join('');

        // Signal history
        const histEl = document.getElementById('history-list');
        if (!d.recentSignals || d.recentSignals.length === 0) {
          histEl.textContent = 'এখনো কোনো সিগন্যাল জেনারেট হয়নি।';
        } else {
          histEl.innerHTML = d.recentSignals.slice(0, 15).map((s) => {
            const isBuy = s.action.includes('BUY');
            return (
              '<div class="coin-row">' +
                '<div><span class="badge ' + (isBuy ? 'b-green' : 'b-red') + '">' + s.action + '</span> <b>' + s.symbol.replace('USDT', '') + '</b> @ ' + fmtPrice(s.price) +
                  '<div class="sub">TP1: ' + fmtPrice(s.tp1) + ' | SL: ' + fmtPrice(s.sl) + '</div>' +
                '</div>' +
                '<div class="sub" style="text-align:right;">' + new Date(s.time).toLocaleTimeString('bn-BD') + '</div>' +
              '</div>'
            );
          }).join('');
        }

        if (manual) showToast('রিয়েল মার্কেট ডেটা আপডেট হয়েছে!');
      } catch (err) {
        showToast('ত্রুটি: ' + err.message);
      }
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

    loadStatus(false);
    setInterval(() => loadStatus(false), 30000);
  </script>
</body>
</html>`;
}
