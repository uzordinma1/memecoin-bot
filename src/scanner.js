/**
 * TOKEN SCANNER
 * Sources: DexScreener, Pump.fun, GraFun
 * Filters tokens by: liquidity, volume, buy momentum, age
 */

import { logger } from './logger.js';

const DEXSCREENER_API  = 'https://api.dexscreener.com';
const PUMPFUN_API      = 'https://frontend-api.pump.fun';
const GRAFUN_API       = 'https://api.gra.fun';

export class TokenScanner {
  constructor(config) {
    this.config = config;
    this.seenTokens = new Set();
  }

  // ─── MAIN ENTRY ────────────────────────────────────────────────────────────
  async findMomentumTokens() {
    const results = await Promise.allSettled([
      this.scanDexScreener(),
      this.scanPumpFun(),
      this.scanGraFun(),
    ]);

    const allTokens = [];
    for (const r of results) {
      if (r.status === 'fulfilled') allTokens.push(...r.value);
      else logger.warn('Scanner source failed:', r.reason?.message);
    }

    // Deduplicate by address
    const seen = new Set();
    const unique = allTokens.filter(t => {
      if (seen.has(t.address)) return false;
      seen.add(t.address);
      return true;
    });

    // Apply momentum filters
    const candidates = unique.filter(t => this.passesMomentumFilter(t));

    logger.info(`📊 Scanned ${allTokens.length} tokens → ${candidates.length} passed filters`);
    return candidates;
  }

  // ─── DEXSCREENER ───────────────────────────────────────────────────────────
  async scanDexScreener() {
    try {
      // Get latest tokens on Base
      const url = `${DEXSCREENER_API}/latest/dex/tokens/base`;
      const res = await this.fetch(url);
      if (!res?.pairs) return [];

      return res.pairs
        .filter(p => p.chainId === 'base' && p.dexId && p.baseToken)
        .map(p => this.normalizeDexScreener(p));
    } catch (err) {
      logger.warn('DexScreener scan failed:', err.message);
      return [];
    }
  }

  normalizeDexScreener(pair) {
    const ageMs = Date.now() - (pair.pairCreatedAt || 0);
    const ageHours = ageMs / 3_600_000;

    return {
      source:      'dexscreener',
      address:     pair.baseToken?.address?.toLowerCase(),
      symbol:      pair.baseToken?.symbol || '?',
      name:        pair.baseToken?.name   || '?',
      pairAddress: pair.pairAddress,
      liquidity:   pair.liquidity?.usd          || 0,
      volume5m:    pair.volume?.m5              || 0,
      volume1h:    pair.volume?.h1              || 0,
      priceChange5m: pair.priceChange?.m5       || 0,
      priceChange1h: pair.priceChange?.h1       || 0,
      buyTxns5m:   pair.txns?.m5?.buys          || 0,
      sellTxns5m:  pair.txns?.m5?.sells         || 0,
      priceUsd:    parseFloat(pair.priceUsd)    || 0,
      ageHours,
      dexId:       pair.dexId,
    };
  }

  // ─── PUMP.FUN ──────────────────────────────────────────────────────────────
  async scanPumpFun() {
    try {
      // Pump.fun newly created tokens sorted by recent volume
      const url = `${PUMPFUN_API}/coins?offset=0&limit=50&sort=created_timestamp&order=DESC&includeNsfw=false`;
      const coins = await this.fetch(url);
      if (!Array.isArray(coins)) return [];

      return coins
        .filter(c => c.mint && c.usd_market_cap > 0)
        .map(c => this.normalizePumpFun(c));
    } catch (err) {
      logger.warn('Pump.fun scan failed:', err.message);
      return [];
    }
  }

  normalizePumpFun(coin) {
    const ageMs = Date.now() - (coin.created_timestamp * 1000);
    const ageHours = ageMs / 3_600_000;

    return {
      source:      'pumpfun',
      address:     coin.mint?.toLowerCase(),
      symbol:      coin.symbol  || '?',
      name:        coin.name    || '?',
      pairAddress: coin.bonding_curve,
      liquidity:   (coin.virtual_sol_reserves || 0) * 3000, // rough USD
      volume5m:    coin.volume_5m || 0,
      volume1h:    coin.volume_1h || 0,
      priceChange5m: 0,
      priceChange1h: 0,
      buyTxns5m:   coin.recent_buy_count  || 0,
      sellTxns5m:  coin.recent_sell_count || 0,
      priceUsd:    coin.price || 0,
      ageHours,
      marketCap:   coin.usd_market_cap || 0,
    };
  }

  // ─── GRAFUN ────────────────────────────────────────────────────────────────
  async scanGraFun() {
    try {
      const url = `${GRAFUN_API}/tokens?chain=base&sort=created&limit=50`;
      const data = await this.fetch(url);
      if (!data?.tokens && !Array.isArray(data)) return [];

      const tokens = data.tokens || data;
      return tokens
        .filter(t => t.address)
        .map(t => this.normalizeGraFun(t));
    } catch (err) {
      logger.warn('GraFun scan failed:', err.message);
      return [];
    }
  }

  normalizeGraFun(token) {
    const ageMs = Date.now() - new Date(token.createdAt || token.created_at || 0).getTime();
    const ageHours = ageMs / 3_600_000;

    return {
      source:      'grafun',
      address:     token.address?.toLowerCase(),
      symbol:      token.symbol || '?',
      name:        token.name   || '?',
      pairAddress: token.poolAddress || token.pair,
      liquidity:   token.liquidityUsd || token.liquidity || 0,
      volume5m:    token.volume5m || 0,
      volume1h:    token.volume1h || token.volume || 0,
      priceChange5m: token.priceChange5m || 0,
      priceChange1h: token.priceChange1h || 0,
      buyTxns5m:   token.buys5m   || token.buyCount   || 0,
      sellTxns5m:  token.sells5m  || token.sellCount  || 0,
      priceUsd:    token.price    || token.priceUsd   || 0,
      ageHours,
    };
  }

  // ─── MOMENTUM FILTER ───────────────────────────────────────────────────────
  passesMomentumFilter(token) {
    const cfg = this.config;

    if (!token.address || token.address.length < 10) return false;

    // Already seen this scan cycle
    if (this.seenTokens.has(token.address)) return false;

    // Age check — brand new tokens only
    if (token.ageHours > cfg.MAX_AGE_HOURS) return false;

    // Liquidity — must have enough to trade
    if (token.liquidity < cfg.MIN_LIQUIDITY_USD) {
      logger.debug(`❌ ${token.symbol}: low liquidity $${token.liquidity}`);
      return false;
    }

    // Volume momentum
    if (token.volume5m < cfg.MIN_VOLUME_5M_USD) {
      logger.debug(`❌ ${token.symbol}: low 5m volume $${token.volume5m}`);
      return false;
    }

    // Buy transaction count — confirms real buyers, not bots
    if (token.buyTxns5m < cfg.MIN_BUY_TXNS_5M) {
      logger.debug(`❌ ${token.symbol}: few buyers ${token.buyTxns5m}`);
      return false;
    }

    // Price momentum (optional — DexScreener only)
    if (token.source === 'dexscreener' && token.priceChange5m < cfg.MIN_PRICE_CHANGE_5M) {
      logger.debug(`❌ ${token.symbol}: weak price move ${token.priceChange5m}%`);
      return false;
    }

    // Buy/sell ratio — must be more buys than sells
    const totalTxns = token.buyTxns5m + token.sellTxns5m;
    if (totalTxns > 0 && token.buyTxns5m / totalTxns < 0.6) {
      logger.debug(`❌ ${token.symbol}: buy ratio too low`);
      return false;
    }

    this.seenTokens.add(token.address);
    // Clear cache every 1000 entries
    if (this.seenTokens.size > 1000) this.seenTokens.clear();

    return true;
  }

  // ─── HTTP HELPER ───────────────────────────────────────────────────────────
  async fetch(url) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    try {
      const res = await globalThis.fetch(url, {
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'MemeBot/1.0',
        },
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (!res.ok) {
        logger.warn(`HTTP ${res.status} from ${url}`);
        return null;
      }

      return await res.json();
    } catch (err) {
      clearTimeout(timeout);
      throw err;
    }
  }
}
