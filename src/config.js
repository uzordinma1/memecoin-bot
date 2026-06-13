import dotenv from 'dotenv';
dotenv.config();

export function loadConfig() {
  const required = ['PRIVATE_KEY'];
  for (const key of required) {
    if (!process.env[key]) throw new Error(`Missing env var: ${key}`);
  }

  return {
    // ── Wallet ──────────────────────────────────────────────────────────────
    PRIVATE_KEY: process.env.PRIVATE_KEY,

    // ── Network ─────────────────────────────────────────────────────────────
    RPC_URL: process.env.RPC_URL || 'https://mainnet.base.org',
    CHAIN_ID: 8453,

    // ── DEX: Uniswap v3 on Base ──────────────────────────────────────────────
    ROUTER_ADDRESS: '0x2626664c2603336E57B271c5C0b26F421741e481',  // Uniswap v3 SwapRouter02
    WETH_ADDRESS:   '0x4200000000000000000000000000000000000006',   // WETH on Base
    FACTORY_ADDRESS:'0x33128a8fC17869897dcE68Ed026d694621f6FDfD',  // Uniswap v3 Factory

    // ── Trading Parameters ───────────────────────────────────────────────────
    BUY_AMOUNT_ETH:   parseFloat(process.env.BUY_AMOUNT_ETH   || '0.01'),  // ETH per trade
    SLIPPAGE_BPS:     parseInt(process.env.SLIPPAGE_BPS         || '500'),  // 5% slippage
    MAX_POSITIONS:    parseInt(process.env.MAX_POSITIONS         || '5'),   // max open trades
    SELL_PERCENT:     parseFloat(process.env.SELL_PERCENT       || '0.80'), // sell 80% at 2X
    PROFIT_TARGET_X:  parseFloat(process.env.PROFIT_TARGET_X   || '2.0'),  // 2x target
    STOP_LOSS_PCT:    parseFloat(process.env.STOP_LOSS_PCT      || '0.40'), // stop at -40%

    // ── Scanner Thresholds ───────────────────────────────────────────────────
    MIN_LIQUIDITY_USD: parseFloat(process.env.MIN_LIQUIDITY_USD || '5000'),   // $5k min liq
    MIN_VOLUME_5M_USD: parseFloat(process.env.MIN_VOLUME_5M_USD || '2000'),   // $2k vol in 5m
    MIN_BUY_TXNS_5M:   parseInt(process.env.MIN_BUY_TXNS_5M     || '10'),    // 10 buys in 5m
    MAX_AGE_HOURS:     parseFloat(process.env.MAX_AGE_HOURS      || '2'),     // token < 2h old
    MIN_PRICE_CHANGE_5M: parseFloat(process.env.MIN_PRICE_CHANGE || '10'),   // +10% in 5m

    // ── API Keys (optional but recommended for higher rate limits) ────────────
    DEXTOOLS_API_KEY: process.env.DEXTOOLS_API_KEY || '',
  };
}
