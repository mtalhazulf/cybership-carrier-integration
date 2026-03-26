import { CarrierRegistry } from './carrier-registry.js';
import type { CarrierProvider } from '../domain/interfaces/carrier-provider.js';
import { CarrierError } from '../domain/errors/carrier-error.js';
import { rateRequestSchema, type RateRequest, type RateQuote } from '../domain/models/index.js';

/* ───> ShippingService 
 Facade pattern: the caller never imports carrier-specific code. They register carriers at bootstrap, then call getRates/createLabel/track through this single interface.
 Input validation happens here, before delegating to the carrier. This ensures every carrier gets clean data.
*/
export class ShippingService {
  private readonly registry: CarrierRegistry;

  constructor(registry?: CarrierRegistry) {
    this.registry = registry ?? new CarrierRegistry();
  }

  registerCarrier(provider: CarrierProvider): void {
    this.registry.register(provider);
  }

  listCarriers(): string[] {
    return this.registry.listIds();
  }

  async getRates(carrierId: string, request: RateRequest): Promise<RateQuote[]> {
    const parseResult = rateRequestSchema.safeParse(request);
    if (!parseResult.success) {
      throw new CarrierError({
        type: 'VALIDATION_ERROR',
        message: `Invalid rate request: ${parseResult.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        carrier: carrierId,
        details: parseResult.error.issues,
        retryable: false,
      });
    }

    const provider = this.registry.get(carrierId);
    return provider.getRates(parseResult.data);
  }

  async shopRates(
    request: RateRequest,
  ): Promise<Map<string, RateQuote[] | CarrierError>> {
    const parseResult = rateRequestSchema.safeParse(request);
    if (!parseResult.success) {
      throw new CarrierError({
        type: 'VALIDATION_ERROR',
        message: `Invalid rate request: ${parseResult.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        carrier: 'all',
        details: parseResult.error.issues,
        retryable: false,
      });
    }

    const carrierIds = this.registry.listIds();
    const results = new Map<string, RateQuote[] | CarrierError>();

    const settled = await Promise.allSettled(
      carrierIds.map(async (id) => {
        const provider = this.registry.get(id);
        const quotes = await provider.getRates(parseResult.data);
        return { id, quotes };
      }),
    );

    for (const result of settled) {
      if (result.status === 'fulfilled') {
        results.set(result.value.id, result.value.quotes);
      } else {
        const error =
          result.reason instanceof CarrierError
            ? result.reason
            : new CarrierError({
                type: 'CARRIER_API_ERROR',
                message: result.reason?.message ?? 'Unknown error',
                carrier: 'unknown',
                retryable: false,
              });
        results.set(error.carrier, error);
      }
    }

    return results;
  }
}
