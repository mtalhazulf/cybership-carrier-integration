import type { CarrierProvider } from '../domain/interfaces/carrier-provider.js';
import { CarrierError } from '../domain/errors/carrier-error.js';

/* 
--> CarrierRegistry <---
 Registry pattern to register carriers. Carriers register themselves at
 bootstrap time. The ShippingService facade looks up carriers by id through this registry.
*/
export class CarrierRegistry {
  private readonly providers = new Map<string, CarrierProvider>();

  register(provider: CarrierProvider): void {
    this.providers.set(provider.carrierId, provider);
  }

  get(carrierId: string): CarrierProvider {
    const provider = this.providers.get(carrierId);
    if (!provider) {
      throw new CarrierError({
        type: 'UNKNOWN_CARRIER',
        message: `No carrier registered with id "${carrierId}". Available: [${this.listIds().join(', ')}]`,
        carrier: carrierId,
        retryable: false,
      });
    }
    return provider;
  }

  has(carrierId: string): boolean {
    return this.providers.has(carrierId);
  }

  listIds(): string[] {
    return Array.from(this.providers.keys());
  }
}
