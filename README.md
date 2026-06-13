# 🤖 Autonomous Memecoin Trading Bot — Base Blockchain

An autonomous trading bot that scans for newly launched memecoins on Base blockchain with buy momentum, executes purchases automatically, and sells 80% of holdings at 2X price target.

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    MEMECOIN BOT                              │
│                                                             │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐  │
│  │   SCANNER    │    │   TRADER     │    │  PORTFOLIO   │  │
│  │              │    │              │    │   MANAGER    │  │
│  │ DexScreener  │───▶│ Buy Logic    │───▶│              │  │
│  │ Pump.fun     │    │ Sell Logic   │    │ Tracks P&L   │  │
│  │ GraFun       │    │              │    │ Saves state  │  │
│  └──────────────┘    └──────────────┘    └──────────────┘  │
│         │                    │                              │
│         ▼                    ▼                              │
│  ┌──────────────┐    ┌──────────────┐                      │
│  │  Momentum    │    │ Uniswap v3   │                      │
│  │  Filters     │    │ on Base      │                      │
│  └──────────────┘    └──────────────┘                      │
└─────────────────────────────────────────────────────────────┘
```

---

## ⚡ Quick Start

### 1. Clone and install
```bash
git clone <your-repo>
cd memecoin-bot
npm install
```

### 2. Generate a wallet (or use existing)
```bash
node src/wallet-generator.js
```
This creates `.env` with a fresh wallet address + private key.

### 3. Fund the wallet
Send **ETH on Base network** to the address shown.
- Minimum recommended: **0.1 ETH** (~$250)
- Bot spends `BUY_AMOUNT_ETH` (default: 0.01 ETH) per trade

### 4. Configure settings (optional)
Edit `.env` to tune:
```env
BUY_AMOUNT_ETH=0.01    # Amount per trade
MAX_POSITIONS=5         # Max concurrent positions
PROFIT_TARGET_X=2.0     # Sell at 2X
SELL_PERCENT=0.80       # Sell 80% at target
STOP_LOSS_PCT=0.40      # Exit at -40%
MIN_LIQUIDITY_USD=5000  # Min pool liquidity
```

### 5. Run the bot
```bash
npm start
```

---

## 🌐 Deploy 24/7 (Free Cloud Hosting)

### Option A: Railway (Recommended)
1. Go to [railway.app](https://railway.app) → New Project → GitHub repo
2. Add environment variables from your `.env` under **Variables**
3. Railway auto-deploys and keeps it running 24/7

### Option B: Render.com
1. Go to [render.com](https://render.com) → New Background Worker
2. Connect GitHub repo
3. Build: `npm install` | Start: `node src/index.js`
4. Add env vars from your `.env`

### Option C: Fly.io (Docker)
```bash
flyctl auth login
flyctl launch
flyctl secrets set PRIVATE_KEY=0x...
flyctl deploy
```

---

## 📊 Trading Strategy

| Parameter | Default | Description |
|-----------|---------|-------------|
| Scan interval | 60s | How often to scan for new tokens |
| Sell check | 30s | How often to check sell conditions |
| Buy amount | 0.01 ETH | ETH per trade |
| Profit target | 2.0X | Sell 80% when price doubles |
| Stop loss | -40% | Exit to prevent larger losses |
| Time exit | 4h | Exit stale positions |
| Max positions | 5 | Max concurrent open trades |

### Token Filters (all must pass):
- ✅ Token age < 2 hours
- ✅ Pool liquidity > $5,000
- ✅ 5-minute volume > $2,000
- ✅ Buy transactions in 5m > 10
- ✅ Buy/sell ratio > 60% buys
- ✅ 5m price change > +10% (DexScreener tokens)

---

## 🔑 Wallet Details

```
Wallet Address:  (run `node src/wallet-generator.js` to generate)
Private Key:     Stored in .env — NEVER share
Network:         Base Mainnet (Chain ID: 8453)
```

**To view your address from the private key:**
```javascript
import { ethers } from 'ethers';
const wallet = new ethers.Wallet(process.env.PRIVATE_KEY);
console.log(wallet.address);
```

---

## 🔒 Security Best Practices

1. **Never commit `.env`** — it's in `.gitignore` for a reason
2. **Use Railway/Render secrets** — not environment files in production
3. **Only fund what you can lose** — memecoins are extremely risky
4. **Monitor logs regularly** — `./logs/bot.log`
5. **Start with small amounts** — test with 0.001 ETH first
6. **Get a paid RPC** — public endpoints rate-limit aggressively
   - Alchemy: [alchemy.com](https://alchemy.com) (free tier = 300M/mo)
   - QuickNode: [quicknode.com](https://quicknode.com)

---

## 📡 API Sources

| Source | Endpoint | Data |
|--------|----------|------|
| DexScreener | `api.dexscreener.com` | Price, volume, liquidity |
| Pump.fun | `frontend-api.pump.fun` | New launches, bonding curve |
| GraFun | `api.gra.fun` | Base token launches |

---

## ⚠️ Risk Disclaimer

This bot trades memecoins autonomously. Memecoins are:
- Highly volatile (can go to zero in minutes)
- Often rugged or abandoned
- Speculative instruments with no underlying value

**Only fund with money you are prepared to lose entirely.**
The creators of this bot take no responsibility for trading losses.
