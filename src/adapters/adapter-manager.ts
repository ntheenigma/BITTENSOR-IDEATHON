import {
  SubnetConfig,
  SubnetCredentials,
  AdapterRequest,
  AdapterResponse,
  SubnetAdapter,
} from '../types';
import { BaseSubnetAdapter } from './base-adapter';
import { SUBNET_REGISTRY, SUBNET_MAP } from '../subnets/registry';

/**
 * AdapterManager is the central hub for all subnet adapters.
 * It handles adapter lifecycle, credential resolution (including parent lookups),
 * and provides a unified interface for executing requests against any subnet.
 */
export class AdapterManager {
  private adapters: Map<number, SubnetAdapter> = new Map();
  private credentials: Map<number, SubnetCredentials> = new Map();
  private enabledSubnets: Set<number> = new Set();

  constructor() {
    this.initializeAdapters();
  }

  private initializeAdapters(): void {
    for (const config of SUBNET_REGISTRY) {
      const adapter = new BaseSubnetAdapter(config);
      this.adapters.set(config.id, adapter);
      if (config.enabled) {
        this.enabledSubnets.add(config.id);
      }
    }
  }

  /** Enable a subnet for use */
  enableSubnet(subnetId: number): boolean {
    const config = SUBNET_MAP.get(subnetId);
    if (!config) return false;
    this.enabledSubnets.add(subnetId);
    return true;
  }

  /** Disable a subnet */
  disableSubnet(subnetId: number): void {
    this.enabledSubnets.delete(subnetId);
  }

  /** Toggle a subnet on/off */
  toggleSubnet(subnetId: number): boolean {
    if (this.enabledSubnets.has(subnetId)) {
      this.disableSubnet(subnetId);
      return false;
    }
    return this.enableSubnet(subnetId);
  }

  /** Store credentials for a subnet */
  setCredentials(subnetId: number, creds: SubnetCredentials): void {
    this.credentials.set(subnetId, creds);
  }

  /** Resolve credentials, falling back to parent subnet if needed */
  resolveCredentials(subnetId: number): SubnetCredentials | undefined {
    const direct = this.credentials.get(subnetId);
    if (direct) return direct;

    const config = SUBNET_MAP.get(subnetId);
    if (config?.authMethod === 'via_parent' && config.parentSubnet) {
      return this.credentials.get(config.parentSubnet);
    }

    return undefined;
  }

  /** Execute a request against a specific subnet */
  async execute(subnetId: number, action: string, params: Record<string, unknown> = {}): Promise<AdapterResponse> {
    const adapter = this.adapters.get(subnetId);
    if (!adapter) {
      return {
        subnetId,
        subnetName: 'Unknown',
        success: false,
        data: null,
        error: `Subnet ${subnetId} not found in registry`,
        latencyMs: 0,
        timestamp: Date.now(),
      };
    }

    if (!this.enabledSubnets.has(subnetId)) {
      const config = SUBNET_MAP.get(subnetId);
      return {
        subnetId,
        subnetName: config?.name ?? 'Unknown',
        success: false,
        data: null,
        error: `Subnet ${subnetId} (${config?.name}) is not enabled. Use the toggle command to enable it.`,
        latencyMs: 0,
        timestamp: Date.now(),
      };
    }

    const credentials = this.resolveCredentials(subnetId);
    if (!credentials) {
      const config = SUBNET_MAP.get(subnetId);
      return {
        subnetId,
        subnetName: config?.name ?? 'Unknown',
        success: false,
        data: null,
        error: `No credentials found for subnet ${subnetId} (${config?.name}). Please configure API keys.`,
        latencyMs: 0,
        timestamp: Date.now(),
      };
    }

    const request: AdapterRequest = { subnetId, action, params, credentials };
    return adapter.execute(request);
  }

  /** Execute requests against multiple subnets in parallel */
  async executeParallel(
    requests: Array<{ subnetId: number; action: string; params?: Record<string, unknown> }>
  ): Promise<AdapterResponse[]> {
    return Promise.all(
      requests.map((req) => this.execute(req.subnetId, req.action, req.params ?? {}))
    );
  }

  /** Get the status of all subnets */
  getStatus(): Array<{ id: number; name: string; enabled: boolean; hasCredentials: boolean; category: string }> {
    return SUBNET_REGISTRY.map((config) => ({
      id: config.id,
      name: config.name,
      enabled: this.enabledSubnets.has(config.id),
      hasCredentials: this.resolveCredentials(config.id) !== undefined,
      category: config.category,
    }));
  }

  /** Get only enabled subnets */
  getEnabledSubnets(): SubnetConfig[] {
    return SUBNET_REGISTRY.filter((s) => this.enabledSubnets.has(s.id));
  }

  /** Search subnets by capability */
  findByCapability(capability: string): SubnetConfig[] {
    return SUBNET_REGISTRY.filter((s) =>
      s.capabilities.some((c) => c.toLowerCase().includes(capability.toLowerCase()))
    );
  }

  /** Search subnets by category */
  findByCategory(category: string): SubnetConfig[] {
    return SUBNET_REGISTRY.filter((s) =>
      s.category.toLowerCase().includes(category.toLowerCase())
    );
  }

  /** Health check across all enabled subnets */
  async healthCheckAll(): Promise<Map<number, boolean>> {
    const results = new Map<number, boolean>();
    const enabled = this.getEnabledSubnets();

    const checks = await Promise.allSettled(
      enabled.map(async (config) => {
        const adapter = this.adapters.get(config.id)!;
        const healthy = await adapter.healthCheck();
        return { id: config.id, healthy };
      })
    );

    for (const result of checks) {
      if (result.status === 'fulfilled') {
        results.set(result.value.id, result.value.healthy);
      }
    }

    return results;
  }
}
