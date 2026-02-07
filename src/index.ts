import express from 'express';
import { CONFIG } from './config';
import { AdapterManager } from './adapters/adapter-manager';
import { ChatHandler } from './chat/handler';
import { WalletManager } from './wallet/manager';
import { SUBNET_REGISTRY } from './subnets/registry';

/**
 * GLUE - The Universal Bittensor Subnet Adapter
 *
 * Built on OpenServ platform with BRAID reasoning for intelligent
 * multi-subnet orchestration through a simple chat interface.
 *
 * Architecture:
 *   Chat Interface → Intent Parser → BRAID Orchestrator → Subnet Adapters
 *                                                          ↕
 *                                                   Wallet Manager
 *
 * OpenServ Integration:
 *   - Deployed as an OpenServ custom agent (TypeScript SDK)
 *   - Webhook trigger for incoming requests
 *   - REST API callback for returning results
 *   - BRAID reasoning for 70x cost-efficient orchestration
 */

// ─── Initialize Core Services ──────────────────────────────────────────────

const adapterManager = new AdapterManager();
const chatHandler = new ChatHandler(adapterManager);
const walletManager = new WalletManager(adapterManager);

// ─── Express Server (OpenServ Agent Endpoint) ──────────────────────────────

const app = express();
app.use(express.json());

/**
 * Health check endpoint for OpenServ agent registration.
 */
app.get('/health', (_req, res) => {
  const walletStatus = walletManager.getStatus();
  const enabledSubnets = adapterManager.getEnabledSubnets();

  res.json({
    status: 'ok',
    agent: 'GLUE Subnet Adapter',
    version: '1.0.0',
    subnets: {
      total: SUBNET_REGISTRY.length,
      enabled: enabledSubnets.length,
      configured: walletStatus.totalConfigured,
    },
    wallet: {
      connected: walletStatus.connected,
      address: walletStatus.address,
    },
  });
});

/**
 * Main chat endpoint - receives messages from OpenServ workflow tasks.
 * This is the primary interface that OpenServ triggers via webhook.
 *
 * Expected payload from OpenServ:
 *   { "sessionId": "...", "message": "user's natural language query" }
 */
app.post('/chat', async (req, res) => {
  try {
    const { sessionId, message } = req.body;

    if (!message) {
      res.status(400).json({ error: 'Message is required' });
      return;
    }

    const response = await chatHandler.handleMessage(
      sessionId ?? `session_${Date.now()}`,
      message
    );

    res.json({
      response,
      sessionId,
      timestamp: Date.now(),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Internal error';
    res.status(500).json({ error: message });
  }
});

/**
 * OpenServ webhook endpoint - receives workflow trigger events.
 * Maps to the OpenServ Webhook Trigger → GLUE Agent flow.
 */
app.post('/webhook', async (req, res) => {
  try {
    const { trigger_data, session_id } = req.body;
    const userMessage = trigger_data?.message ?? trigger_data?.input ?? JSON.stringify(trigger_data);

    const response = await chatHandler.handleMessage(
      session_id ?? `webhook_${Date.now()}`,
      userMessage
    );

    // If callback URL is configured, send result back to OpenServ workflow
    if (CONFIG.callbackUrl) {
      try {
        const axios = (await import('axios')).default;
        await axios.post(CONFIG.callbackUrl, {
          session_id,
          response,
          timestamp: Date.now(),
        });
      } catch {
        // Callback failure is non-fatal - response still returned directly
      }
    }

    res.json({ response, session_id });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Webhook processing failed';
    res.status(500).json({ error: message });
  }
});

/**
 * Wallet connection endpoint.
 * Triggers auto-key generation for supported subnets.
 */
app.post('/wallet/connect', async (req, res) => {
  try {
    const { address, privateKey } = req.body;

    if (!address) {
      res.status(400).json({ error: 'Wallet address is required' });
      return;
    }

    const walletInfo = await walletManager.connectWallet(address, privateKey);
    const keyResults = await walletManager.autoGenerateKeys();

    const successful = keyResults.filter((r) => r.success);
    const failed = keyResults.filter((r) => !r.success);

    res.json({
      connected: true,
      address: walletInfo.address,
      keysGenerated: successful.length,
      keysFailed: failed.length,
      results: keyResults.map((r) => ({
        subnetId: r.subnetId,
        success: r.success,
        error: r.error,
      })),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Wallet connection failed';
    res.status(500).json({ error: message });
  }
});

/**
 * Manual API key configuration endpoint.
 */
app.post('/keys/set', (req, res) => {
  try {
    const { subnetId, apiKey } = req.body;

    if (!subnetId || !apiKey) {
      res.status(400).json({ error: 'subnetId and apiKey are required' });
      return;
    }

    walletManager.setManualKey(subnetId, apiKey);

    res.json({
      success: true,
      subnetId,
      message: `API key configured for subnet ${subnetId}`,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Key configuration failed';
    res.status(500).json({ error: message });
  }
});

/**
 * Subnet status endpoint.
 */
app.get('/subnets', (_req, res) => {
  const status = adapterManager.getStatus();
  res.json({ subnets: status, total: status.length });
});

/**
 * Toggle subnet endpoint.
 */
app.post('/subnets/:id/toggle', (req, res) => {
  const subnetId = parseInt(req.params.id, 10);
  const enabled = adapterManager.toggleSubnet(subnetId);

  res.json({
    subnetId,
    enabled,
    message: `Subnet ${subnetId} is now ${enabled ? 'enabled' : 'disabled'}`,
  });
});

/**
 * OpenServ REST API callback endpoint.
 * Receives results from other agents in the workflow.
 */
app.post('/api/callback', (req, res) => {
  const { session_id, data } = req.body;
  // Process callback data from other OpenServ agents
  res.json({ received: true, session_id });
});

// ─── Start Server ──────────────────────────────────────────────────────────

app.listen(CONFIG.port, () => {
  const enabledCount = adapterManager.getEnabledSubnets().length;

  console.log(`
  ╔═══════════════════════════════════════════════════════╗
  ║                                                       ║
  ║   GLUE - Universal Bittensor Subnet Adapter           ║
  ║   Powered by OpenServ BRAID Reasoning                 ║
  ║                                                       ║
  ║   Server:  http://localhost:${CONFIG.port}                  ║
  ║   Subnets: ${SUBNET_REGISTRY.length} registered, ${enabledCount} enabled              ║
  ║                                                       ║
  ║   Endpoints:                                          ║
  ║     POST /chat          - Chat interface               ║
  ║     POST /webhook       - OpenServ webhook trigger     ║
  ║     POST /wallet/connect - Connect wallet              ║
  ║     GET  /subnets       - List all subnets             ║
  ║     GET  /health        - Health check                 ║
  ║                                                       ║
  ╚═══════════════════════════════════════════════════════╝
  `);
});

export { app, adapterManager, chatHandler, walletManager };
