/**
 * CryptoPulse Real-Market Signal Bot v5.1 (Multi-Exchange Fallback + All Coins)
 * -------------------------------------------------------------------------------
 * - Binance Cloudflare IP থেকে HTTP 403/451 দিলে অটোমেটিক OKX এবং Gate.io-এর
 *   অফিসিয়াল রিয়েল-মার্কেট স্পট ডেটা থেকে ক্যান্ডেল ও সব USDT কয়েনের লিস্ট নিয়ে আসে।
 * - কোনো এক্সচেঞ্জ API Key লাগে না; সব বাই/সেল সম্পূর্ণ আপনার হাতে।
 *
 * GitHub-এ শুধু `src/index.js` রিপ্লেস করে Commit করলেই চালু হয়ে যাবে।
 */

const DEFAULT_SYMBOLS = [
  'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'DOGEUSDT',
  'ADAUSDT', 'AVAXUSDT', 'LINKUSDT', 'SUIUSDT', 'DOTUSDT', 'NEARUSDT'
];

const VALID_INTERVALS = ['5m', '15m', '1h', '4h'];

const FETCH_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; CryptoPulseBot/5.1)',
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

      if (path === '/coins') {
        const result = await fetchAllUsdtCoins();
        return jsonResponse({ ok: true, source: result.source, count: result.coins.length, coins: result.coins });
      }

      if (path === '/status') {
        const state = await loadState(env);
        const cfg = getConfig(env, state);
        const markets = await scanAllMarkets(cfg);
        return jsonResponse({
          ok: true,
          bot: 'CryptoPulse Real-Market Signal Bot v5.1',
          mode: 'SIGNAL ONLY (Real Market)',
          interval: cfg.interval,
          symbols: cfg.symbols,
          validIntervals: VALID_INTERVALS,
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

      if (path === '/settings' && request.method === 'POST') {
        if (!isAuthorized(url, env)) {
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

        await saveState(env, state);
        return jsonResponse({
          ok: true,
          message: `সেভ হয়েছে! কয়েন: ${(state.customSymbols || []).length}টি | টাইমফ্রেম: ${state.customInterval || env.INTERVAL || '5m'}`,
          symbols: state.customSymbols,
          interval: state.customInterval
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
        const state = await loadState(env);
        const cfg = getConfig(env, state);
        const sent = await sendTelegram(
          env,
          `📡 <b>CryptoPulse সিগন্যাল বট v5.1 চালু!</b>\n` +
            `টাইমফ্রেম: <b>${cfg.interval}</b> | কয়েন (${cfg.symbols.length}টি): ${cfg.symbols.map((s) => s.replace('USDT', '')).join(', ')}\n` +
            `টার্গেট: TP1 +${cfg.tp1Pct}% | TP2 +${cfg.tp2Pct}% | SL -${cfg.slPct}%`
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
    : (env.INTERVAL || '5m');

  return {
    symbols: symbols.slice(0, 15),
    interval,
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
    customSymbols: null,
    customInterval: null,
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

// ---------------- MULTI-EXCHANGE COIN LIST (BINANCE -> OKX -> GATE.IO) ----------------
async function fetchAllUsdtCoins() {
  // 1. Try Binance Public
  try {
    const res = await fetch('https://data-api.binance.vision/api/v3/ticker/24hr', { headers: FETCH_HEADERS });
    if (res.ok) {
      const list = await res.json();
      if (Array.isArray(list) && list.length > 0) {
        const coins = list
          .filter((t) => t.symbol && t.symbol.endsWith('USDT') && !t.symbol.endsWith('UPUSDT') && !t.symbol.endsWith('DOWNUSDT') && parseFloat(t.quoteVolume || '0') > 0)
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

  // 2. Try OKX Public Spot Tickers
  try {
    const res = await fetch('https://www.okx.com/api/v5/market/tickers?instType=SPOT', { headers: FETCH_HEADERS });
    if (res.ok) {
      const json = await res.json();
      if (json.code === '0' && Array.isArray(json.data)) {
        const coins = json.data
          .filter((t) => t.instId && t.instId.endsWith('-USDT') && parseFloat(t.volCcy24h || '0') > 0)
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

  // 3. Try Gate.io Public Spot Tickers
  const res = await fetch('https://api.gateio.ws/api/v4/spot/tickers', { headers: FETCH_HEADERS });
  if (!res.ok) throw new Error(`All exchanges failed (HTTP ${res.status})`);
  const list = await res.json();
  const coins = list
    .filter((t) => t.currency_pair && t.currency_pair.endsWith('_USDT') && parseFloat(t.quote_volume || '0') > 0)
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

// ---------------- MULTI-EXCHANGE KLINES (BINANCE -> OKX -> GATE.IO) ----------------
async function fetchCandlesWithFallback(symbol, interval) {
  const baseAsset = symbol.replace(/USDT$/, '');

  // 1. Binance data-api
  try {
    const res = await fetch(
      `https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=100`,
      { headers: FETCH_HEADERS }
    );
    if (res.ok) {
      const raw = await res.json();
      if (Array.isArray(raw) && raw.length >= 25) {
        return {
          source: 'Binance',
          closes: raw.map((k) => parseFloat(k[4])),
          volumes: raw.map((k) => parseFloat(k[5]))
        };
      }
    }
  } catch {}

  // 2. OKX Spot Candles (bar: 5m, 15m, 1H, 4H; newest first -> reverse)
  try {
    const okxBar = interval === '1h' ? '1H' : interval === '4h' ? '4H' : interval;
    const res = await fetch(
      `https://www.okx.com/api/v5/market/candles?instId=${baseAsset}-USDT&bar=${okxBar}&limit=100`,
      { headers: FETCH_HEADERS }
    );
    if (res.ok) {
      const json = await res.json();
      if (json.code === '0' && Array.isArray(json.data) && json.data.length >= 25) {
        const ordered = [...json.data].reverse();
        return {
          source: 'OKX',
          closes: ordered.map((k) => parseFloat(k[4])),
          volumes: ordered.map((k) => parseFloat(k[5]))
        };
      }
    }
  } catch {}

  // 3. Gate.io Spot Candlesticks (oldest first: [ts, quote_vol, close, high, low, open, base_vol])
  const res = await fetch(
    `https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=${baseAsset}_USDT&interval=${interval}&limit=100`,
    { headers: FETCH_HEADERS }
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const raw = await res.json();
  if (!Array.isArray(raw) || raw.length < 25) throw new Error('Insufficient candles');
  return {
    source: 'Gate.io',
    closes: raw.map((k) => parseFloat(k[2])),
    volumes: raw.map((k) => parseFloat(k[6] || k[1] || '1'))
  };
}

// ---------------- SIGNAL SCANNER ENGINE ----------------
async function runSignalScan(env) {
  const state = await loadState(env);
  const cfg = getConfig(env, state);
  state.lastRunAt = new Date().toISOString();

  const markets = await scanAllMarkets(cfg);
  const nowMs = Date.now();
  const cooldownMs = cfg.cooldownMin * 60 * 1000;
  const alertsSent = [];

  for (const m of markets) {
    if (m.error || !m.signal || m.signal.action === 'HOLD') continue;

    const lastSent = state.lastAlertBySymbol[m.symbol];
    if (lastSent && lastSent.action === m.signal.action && nowMs - lastSent.ts < cooldownMs) {
      continue;
    }

    const isBuy = m.signal.action.includes('BUY');
    const tp1 = isBuy ? m.price * (1 + cfg.tp1Pct / 100) : m.price * (1 - cfg.tp1Pct / 100);
    const tp2 = isBuy ? m.price * (1 + cfg.tp2Pct / 100) : m.price * (1 - cfg.tp2Pct / 100);
    const sl = isBuy ? m.price * (1 - cfg.slPct / 100) : m.price * (1 + cfg.slPct / 100);

    const icon = m.signal.action === 'STRONG BUY' ? '🚀' : isBuy ? '🟢' : m.signal.action === 'STRONG SELL' ? '🔻' : '🔴';
    const msg =
      `${icon} <b>${m.signal.action} সিগন্যাল — ${m.symbol.replace('USDT', '/USDT')}</b>\n` +
      `⏱ টাইমফ্রেম: <b>${cfg.interval}</b> (${m.source} রিয়েল মার্কেট)\n` +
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
          signal: { action: 'HOLD', score: 0, reason: 'ডেটা পাওয়া যায়নি' }
        };
      }
    })
  );
}

async function fetchMarketSnapshot(cfg, symbol) {
  const { source, closes, volumes } = await fetchCandlesWithFallback(symbol, cfg.interval);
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
    source,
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
  if (p >= 0.01) return p.toFixed(5);
  return p.toFixed(8);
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

// ---------------- MOBILE BANGLA DASHBOARD HTML ----------------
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
        <div class="sub">রিয়েল-মার্কেট TA স্ক্যানার (সব বাই/সেল আপনার হাতে)</div>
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

  <!-- Watchlist Coins Real-Market Scanner -->
  <div class="card">
    <div class="row" style="margin-bottom:6px;">
      <strong style="font-size:14px;">ওয়াচলিস্ট লাইভ দাম ও TA</strong>
      <span id="meta-info" class="sub">5m চার্ট</span>
    </div>
    <div id="scanner-list" class="sub">লোড হচ্ছে...</div>
  </div>

  <!-- All Coins Selector & Timeframe Manager -->
  <div class="card">
    <div class="row" style="margin-bottom:8px;">
      <strong style="font-size:14px;">যেকোনো কয়েন বদলান</strong>
      <span id="selected-count" class="sub">0/15 কয়েন</span>
    </div>

    <div class="sub" style="margin-bottom:5px;">চার্ট টাইমফ্রেম:</div>
    <div class="row" style="gap:6px;margin-bottom:10px;">
      <button class="tf-btn" onclick="selectTf('5m')">5m</button>
      <button class="tf-btn" onclick="selectTf('15m')">15m</button>
      <button class="tf-btn" onclick="selectTf('1h')">1h</button>
      <button class="tf-btn" onclick="selectTf('4h')">4h</button>
    </div>

    <div class="sub">আপনার নির্বাচিত কয়েন (ট্যাপ করে বাদ দিন):</div>
    <div id="selected-chips" class="chip-wrap"></div>

    <div class="row" style="gap:6px;margin-top:8px;">
      <input id="coin-search-input" type="text" placeholder="সব কয়েন খুঁজুন (যেমন: PEPE, WIF, RENDER)" style="margin-bottom:0;" oninput="filterBinanceCoins()" onfocus="loadAllBinanceCoins()" />
      <button class="btn btn-dark" style="width:auto;white-space:nowrap;font-size:12px;" onclick="selectTop15Coins()">Top 15</button>
    </div>
    <div id="binance-search-results" class="search-list"></div>

    <input id="secret-input" type="password" placeholder="আপনার ADMIN_SECRET লিখুন" style="margin-top:10px;" />

    <button class="btn btn-primary" style="margin-bottom:8px;" onclick="saveSettings()">কয়েন ও টাইমফ্রেম সেভ করুন</button>
    <div class="grid-2" style="margin-bottom:8px;">
      <button class="btn btn-blue" onclick="runAction('/run')">এখনই স্ক্যান করুন</button>
      <button class="btn btn-dark" onclick="runAction('/test-telegram')">Telegram টেস্ট</button>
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
    let selectedSymbols = [];
    let selectedInterval = '5m';
    let allBinanceCoins = [];
    let loadingCoins = false;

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
      if (p >= 0.01) return '$' + Number(p).toFixed(5);
      return '$' + Number(p).toFixed(8);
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
      selectedInterval = tf;
      renderSettingsUI();
    }

    function removeCoin(sym) {
      if (selectedSymbols.length <= 1) {
        showToast('অন্তত ১টি কয়েন রাখতে হবে।');
        return;
      }
      selectedSymbols = selectedSymbols.filter((s) => s !== sym);
      renderSettingsUI();
      filterBinanceCoins();
    }

    function addCoin(sym) {
      if (selectedSymbols.includes(sym)) return;
      if (selectedSymbols.length >= 15) {
        showToast('একসাথে সর্বোচ্চ ১৫টি কয়েন রাখা যাবে। আগে একটি বাদ দিন।');
        return;
      }
      selectedSymbols.push(sym);
      renderSettingsUI();
      filterBinanceCoins();
      showToast(sym.replace('USDT', '') + ' যোগ হয়েছে — নিচে "সেভ করুন" চাপুন।');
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

    async function selectTop15Coins() {
      await loadAllBinanceCoins();
      if (allBinanceCoins.length === 0) return;
      selectedSymbols = allBinanceCoins.slice(0, 15).map((c) => c.symbol);
      renderSettingsUI();
      filterBinanceCoins();
      showToast('Top 15 ভলিউম কয়েন সিলেক্ট হয়েছে — "সেভ করুন" চাপুন।');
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
          body: JSON.stringify({ symbols: selectedSymbols, interval: selectedInterval })
        });
        const d = await res.json();
        if (!d.ok) showToast('ব্যর্থ: ' + (d.error || 'ত্রুটি'));
        else {
          showToast(d.message || 'সেভ হয়েছে!');
          loadStatus(false);
        }
      } catch (err) {
        showToast('ত্রুটি: ' + err.message);
      }
    }

    async function loadStatus(manual = false) {
      try {
        const res = await fetch('/status');
        const d = await res.json();
        if (!d.ok) throw new Error(d.error || 'Error');

        selectedSymbols = [...(d.symbols || [])];
        selectedInterval = d.interval || '5m';
        renderSettingsUI();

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

        document.getElementById('scanner-list').innerHTML = (d.markets || []).map((m) => {
          const sigCls = m.signal.action.includes('BUY') ? 'b-green' : m.signal.action.includes('SELL') ? 'b-red' : 'b-slate';
          return (
            '<div class="coin-row">' +
              '<div><strong style="color:#fff;">' + m.symbol.replace('USDT', '') + '</strong> <span class="sub">/USDT' + (m.source ? ' • ' + m.source : '') + '</span>' +
                '<div class="sub">RSI ' + (m.indicators.rsi ?? '--') + ' • EMA ' + (m.indicators.emaTrend || '--') + '</div>' +
              '</div>' +
              '<div style="text-align:right;">' +
                '<div style="font-weight:700;color:#fff;font-variant-numeric:tabular-nums;">' + fmtPrice(m.price) + '</div>' +
                '<span class="badge ' + sigCls + '" style="margin-top:2px;">' + m.signal.action + '</span>' +
              '</div>' +
            '</div>'
          );
        }).join('');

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

    document.getElementById('selected-chips').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-remove-sym]');
      if (btn) removeCoin(btn.getAttribute('data-remove-sym'));
    });
    document.getElementById('binance-search-results').addEventListener('click', (e) => {
      const item = e.target.closest('[data-add-sym]');
      if (item) addCoin(item.getAttribute('data-add-sym'));
    });

    loadStatus(false);
    setInterval(() => loadStatus(false), 30000);
  </script>
</body>
</html>`;
}
