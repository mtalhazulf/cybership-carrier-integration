export { ShippingService } from './core/shipping-service.js';
export { HttpClient, type IHttpClient, type HttpConfig } from './core/http-client.js';
export { CarrierRegistry } from './core/carrier-registry.js';

export {
  UpsProvider,
  loadConfig,
  type AppConfig,
  type UpsConfig,
} from './carriers/ups/index.js';

export {
  type Address,
  type Package,
  type Dimensions,
  type RateRequest,
  type RateQuote,
  type Surcharge,
  addressSchema,
  packageSchema,
  dimensionsSchema,
  rateRequestSchema,
} from './domain/models/index.js';

export { CarrierError, type CarrierErrorType } from './domain/errors/carrier-error.js';
export type { CarrierProvider } from './domain/interfaces/carrier-provider.js';
