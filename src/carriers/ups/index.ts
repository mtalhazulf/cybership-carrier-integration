import type { CarrierProvider } from '../../domain/interfaces/carrier-provider.js';
import type { RateRequest, RateQuote } from '../../domain/models/index.js';
import type { UpsConfig } from './ups-config.js';
import { HttpClient, type IHttpClient } from '../../core/http-client.js';
import { UpsAuthManager } from './auth/ups-auth-manager.js';
import { RateOperation } from './operations/rate-operation.js';

export class UpsProvider implements CarrierProvider {
  readonly carrierId = 'ups';
  readonly carrierName = 'UPS';

  private readonly rateOperation: RateOperation;
  private readonly authManager: UpsAuthManager;

  constructor(
    config: UpsConfig,
    httpClient?: IHttpClient,
  ) {
    const client = httpClient ?? new HttpClient({ timeoutMs: 10_000, maxRetries: 3 });
    this.authManager = new UpsAuthManager(config, client);
    this.rateOperation = new RateOperation(config, client, this.authManager);
  }

  async getRates(request: RateRequest): Promise<RateQuote[]> {
    return this.rateOperation.execute(request);
  }
}

export type { UpsConfig } from './ups-config.js';
export { loadConfig, type AppConfig } from './load-config.js';
