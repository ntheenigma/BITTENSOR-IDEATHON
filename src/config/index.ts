import dotenv from 'dotenv';

dotenv.config();

export const CONFIG = {
  // Server
  port: parseInt(process.env.PORT ?? '3001', 10),
  callbackUrl: process.env.CALLBACK_URL ?? 'http://localhost:3001/api/callback',

  // OpenServ
  openservApiKey: process.env.OPENSERV_API_KEY ?? '',
  openservWebhookUrl: process.env.OPENSERV_WEBHOOK_URL ?? '',

  // Wallet
  walletPrivateKey: process.env.WALLET_PRIVATE_KEY ?? '',

  // Timeouts
  subnetTimeoutMs: 30_000,
  healthCheckTimeoutMs: 5_000,
  braidOrchestrationTimeoutMs: 120_000,
} as const;
