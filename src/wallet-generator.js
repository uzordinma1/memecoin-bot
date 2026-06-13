/**
 * WALLET GENERATOR
 * Run once to generate a new wallet for the bot
 * Usage: node src/wallet-generator.js
 */

import { ethers } from 'ethers';
import fs from 'fs';

const wallet = ethers.Wallet.createRandom();

const info = {
  address:    wallet.address,
  privateKey: wallet.privateKey,
  mnemonic:   wallet.mnemonic?.phrase || '(no mnemonic)',
  network:    'Base Mainnet (Chain ID: 8453)',
  generated:  new Date().toISOString(),
};

console.log('\n╔══════════════════════════════════════════════════════════════╗');
console.log('║           🤖 MEMECOIN BOT — NEW WALLET GENERATED            ║');
console.log('╚══════════════════════════════════════════════════════════════╝\n');
console.log(`📮 Address:     ${info.address}`);
console.log(`🔑 Private Key: ${info.privateKey}`);
console.log(`📝 Mnemonic:    ${info.mnemonic}`);
console.log(`🌐 Network:     ${info.network}`);
console.log('\n⚠️  SECURITY WARNINGS:');
console.log('  • NEVER share your private key or mnemonic with anyone');
console.log('  • Store the mnemonic in a safe offline location');
console.log('  • Only fund this wallet with money you can afford to lose');
console.log('  • This wallet is for automated trading — treat it as hot wallet\n');

// Save to .env template
const envContent = `# ═══════════════════════════════════════════════
# MEMECOIN BOT — ENVIRONMENT CONFIGURATION
# Generated: ${info.generated}
# ═══════════════════════════════════════════════

# REQUIRED: Your wallet private key
PRIVATE_KEY=${info.privateKey}

# OPTIONAL: Custom RPC (faster = better; get a free one from Alchemy/QuickNode)
RPC_URL=https://mainnet.base.org

# OPTIONAL: Trading parameters
BUY_AMOUNT_ETH=0.01
MAX_POSITIONS=5
SLIPPAGE_BPS=500
PROFIT_TARGET_X=2.0
STOP_LOSS_PCT=0.40
SELL_PERCENT=0.80

# OPTIONAL: Scanner thresholds
MIN_LIQUIDITY_USD=5000
MIN_VOLUME_5M_USD=2000
MIN_BUY_TXNS_5M=10
MAX_AGE_HOURS=2
MIN_PRICE_CHANGE=10

# OPTIONAL: API keys for higher rate limits
# DEXTOOLS_API_KEY=your_key_here
`;

fs.writeFileSync('.env', envContent);
console.log('✅ .env file written with your private key');
console.log('✅ Fund this address on BASE network, then run: npm start\n');
