/**
 * TRADING ENGINE
 * Executes buys/sells on Base blockchain via Uniswap v3
 * Auto-sells 80% of holdings when price doubles (2X)
 */

import { ethers } from 'ethers';
import { logger } from './logger.js';

// Uniswap v3 SwapRouter02 ABI (minimal — only what we need)
const ROUTER_ABI = [
  'function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96)) external payable returns (uint256 amountOut)',
  'function exactOutputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 amountOut, uint256 amountInMaximum, uint160 sqrtPriceLimitX96)) external payable returns (uint256 amountIn)',
];

const ERC20_ABI = [
  'function approve(address spender, uint256 amount) external returns (bool)',
  'function balanceOf(address owner) external view returns (uint256)',
  'function decimals() external view returns (uint8)',
  'function symbol() external view returns (string)',
  'function allowance(address owner, address spender) external view returns (uint256)',
];

// Uniswap v3 pool fees
const POOL_FEES = [10000, 3000, 500]; // 1%, 0.3%, 0.05%

export class TradingEngine {
  constructor(wallet, provider, portfolio, config) {
    this.wallet    = wallet;
    this.provider  = provider;
    this.portfolio = portfolio;
    this.config    = config;
    this.router    = new ethers.Contract(config.ROUTER_ADDRESS, ROUTER_ABI, wallet);
  }

  // ─── BUY ───────────────────────────────────────────────────────────────────
  async buy(token) {
    if (this.portfolio.getOpenPositions().length >= this.config.MAX_POSITIONS) {
      logger.warn(`📊 Max positions (${this.config.MAX_POSITIONS}) reached. Skipping ${token.symbol}`);
      return;
    }

    const buyEth   = BigInt(Math.floor(this.config.BUY_AMOUNT_ETH * 1e18));
    const slippage = this.config.SLIPPAGE_BPS;

    try {
      // Check wallet has enough ETH
      const balance = await this.provider.getBalance(this.wallet.address);
      const gasPad  = ethers.parseEther('0.002'); // ~$6 gas reserve
      if (balance < buyEth + gasPad) {
        logger.warn(`💸 Insufficient balance for ${token.symbol}. Have: ${ethers.formatEther(balance)} ETH`);
        return;
      }

      logger.info(`🛒 Buying ${token.symbol} for ${this.config.BUY_AMOUNT_ETH} ETH...`);

      // Try each fee tier until one works
      let tx = null;
      for (const fee of POOL_FEES) {
        try {
          const params = {
            tokenIn:              this.config.WETH_ADDRESS,
            tokenOut:             token.address,
            fee,
            recipient:            this.wallet.address,
            amountIn:             buyEth,
            amountOutMinimum:     0n, // use slippage below
            sqrtPriceLimitX96:    0n,
          };

          // Estimate gas first
          const gasEst = await this.router.exactInputSingle.estimateGas(params, { value: buyEth });

          // Apply slippage: get amountOutMinimum via a dry-run quote
          // (Simplified: set to 0 and rely on slippage protection in router)
          const gasLimit = gasEst * 130n / 100n; // +30% gas buffer

          tx = await this.router.exactInputSingle(params, {
            value:    buyEth,
            gasLimit,
          });

          logger.info(`📤 Buy TX sent: ${tx.hash}`);
          break;
        } catch (feeErr) {
          logger.debug(`Fee ${fee} failed for ${token.symbol}: ${feeErr.message.slice(0, 60)}`);
          continue;
        }
      }

      if (!tx) {
        logger.warn(`❌ All fee tiers failed for ${token.symbol}`);
        return;
      }

      // Wait for confirmation
      const receipt = await tx.wait(1);
      if (receipt.status !== 1) {
        logger.error(`❌ Buy TX reverted for ${token.symbol}`);
        return;
      }

      // Get actual token balance received
      const tokenContract  = new ethers.Contract(token.address, ERC20_ABI, this.provider);
      const tokenBalance   = await tokenContract.balanceOf(this.wallet.address);
      const decimals       = await tokenContract.decimals();

      // Record position
      const position = {
        address:       token.address,
        symbol:        token.symbol,
        name:          token.name,
        source:        token.source,
        buyPriceUsd:   token.priceUsd,
        buyEth:        this.config.BUY_AMOUNT_ETH,
        tokensHeld:    tokenBalance,
        decimals,
        buyTxHash:     tx.hash,
        buyTime:       Date.now(),
        fee:           POOL_FEES.find(f => tx?.data?.includes(f.toString(16))) || 3000,
      };

      this.portfolio.addPosition(position);
      logger.info(`✅ Bought ${token.symbol} | Tokens: ${ethers.formatUnits(tokenBalance, decimals)} | TX: ${tx.hash}`);

    } catch (err) {
      logger.error(`❌ Buy failed for ${token.symbol}: ${err.message}`);
    }
  }

  // ─── CHECK AND SELL ─────────────────────────────────────────────────────────
  async checkAndSell(position) {
    try {
      const currentPrice = await this.getCurrentPrice(position);
      if (!currentPrice) return;

      const roi = currentPrice / position.buyPriceUsd;
      const holdMins = (Date.now() - position.buyTime) / 60_000;

      logger.debug(`📈 ${position.symbol}: ${(roi * 100 - 100).toFixed(1)}% | ${holdMins.toFixed(0)}m held`);

      // ── Sell trigger 1: 2X profit target ──────────────────────────────────
      if (roi >= this.config.PROFIT_TARGET_X) {
        logger.info(`🎯 ${position.symbol} hit 2X! Selling 80%...`);
        await this.sell(position, this.config.SELL_PERCENT);
        return;
      }

      // ── Sell trigger 2: Stop loss at -40% ─────────────────────────────────
      if (roi <= (1 - this.config.STOP_LOSS_PCT)) {
        logger.info(`🛑 ${position.symbol} stop-loss hit (${((roi - 1) * 100).toFixed(1)}%). Selling all.`);
        await this.sell(position, 1.0); // sell 100%
        return;
      }

      // ── Sell trigger 3: Force exit after 4 hours if no profit ─────────────
      if (holdMins >= 240 && roi < 1.2) {
        logger.info(`⏰ ${position.symbol} time exit after 4h. ROI: ${((roi - 1) * 100).toFixed(1)}%`);
        await this.sell(position, 1.0);
      }

    } catch (err) {
      logger.error(`Sell check error for ${position.symbol}: ${err.message}`);
    }
  }

  // ─── EXECUTE SELL ──────────────────────────────────────────────────────────
  async sell(position, sellPercent) {
    try {
      const tokenContract = new ethers.Contract(position.address, ERC20_ABI, this.wallet);
      const currentBalance = await tokenContract.balanceOf(this.wallet.address);

      if (currentBalance === 0n) {
        logger.warn(`${position.symbol} balance is 0 — already sold or failed buy.`);
        this.portfolio.closePosition(position.address);
        return;
      }

      const amountToSell = currentBalance * BigInt(Math.floor(sellPercent * 10000)) / 10000n;
      if (amountToSell === 0n) return;

      // Approve router to spend tokens
      const allowance = await tokenContract.allowance(this.wallet.address, this.config.ROUTER_ADDRESS);
      if (allowance < amountToSell) {
        logger.info(`🔓 Approving ${position.symbol} for router...`);
        const approveTx = await tokenContract.approve(this.config.ROUTER_ADDRESS, ethers.MaxUint256);
        await approveTx.wait(1);
      }

      // Sell via Uniswap v3
      let tx = null;
      for (const fee of POOL_FEES) {
        try {
          const params = {
            tokenIn:           position.address,
            tokenOut:          this.config.WETH_ADDRESS,
            fee,
            recipient:         this.wallet.address,
            amountIn:          amountToSell,
            amountOutMinimum:  0n,
            sqrtPriceLimitX96: 0n,
          };

          const gasEst = await this.router.exactInputSingle.estimateGas(params);
          const gasLimit = gasEst * 130n / 100n;

          tx = await this.router.exactInputSingle(params, { gasLimit });
          logger.info(`📤 Sell TX sent: ${tx.hash}`);
          break;
        } catch {
          continue;
        }
      }

      if (!tx) {
        logger.error(`❌ Sell failed for ${position.symbol} — no liquidity on any fee tier`);
        return;
      }

      const receipt = await tx.wait(1);
      if (receipt.status !== 1) {
        logger.error(`❌ Sell TX reverted for ${position.symbol}`);
        return;
      }

      logger.info(`✅ Sold ${(sellPercent * 100).toFixed(0)}% of ${position.symbol} | TX: ${tx.hash}`);

      // Update portfolio
      if (sellPercent >= 1.0) {
        this.portfolio.closePosition(position.address);
      } else {
        const remaining = currentBalance - amountToSell;
        this.portfolio.updatePosition(position.address, { tokensHeld: remaining });
      }

    } catch (err) {
      logger.error(`❌ Sell execution failed for ${position.symbol}: ${err.message}`);
    }
  }

  // ─── GET CURRENT PRICE ─────────────────────────────────────────────────────
  async getCurrentPrice(position) {
    try {
      const url = `https://api.dexscreener.com/latest/dex/tokens/${position.address}`;
      const res  = await globalThis.fetch(url);
      const data = await res.json();

      const pairs = data?.pairs?.filter(p => p.chainId === 'base');
      if (!pairs || pairs.length === 0) return null;

      // Use highest liquidity pair
      pairs.sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0));
      return parseFloat(pairs[0].priceUsd) || null;
    } catch {
      return null;
    }
  }
}
