import axios, { AxiosInstance } from 'axios';
import {
  SubnetConfig,
  SubnetCredentials,
  AdapterRequest,
  AdapterResponse,
  SubnetAdapter,
} from '../types';

/**
 * BaseSubnetAdapter provides the common adapter logic for all Bittensor subnets.
 * Each subnet interaction goes through: authenticate -> build request -> execute -> normalize response.
 */
export class BaseSubnetAdapter implements SubnetAdapter {
  readonly subnetId: number;
  readonly name: string;
  private config: SubnetConfig;
  private http: AxiosInstance;

  constructor(config: SubnetConfig) {
    this.subnetId = config.id;
    this.name = config.name;
    this.config = config;
    this.http = axios.create({
      baseURL: config.endpoint.startsWith('http') ? config.endpoint : `https://${config.endpoint}`,
      timeout: 30_000,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  async execute(request: AdapterRequest): Promise<AdapterResponse> {
    const start = Date.now();
    try {
      const headers = this.buildAuthHeaders(request.credentials);
      const payload = {
        action: request.action,
        ...request.params,
      };

      const response = await this.http.post('/', payload, { headers });

      return {
        subnetId: this.subnetId,
        subnetName: this.name,
        success: true,
        data: response.data,
        latencyMs: Date.now() - start,
        timestamp: Date.now(),
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      return {
        subnetId: this.subnetId,
        subnetName: this.name,
        success: false,
        data: null,
        error: message,
        latencyMs: Date.now() - start,
        timestamp: Date.now(),
      };
    }
  }

  async healthCheck(): Promise<boolean> {
    try {
      const response = await this.http.get('/health', { timeout: 5_000 });
      return response.status === 200;
    } catch {
      return false;
    }
  }

  getCapabilities(): string[] {
    return this.config.capabilities;
  }

  private buildAuthHeaders(credentials: SubnetCredentials): Record<string, string> {
    const headers: Record<string, string> = {};

    switch (this.config.authMethod) {
      case 'api_key':
        if (credentials.apiKey) {
          headers['Authorization'] = `Bearer ${credentials.apiKey}`;
          headers['X-API-Key'] = credentials.apiKey;
        }
        break;
      case 'wallet_signature':
        if (credentials.walletSignature) {
          headers['X-Wallet-Signature'] = credentials.walletSignature;
        }
        if (credentials.token) {
          headers['Authorization'] = `Bearer ${credentials.token}`;
        }
        break;
      case 'programmatic':
        if (credentials.apiKey) {
          headers['Authorization'] = `Bearer ${credentials.apiKey}`;
        }
        break;
      case 'wallet_tao':
        if (credentials.walletSignature) {
          headers['X-Wallet-Signature'] = credentials.walletSignature;
        }
        if (credentials.token) {
          headers['Authorization'] = `Bearer ${credentials.token}`;
        }
        break;
      case 'via_parent':
        // Uses parent subnet credentials - handled at the adapter manager level
        if (credentials.token) {
          headers['Authorization'] = `Bearer ${credentials.token}`;
        }
        break;
      case 'validator_api':
      case 'self_hosted':
        if (credentials.apiKey) {
          headers['Authorization'] = `Bearer ${credentials.apiKey}`;
        }
        break;
      case 'public':
        // No auth required
        break;
    }

    return headers;
  }
}
