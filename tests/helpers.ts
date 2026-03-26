import type { RateRequest } from '../src/domain/models/index.js';
import type { UpsConfig } from '../src/carriers/ups/ups-config.js';
import type { HttpResponse, IHttpClient } from '../src/core/http-client.js';
import { CarrierError, type CarrierErrorType } from '../src/domain/errors/carrier-error.js';
import { ShippingService } from '../src/core/shipping-service.js';
import { UpsProvider } from '../src/carriers/ups/index.js';

export type CarrierRejectionExpectation = {
  type: CarrierErrorType;
  carrier?: string;
  httpStatus?: number;
  retryable?: boolean;
};

export async function expectCarrierRejection<T>(
  promise: Promise<T>,
  expected: CarrierRejectionExpectation,
): Promise<CarrierError> {
  let caught: unknown;
  try {
    await promise;
    caught = undefined;
  } catch (e) {
    caught = e;
  }
  expect(caught, 'expected promise to reject').toBeDefined();
  expect(caught).toBeInstanceOf(CarrierError);
  const err = caught as CarrierError;
  expect(err.type).toBe(expected.type);
  if (expected.carrier !== undefined) expect(err.carrier).toBe(expected.carrier);
  if (expected.httpStatus !== undefined) expect(err.httpStatus).toBe(expected.httpStatus);
  if (expected.retryable !== undefined) expect(err.retryable).toBe(expected.retryable);
  return err;
}

export function createUpsShippingHarness() {
  const httpClient = new StubHttpClient();
  const service = new ShippingService();
  service.registerCarrier(new UpsProvider(testUpsConfig, httpClient));
  return { httpClient, service };
}

export const testUpsConfig: UpsConfig = {
  clientId: 'test_client_id',
  clientSecret: 'test_client_secret',
  accountNumber: 'TEST123',
  baseUrl: 'https://wwwcie.ups.com',
};

export const validRateRequest: RateRequest = {
  origin: {
    name: 'Test Shipper',
    addressLines: ['123 Main St'],
    city: 'New York',
    stateProvince: 'NY',
    postalCode: '10001',
    countryCode: 'US',
  },
  destination: {
    name: 'Test Recipient',
    addressLines: ['456 Oak Ave'],
    city: 'Los Angeles',
    stateProvince: 'CA',
    postalCode: '90001',
    countryCode: 'US',
    isResidential: true,
  },
  packages: [
    {
      weight: 5,
      weightUnit: 'LBS',
      dimensions: {
        length: 12,
        width: 10,
        height: 8,
        unit: 'IN',
      },
      packagingType: '02',
    },
  ],
  referenceId: 'test-order-123',
};

interface StubbedCall {
  url: string;
  data?: unknown;
  config?: unknown;
}

export class StubHttpClient implements IHttpClient {
  public readonly calls: StubbedCall[] = [];
  private responses: Map<string, () => Promise<HttpResponse>> = new Map();

  onPost(urlPattern: string, response: HttpResponse): void {
    this.responses.set(`POST:${urlPattern}`, () => Promise.resolve(response));
  }

  onPostSequence(urlPattern: string, handlers: Array<() => Promise<HttpResponse>>): void {
    let i = 0;
    this.responses.set(`POST:${urlPattern}`, () => {
      const fn = handlers[i] ?? handlers[handlers.length - 1]!;
      i += 1;
      return fn();
    });
  }

  onPostError(urlPattern: string, error: CarrierError | Error): void {
    this.responses.set(`POST:${urlPattern}`, () => Promise.reject(error));
  }

  onPostHttpError(
    urlPattern: string,
    status: number,
    data: unknown,
  ): void {
    this.responses.set(`POST:${urlPattern}`, () => {
      let errorType: CarrierErrorType = 'CARRIER_API_ERROR';
      if (status === 401 || status === 403) errorType = 'AUTH_FAILURE';
      if (status === 429) errorType = 'RATE_LIMIT';

      throw new CarrierError({
        type: errorType,
        message: `API error (${status})`,
        carrier: 'unknown',
        httpStatus: status,
        retryable: status >= 500 || status === 429,
        details: data,
      });
    });
  }

  onPostTimeout(urlPattern: string): void {
    this.responses.set(`POST:${urlPattern}`, () => {
      throw new CarrierError({
        type: 'NETWORK_TIMEOUT',
        message: 'Request timed out',
        carrier: 'unknown',
        retryable: true,
      });
    });
  }

  async post<T = unknown>(
    url: string,
    data: unknown,
    config?: unknown,
  ): Promise<HttpResponse<T>> {
    this.calls.push({ url, data, config });

    const handler = this.findHandler(`POST:${url}`);
    if (!handler) {
      throw new Error(`StubHttpClient: no response configured for POST ${url}`);
    }

    return handler() as Promise<HttpResponse<T>>;
  }

  async get<T = unknown>(
    url: string,
    config?: unknown,
  ): Promise<HttpResponse<T>> {
    this.calls.push({ url, config });
    const handler = this.findHandler(`GET:${url}`);
    if (!handler) {
      throw new Error(`StubHttpClient: no response configured for GET ${url}`);
    }
    return handler() as Promise<HttpResponse<T>>;
  }

  reset(): void {
    this.calls.length = 0;
    this.responses.clear();
  }

  getCallsTo(urlPattern: string): StubbedCall[] {
    return this.calls.filter((c) => c.url.includes(urlPattern));
  }

  private findHandler(key: string): (() => Promise<HttpResponse>) | undefined {
    let handler = this.responses.get(key);
    if (handler) return handler;

    const method = key.split(':')[0];
    const url = key.substring(key.indexOf(':') + 1);
    for (const [pattern, h] of this.responses) {
      const patternMethod = pattern.split(':')[0];
      const patternUrl = pattern.substring(pattern.indexOf(':') + 1);
      if (method === patternMethod && url.includes(patternUrl)) {
        return h;
      }
    }

    return undefined;
  }
}
