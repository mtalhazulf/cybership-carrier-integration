import type { RateRequest, RateQuote } from '../models/index.js';

export interface CarrierProvider {
  readonly carrierId: string;
  readonly carrierName: string;
  getRates(request: RateRequest): Promise<RateQuote[]>;
}
