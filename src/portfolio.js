/**
 * PORTFOLIO MANAGER
 * Tracks open positions, P&L, and trade history
 * Persists to disk so bot survives restarts
 */

import { logger } from './logger.js';
import fs from 'fs';
import path from 'path';

const STATE_FILE = './data/portfolio.json';

export class PortfolioManager {
  constructor() {
    this.positions   = new Map(); // address → position
    this.closedTrades = [];
    this.totalPnlEth  = 0;
    this.load();
  }

  // ─── STATE PERSISTENCE ──────────────────────────────────────────────────────
  load() {
    try {
      if (fs.existsSync(STATE_FILE)) {
        const data = JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8'));
        this.positions    = new Map(Object.entries(data.positions || {}));
        this.closedTrades = data.closedTrades || [];
        this.totalPnlEth  = data.totalPnlEth  || 0;
        logger.info(`📂 Loaded ${this.positions.size} open positions from disk`);
      }
    } catch (err) {
      logger.warn('Could not load portfolio state:', err.message);
    }
  }

  save() {
    try {
      fs.mkdirSync('./data', { recursive: true });
      const data = {
        positions:    Object.fromEntries(this.positions),
        closedTrades: this.closedTrades.slice(-200), // keep last 200
        totalPnlEth:  this.totalPnlEth,
        lastSaved:    new Date().toISOString(),
      };
      fs.writeFileSync(STATE_FILE, JSON.stringify(data, null, 2));
    } catch (err) {
      logger.warn('Could not save portfolio state:', err.message);
    }
  }

  // ─── POSITION MANAGEMENT ────────────────────────────────────────────────────
  addPosition(position) {
    // Convert BigInt to string for JSON serialization
    const serializable = {
      ...position,
      tokensHeld: position.tokensHeld.toString(),
    };
    this.positions.set(position.address, serializable);
    this.save();
    logger.info(`📋 Position opened: ${position.symbol}`);
  }

  getOpenPositions() {
    return Array.from(this.positions.values()).map(p => ({
      ...p,
      tokensHeld: BigInt(p.tokensHeld), // restore BigInt
    }));
  }

  isHeld(address) {
    return this.positions.has(address?.toLowerCase());
  }

  updatePosition(address, updates) {
    const pos = this.positions.get(address);
    if (!pos) return;
    const updated = {
      ...pos,
      ...updates,
      tokensHeld: updates.tokensHeld !== undefined
        ? updates.tokensHeld.toString()
        : pos.tokensHeld,
    };
    this.positions.set(address, updated);
    this.save();
  }

  closePosition(address) {
    const pos = this.positions.get(address);
    if (pos) {
      const closed = { ...pos, closedAt: Date.now() };
      this.closedTrades.push(closed);
      this.positions.delete(address);
      this.save();
      logger.info(`📋 Position closed: ${pos.symbol}`);
    }
  }

  // ─── REPORTING ─────────────────────────────────────────────────────────────
  printSummary() {
    const positions = this.getOpenPositions();

    logger.info('═══════════════════════════════════════');
    logger.info('📊 PORTFOLIO SUMMARY');
    logger.info(`   Open positions:  ${positions.length}`);
    logger.info(`   Closed trades:   ${this.closedTrades.length}`);
    logger.info(`   Total P&L (ETH): ${this.totalPnlEth.toFixed(6)}`);

    if (positions.length > 0) {
      logger.info('   Open Positions:');
      for (const p of positions) {
        const holdMins = ((Date.now() - p.buyTime) / 60_000).toFixed(0);
        logger.info(`     ${p.symbol} | Bought: ${p.buyEth} ETH | ${holdMins}m ago | Source: ${p.source}`);
      }
    }
    logger.info('═══════════════════════════════════════');
  }
}
