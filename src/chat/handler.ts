import {
  ChatMessage,
  ChatSession,
  ParsedIntent,
  BraidResult,
} from '../types';
import { IntentParser } from './intent-parser';
import { BraidOrchestrator } from '../braid/orchestrator';
import { AdapterManager } from '../adapters/adapter-manager';
import { SUBNET_MAP, SUBNET_REGISTRY } from '../subnets/registry';
import { COMBINATION_TEMPLATES } from '../braid/orchestrator';

/**
 * ChatHandler manages the conversational interface for GLUE.
 * It receives natural language messages, parses intents, orchestrates
 * subnet calls via BRAID, and formats responses for the user.
 */
export class ChatHandler {
  private parser: IntentParser;
  private orchestrator: BraidOrchestrator;
  private adapterManager: AdapterManager;
  private sessions: Map<string, ChatSession> = new Map();

  constructor(adapterManager: AdapterManager) {
    this.parser = new IntentParser();
    this.orchestrator = new BraidOrchestrator(adapterManager);
    this.adapterManager = adapterManager;
  }

  /** Process an incoming chat message and return a response */
  async handleMessage(sessionId: string, userMessage: string): Promise<string> {
    const session = this.getOrCreateSession(sessionId);

    // Record user message
    session.messages.push({
      role: 'user',
      content: userMessage,
      timestamp: Date.now(),
    });

    // Parse intent
    const intent = this.parser.parse(userMessage);

    // Route to handler based on intent type
    let response: string;
    switch (intent.type) {
      case 'help':
        response = this.handleHelp();
        break;
      case 'status':
        response = this.handleStatus();
        break;
      case 'configure':
        response = this.handleConfigure(intent);
        break;
      case 'query':
      case 'combine':
        response = await this.handleQuery(intent);
        break;
      default:
        response = this.handleHelp();
    }

    // Record assistant response
    session.messages.push({
      role: 'assistant',
      content: response,
      timestamp: Date.now(),
      metadata: {
        subnetsUsed: intent.targetSubnets,
      },
    });

    return response;
  }

  // ─── Intent Handlers ─────────────────────────────────────────────────

  private handleHelp(): string {
    return [
      '## GLUE - Universal Bittensor Subnet Adapter',
      '',
      '**Chat Commands:**',
      '- Ask any question to query relevant subnets',
      '- `status` - View all subnets and their status',
      '- `enable <subnet>` - Enable a subnet (by name or SN number)',
      '- `disable <subnet>` - Disable a subnet',
      '- `toggle <subnet>` - Toggle a subnet on/off',
      '',
      '**Combination Queries:**',
      '- Mention multiple subnets to combine them',
      '- Use "then" for sequential processing',
      '- Use "combine" or "together" for aggregation',
      '- Use "pipeline" for data transformation chains',
      '',
      '**Pre-built Templates:**',
      ...Object.values(COMBINATION_TEMPLATES).map(
        (t) => `- **${t.name}**: ${t.description}`
      ),
      '',
      '**Examples:**',
      '- "Search for AI research papers using Data Universe and OpenKaito"',
      '- "Generate an image with Nineteen then store it on Hippius"',
      '- "Trading intelligence report using Taoshi and S&P 500 Oracle"',
      '- "Research pipeline on quantum computing"',
    ].join('\n');
  }

  private handleStatus(): string {
    const status = this.adapterManager.getStatus();
    const enabled = status.filter((s) => s.enabled);
    const withKeys = status.filter((s) => s.hasCredentials);

    const lines = [
      '## Subnet Status Dashboard',
      '',
      `**Total:** ${status.length} subnets | **Enabled:** ${enabled.length} | **Configured:** ${withKeys.length}`,
      '',
      '### Enabled Subnets:',
    ];

    if (enabled.length === 0) {
      lines.push('_No subnets enabled. Use `enable <subnet>` to get started._');
    } else {
      for (const s of enabled) {
        const keyIcon = s.hasCredentials ? '🔑' : '⚠️';
        lines.push(`- **SN${s.id} ${s.name}** [${s.category}] ${keyIcon}`);
      }
    }

    lines.push('', '### Available Categories:');
    const categories = [...new Set(status.map((s) => s.category))].sort();
    lines.push(categories.map((c) => `\`${c}\``).join(', '));

    return lines.join('\n');
  }

  private handleConfigure(intent: ParsedIntent): string {
    if (intent.targetSubnets.length === 0) {
      return 'Please specify which subnet to configure. Use a subnet name or SN number.\n\nExamples: `enable Chutes`, `toggle SN64`, `disable Hippius`';
    }

    const results: string[] = ['## Configuration Update\n'];

    for (const subnetId of intent.targetSubnets) {
      const config = SUBNET_MAP.get(subnetId);
      if (!config) {
        results.push(`- **SN${subnetId}**: Not found in registry`);
        continue;
      }

      switch (intent.action) {
        case 'enable':
          this.adapterManager.enableSubnet(subnetId);
          results.push(`- **SN${subnetId} ${config.name}**: Enabled`);
          break;
        case 'disable':
          this.adapterManager.disableSubnet(subnetId);
          results.push(`- **SN${subnetId} ${config.name}**: Disabled`);
          break;
        case 'toggle': {
          const nowEnabled = this.adapterManager.toggleSubnet(subnetId);
          results.push(`- **SN${subnetId} ${config.name}**: ${nowEnabled ? 'Enabled' : 'Disabled'}`);
          break;
        }
        case 'configure':
        case 'connect':
          results.push(`- **SN${subnetId} ${config.name}**: Auth method: \`${config.authMethod}\``);
          results.push(`  Key page: ${config.endpoint}`);
          if (config.notes) results.push(`  Note: ${config.notes}`);
          break;
      }
    }

    return results.join('\n');
  }

  private async handleQuery(intent: ParsedIntent): Promise<string> {
    if (intent.targetSubnets.length === 0) {
      return [
        "I couldn't identify which subnets to use for your request.",
        '',
        'Try being more specific or mention subnet names/numbers directly.',
        'Type `help` for usage examples or `status` to see available subnets.',
      ].join('\n');
    }

    // For combine intents, use BRAID orchestration
    if (intent.type === 'combine' && intent.targetSubnets.length > 1) {
      return this.handleCombineQuery(intent);
    }

    // Single subnet query
    const subnetId = intent.targetSubnets[0];
    const config = SUBNET_MAP.get(subnetId);

    const result = await this.adapterManager.execute(subnetId, intent.action, intent.params);

    if (!result.success) {
      return [
        `## Query to ${config?.name ?? 'Unknown'} (SN${subnetId})`,
        '',
        `**Error:** ${result.error}`,
        '',
        result.error?.includes('not enabled')
          ? `Use \`enable SN${subnetId}\` to enable this subnet.`
          : result.error?.includes('No credentials')
            ? `Configure API key at: ${config?.endpoint}`
            : 'Please check subnet status and try again.',
      ].join('\n');
    }

    return [
      `## Response from ${config?.name} (SN${subnetId})`,
      '',
      `**Action:** ${intent.action}`,
      `**Latency:** ${result.latencyMs}ms`,
      '',
      '```json',
      JSON.stringify(result.data, null, 2),
      '```',
    ].join('\n');
  }

  private async handleCombineQuery(intent: ParsedIntent): Promise<string> {
    const result: BraidResult = await this.orchestrator.orchestrate(intent);

    const subnetNames = intent.targetSubnets
      .map((id) => SUBNET_MAP.get(id)?.name ?? `SN${id}`)
      .join(' + ');

    const lines = [
      `## BRAID Combined Output: ${subnetNames}`,
      '',
      `**Strategy:** ${result.steps.length > 0 ? intent.combinationHint ?? 'auto' : 'none'}`,
      `**Subnets Used:** ${result.subnetsUsed.length}`,
      `**Total Latency:** ${result.totalLatencyMs}ms`,
      '',
      '### Reasoning',
      result.reasoning,
      '',
      '### Combined Result',
      '```json',
      JSON.stringify(result.combinedOutput, null, 2),
      '```',
    ];

    return lines.join('\n');
  }

  // ─── Session Management ──────────────────────────────────────────────

  private getOrCreateSession(sessionId: string): ChatSession {
    let session = this.sessions.get(sessionId);
    if (!session) {
      session = {
        id: sessionId,
        messages: [],
        enabledSubnets: [],
        createdAt: Date.now(),
      };
      this.sessions.set(sessionId, session);
    }
    return session;
  }

  getSession(sessionId: string): ChatSession | undefined {
    return this.sessions.get(sessionId);
  }
}
