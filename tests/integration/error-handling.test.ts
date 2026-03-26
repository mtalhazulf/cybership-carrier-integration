import { describe, it, expect, beforeEach } from 'vitest';
import { CarrierError } from '../../src/domain/errors/carrier-error.js';
import {
  createUpsShippingHarness,
  expectCarrierRejection,
  StubHttpClient,
  validRateRequest,
} from '../helpers.js';

import oauthFixture from '../fixtures/ups-oauth-response.json';
import errorFixtures from '../fixtures/ups-error-responses.json';

const successfulRatedShipment = {
  RateResponse: {
    Response: {
      ResponseStatus: { Code: '1', Description: 'Success' },
    },
    RatedShipment: {
      Service: { Code: '03' },
      BillingWeight: {
        UnitOfMeasurement: { Code: 'LBS' },
        Weight: '5.0',
      },
      TransportationCharges: {
        CurrencyCode: 'USD',
        MonetaryValue: '12.35',
      },
      ServiceOptionsCharges: {
        CurrencyCode: 'USD',
        MonetaryValue: '0.00',
      },
      TotalCharges: {
        CurrencyCode: 'USD',
        MonetaryValue: '12.35',
      },
    },
  },
};

describe('Error Handling (end-to-end)', () => {
  let httpClient: StubHttpClient;
  let service: ReturnType<typeof createUpsShippingHarness>['service'];

  beforeEach(() => {
    const harness = createUpsShippingHarness();
    httpClient = harness.httpClient;
    service = harness.service;

    httpClient.onPost('/security/v1/oauth/token', {
      status: 200,
      data: oauthFixture,
      headers: {},
    });
  });

  describe('HTTP status mapping from rating API', () => {
    it.each([
      {
        name: '400 Bad Request',
        status: 400 as const,
        fixture: () => errorFixtures.invalidAddressError,
        expected: {
          type: 'CARRIER_API_ERROR' as const,
          carrier: 'ups',
          httpStatus: 400,
          retryable: false,
        },
      },
      {
        name: '429 Too Many Requests',
        status: 429 as const,
        fixture: () => errorFixtures.rateLimitError,
        expected: {
          type: 'RATE_LIMIT' as const,
          carrier: 'ups',
          httpStatus: 429,
          retryable: true,
        },
      },
      {
        name: '500 Internal Server Error',
        status: 500 as const,
        fixture: () => errorFixtures.serverError,
        expected: {
          type: 'CARRIER_API_ERROR' as const,
          httpStatus: 500,
          retryable: true,
        },
      },
    ])('$name → $expected.type', async ({ status, fixture, expected }) => {
      httpClient.onPostHttpError('/api/rating/v2403/rate', status, fixture());

      await expectCarrierRejection(service.getRates('ups', validRateRequest), expected);
    });
  });

  it('maps 401 on rating to AUTH_FAILURE when token refresh also fails', async () => {
    httpClient.onPostHttpError(
      '/api/rating/v2403/rate',
      401,
      errorFixtures.authError,
    );

    httpClient.reset();
    httpClient.onPostHttpError(
      '/security/v1/oauth/token',
      401,
      errorFixtures.authError,
    );

    await expectCarrierRejection(service.getRates('ups', validRateRequest), {
      type: 'AUTH_FAILURE',
      retryable: false,
    });
  });

  it('maps transport timeout to NETWORK_TIMEOUT', async () => {
    httpClient.onPostTimeout('/api/rating/v2403/rate');

    await expectCarrierRejection(service.getRates('ups', validRateRequest), {
      type: 'NETWORK_TIMEOUT',
      carrier: 'ups',
      retryable: true,
    });
  });

  describe('parse failures', () => {
    it('surfaces PARSE_ERROR when body is not a UPS rate envelope', async () => {
      httpClient.onPost('/api/rating/v2403/rate', {
        status: 200,
        data: { garbage: 'not a valid UPS response' },
        headers: {},
      });

      await expectCarrierRejection(service.getRates('ups', validRateRequest), {
        type: 'PARSE_ERROR',
        carrier: 'ups',
        retryable: false,
      });
    });

    it('surfaces PARSE_ERROR when RatedShipment is absent', async () => {
      httpClient.onPost('/api/rating/v2403/rate', {
        status: 200,
        data: {
          RateResponse: {
            Response: {
              ResponseStatus: { Code: '1', Description: 'Success' },
            },
          },
        },
        headers: {},
      });

      await expectCarrierRejection(service.getRates('ups', validRateRequest), {
        type: 'PARSE_ERROR',
        carrier: 'ups',
        retryable: false,
      });
    });
  });

  describe('input validation', () => {
    it('rejects invalid country code', async () => {
      const badRequest = {
        ...validRateRequest,
        origin: {
          ...validRateRequest.origin,
          countryCode: 'TOOLONG',
        },
      };

      await expectCarrierRejection(service.getRates('ups', badRequest), {
        type: 'VALIDATION_ERROR',
        carrier: 'ups',
        retryable: false,
      });
    });

    it('rejects negative weight', async () => {
      const badRequest = {
        ...validRateRequest,
        packages: [
          {
            ...validRateRequest.packages[0]!,
            weight: -5,
          },
        ],
      };

      await expectCarrierRejection(service.getRates('ups', badRequest), {
        type: 'VALIDATION_ERROR',
        carrier: 'ups',
        retryable: false,
      });
    });
  });

  it('serializes CarrierError to JSON-safe logging shape', async () => {
    httpClient.onPostHttpError(
      '/api/rating/v2403/rate',
      400,
      errorFixtures.invalidAddressError,
    );

    const err = await expectCarrierRejection(service.getRates('ups', validRateRequest), {
      type: 'CARRIER_API_ERROR',
      carrier: 'ups',
      httpStatus: 400,
    });

    const json = err.toJSON();
    expect(json).toMatchObject({
      name: 'CarrierError',
      type: 'CARRIER_API_ERROR',
      carrier: 'ups',
      retryable: false,
    });
    expect(json).toHaveProperty('message');
    expect(json).toHaveProperty('httpStatus', 400);
  });

  it('refreshes OAuth and retries rating once after AUTH_FAILURE on first rate POST', async () => {
    httpClient.onPostSequence('/api/rating/v2403/rate', [
      () =>
        Promise.reject(
          new CarrierError({
            type: 'AUTH_FAILURE',
            message: 'Unauthorized',
            carrier: 'unknown',
            httpStatus: 401,
            retryable: false,
          }),
        ),
      () =>
        Promise.resolve({
          status: 200,
          data: successfulRatedShipment,
          headers: {},
        }),
    ]);

    const rates = await service.getRates('ups', validRateRequest);

    expect(rates).toHaveLength(1);
    expect(rates[0]!.totalCharges).toBe(12.35);

    const oauthCalls = httpClient.getCallsTo('/security/v1/oauth/token');
    const rateCalls = httpClient.getCallsTo('/api/rating/v2403/rate');

    expect(oauthCalls.length).toBeGreaterThanOrEqual(2);
    expect(rateCalls).toHaveLength(2);
  });
});
