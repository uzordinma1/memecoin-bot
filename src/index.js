/**
 * AUTONOMOUS MEMECOIN TRADING BOT — BASE BLOCKCHAIN
 * Scans: DexScreener, DEXTools, Pump.fun, GraFun
 * Strategy: Buy on momentum → Sell 80% at 2X
 */

import { ethers } from 'ethers';
import { logger } from './logger.js';
import { TokenScanner } from './scanner.js';
import { TradingEngine } from './trader.js';
import { PortfolioManager } from './portfolio.js';
import { loadConfig } from './config.js';
import cron from 'node-cron';

async function main() {
  logger.info('🚀 Memecoin Trading Bot Starting...');
  logger.info('📡 Network: Base Mainnet');

  const config = loadConfig();

  // Init provider + wallet
  const provider = new ethers.JsonRpcProvider(config.RPC_URL);
  const wallet = new ethers.Wallet(config.PRIVATE_KEY, provider);

  logger.info(`💼 Wallet: ${wallet.address}`);

  const balance = await provider.getBalance(wallet.address);
  logger.info(`💰 Balance: ${ethers.formatEther(balance)} ETH`);

  if (balance === 0n) {
    logger.warn('⚠️  Wallet has 0 ETH. Fund it before the bot can trade.');
    logger.warn(`📮 Send ETH on Base to: ${wallet.address}`);
  }

  const portfolio = new PortfolioManager();
  const scanner  = new TokenScanner(config);
  const trader   = new TradingEngine(wallet, provider, portfolio, config);

  // ─── SCAN LOOP: every 60 seconds ───────────────────────────────────────────
  cron.schedule('*/60 * * * * *', async () => {
    try {
      logger.info('🔍 Scanning for new momentum tokens...');
      const candidates = await scanner.findMomentumTokens();

      for (const token of candidates) {
        const alreadyHeld = portfolio.isHeld(token.address);
        if (alreadyHeld) continue;

        logger.info(`✅ Candidate: ${token.symbol} | Liq: $${token.liquidity} | Vol: $${token.volume}`);
        await trader.buy(token);
      }
    } catch (err) {
      logger.error('Scan error:', err.message);
    }
  });

  // ─── SELL LOOP: check every 30 seconds ─────────────────────────────────────
  cron.schedule('*/30 * * * * *', async () => {
    try {
      const positions = portfolio.getOpenPositions();
      for (const pos of positions) {
        await trader.checkAndSell(pos);
      }
    } catch (err) {
      logger.error('Sell check error:', err.message);
    }
  });

  // ─── PORTFOLIO STATUS: every 5 minutes ────────────────────────────────────
  cron.schedule('*/5 * * * *', () => {
    portfolio.printSummary();
  });

  logger.info('✅ Bot is running. Press Ctrl+C to stop.');
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
