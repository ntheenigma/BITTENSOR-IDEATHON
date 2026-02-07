import { ParsedIntent, CombinationStrategy } from '../types';
import { SUBNET_REGISTRY, SUBNET_MAP } from '../subnets/registry';
import { COMBINATION_TEMPLATES } from '../braid/orchestrator';

/**
 * IntentParser analyzes natural language chat messages and extracts structured
 * intents: which subnets to invoke, what action to perform, and what combination
 * strategy to use.
 */
export class IntentParser {
  /** Parse a raw chat message into a structured intent */
  parse(input: string): ParsedIntent {
    const lower = input.toLowerCase().trim();

    // Check for configuration commands
    if (this.isConfigCommand(lower)) {
      return this.parseConfigIntent(lower, input);
    }

    // Check for status/help commands
    if (this.isStatusCommand(lower)) {
      return { type: 'status', targetSubnets: [], action: 'status', params: {}, rawInput: input };
    }
    if (this.isHelpCommand(lower)) {
      return { type: 'help', targetSubnets: [], action: 'help', params: {}, rawInput: input };
    }

    // Check for combination template matches
    const templateMatch = this.matchTemplate(lower);
    if (templateMatch) {
      return templateMatch;
    }

    // Check for explicit subnet references
    const mentionedSubnets = this.extractSubnetReferences(lower);

    // If multiple subnets mentioned, it's a combine intent
    if (mentionedSubnets.length > 1) {
      return {
        type: 'combine',
        targetSubnets: mentionedSubnets,
        action: this.extractAction(lower),
        params: this.extractParams(lower),
        rawInput: input,
        combinationHint: this.inferCombinationHint(lower),
      };
    }

    // Single subnet query
    if (mentionedSubnets.length === 1) {
      return {
        type: 'query',
        targetSubnets: mentionedSubnets,
        action: this.extractAction(lower),
        params: this.extractParams(lower),
        rawInput: input,
      };
    }

    // No explicit subnets - infer from intent keywords
    const inferred = this.inferSubnets(lower);
    return {
      type: inferred.length > 1 ? 'combine' : 'query',
      targetSubnets: inferred,
      action: this.extractAction(lower),
      params: { query: input, ...this.extractParams(lower) },
      rawInput: input,
      combinationHint: inferred.length > 1 ? this.inferCombinationHint(lower) : undefined,
    };
  }

  // ─── Command Detection ─────────────────────────────────────────────────

  private isConfigCommand(input: string): boolean {
    return /^(enable|disable|toggle|configure|connect|setup)\b/.test(input);
  }

  private isStatusCommand(input: string): boolean {
    return /^(status|list|show|subnets|dashboard)\b/.test(input);
  }

  private isHelpCommand(input: string): boolean {
    return /^(help|commands|what can you|how do i|usage)\b/.test(input);
  }

  // ─── Config Intent Parsing ─────────────────────────────────────────────

  private parseConfigIntent(lower: string, raw: string): ParsedIntent {
    const subnets = this.extractSubnetReferences(lower);
    let action = 'toggle';

    if (lower.startsWith('enable')) action = 'enable';
    else if (lower.startsWith('disable')) action = 'disable';
    else if (lower.startsWith('configure') || lower.startsWith('setup')) action = 'configure';
    else if (lower.startsWith('connect')) action = 'connect';

    return {
      type: 'configure',
      targetSubnets: subnets,
      action,
      params: {},
      rawInput: raw,
    };
  }

  // ─── Subnet Reference Extraction ──────────────────────────────────────

  private extractSubnetReferences(input: string): number[] {
    const found = new Set<number>();

    // Match by SN number (e.g., "sn64", "subnet 13", "sn 19")
    const snPattern = /(?:sn|subnet)\s*(\d+)/gi;
    let match;
    while ((match = snPattern.exec(input)) !== null) {
      const id = parseInt(match[1], 10);
      if (SUBNET_MAP.has(id)) {
        found.add(id);
      }
    }

    // Match by subnet name (case-insensitive)
    for (const config of SUBNET_REGISTRY) {
      const name = config.name.toLowerCase();
      if (input.includes(name)) {
        found.add(config.id);
      }
    }

    return [...found];
  }

  // ─── Template Matching ────────────────────────────────────────────────

  private matchTemplate(input: string): ParsedIntent | null {
    const templates = COMBINATION_TEMPLATES;

    if (input.includes('research') && (input.includes('pipeline') || input.includes('report'))) {
      return this.templateToIntent(templates.researchPipeline, input);
    }
    if (input.includes('trading') && (input.includes('intelligence') || input.includes('signal'))) {
      return this.templateToIntent(templates.tradingIntelligence, input);
    }
    if (input.includes('full-stack') || input.includes('fullstack') || (input.includes('build') && input.includes('app'))) {
      return this.templateToIntent(templates.fullStackAI, input);
    }
    if (input.includes('multi-modal') || input.includes('multimodal') || input.includes('content studio')) {
      return this.templateToIntent(templates.multiModalContent, input);
    }
    if (input.includes('training') && (input.includes('pipeline') || input.includes('loop') || input.includes('model'))) {
      return this.templateToIntent(templates.trainingLoop, input);
    }
    if (input.includes('security') && (input.includes('audit') || input.includes('privacy'))) {
      return this.templateToIntent(templates.securityAudit, input);
    }

    return null;
  }

  private templateToIntent(
    template: (typeof COMBINATION_TEMPLATES)[keyof typeof COMBINATION_TEMPLATES],
    input: string
  ): ParsedIntent {
    return {
      type: 'combine',
      targetSubnets: template.subnets,
      action: template.description,
      params: { template: template.name, steps: template.steps },
      rawInput: input,
      combinationHint: template.strategy,
    };
  }

  // ─── Action & Param Extraction ────────────────────────────────────────

  private extractAction(input: string): string {
    const actionVerbs = [
      'generate', 'create', 'analyze', 'predict', 'search', 'find',
      'train', 'deploy', 'store', 'compute', 'process', 'convert',
      'audit', 'verify', 'optimize', 'summarize', 'translate',
      'detect', 'classify', 'recommend', 'forecast', 'monitor',
    ];

    for (const verb of actionVerbs) {
      if (input.includes(verb)) return verb;
    }

    return 'query';
  }

  private extractParams(input: string): Record<string, unknown> {
    const params: Record<string, unknown> = {};

    // Extract quoted strings as query parameters
    const quoted = input.match(/"([^"]+)"/g);
    if (quoted) {
      params.queries = quoted.map((q) => q.replace(/"/g, ''));
    }

    // Extract URLs
    const urls = input.match(/https?:\/\/\S+/g);
    if (urls) {
      params.urls = urls;
    }

    // Extract numbers that aren't subnet IDs
    const numbers = input.match(/\b(\d+(?:\.\d+)?)\b/g);
    if (numbers) {
      params.numbers = numbers.map(Number).filter((n) => !SUBNET_MAP.has(n));
    }

    return params;
  }

  // ─── Subnet Inference from Keywords ───────────────────────────────────

  private inferSubnets(input: string): number[] {
    const categoryKeywords: Record<string, string[]> = {
      compute: ['compute', 'gpu', 'process', 'run', 'execute'],
      coding: ['code', 'programming', 'develop', 'software', 'script'],
      trading: ['trade', 'trading', 'market', 'stock', 'crypto', 'signal'],
      storage: ['store', 'storage', 'file', 'save', 'upload', 'download'],
      training: ['train', 'fine-tune', 'finetune', 'model', 'ml'],
      data: ['data', 'dataset', 'scrape', 'collect'],
      image: ['image', 'picture', 'photo', 'visual', 'draw'],
      video: ['video', 'clip', 'movie', 'animation'],
      audio: ['audio', 'sound', 'music', 'voice', 'speech'],
      text: ['text', 'write', 'article', 'content', 'essay'],
      search: ['search', 'find', 'look up', 'query', 'index'],
      news: ['news', 'article', 'journalism', 'headline'],
      weather: ['weather', 'forecast', 'climate', 'temperature'],
      finance: ['finance', 'investment', 'portfolio', 'quant'],
      sports: ['sports', 'game', 'match', 'score', 'bet'],
      health: ['health', 'medical', 'diagnosis', 'patient'],
      security: ['security', 'audit', 'vulnerability', 'penetration'],
      agents: ['agent', 'autonomous', 'bot', 'automation'],
    };

    const matchedCategories = new Set<string>();
    for (const [category, keywords] of Object.entries(categoryKeywords)) {
      if (keywords.some((kw) => input.includes(kw))) {
        matchedCategories.add(category);
      }
    }

    const matched: number[] = [];
    for (const config of SUBNET_REGISTRY) {
      if (matchedCategories.has(config.category) && config.enabled) {
        matched.push(config.id);
      }
    }

    // If no enabled subnets match, return first matching from all subnets
    if (matched.length === 0) {
      for (const config of SUBNET_REGISTRY) {
        if (matchedCategories.has(config.category)) {
          matched.push(config.id);
          if (matched.length >= 3) break; // Limit to top 3 suggestions
        }
      }
    }

    return matched;
  }

  // ─── Combination Strategy Inference ───────────────────────────────────

  private inferCombinationHint(input: string): CombinationStrategy | undefined {
    if (input.includes('then') || input.includes('after that') || input.includes('followed by')) {
      return 'sequential';
    }
    if (input.includes('combine') || input.includes('merge') || input.includes('together')) {
      return 'aggregation';
    }
    if (input.includes('pipeline') || input.includes('chain') || input.includes('transform')) {
      return 'pipeline';
    }
    if (input.includes('at the same time') || input.includes('simultaneously') || input.includes('parallel')) {
      return 'parallel';
    }
    if (input.includes('if') || input.includes('depending') || input.includes('based on')) {
      return 'conditional';
    }
    return undefined;
  }
}
