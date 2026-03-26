import { describe, it, expect, beforeEach } from 'vitest';
import {
  StubHttpClient,
  createUpsShippingHarness,
  expectCarrierRejection,
  testUpsConfig,
  validRateRequest,
} from '../helpers.js';

import oauthFixture from '../fixtures/ups-oauth-response.json';
import shopRateFixture from '../fixtures/ups-rate-response.json';
import singleRateFixture from '../fixtures/ups-rate-single-response.json';

describe('Rate Shopping (end-to-end)', () => {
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

  describe('normalized quotes', () => {
    it('maps Shop mode multi-service response to RateQuote[]', async () => {
      httpClient.onPost('/api/rating/v2403/rate', {
        status: 200,
        data: shopRateFixture,
        headers: {},
      });

      const rates = await service.getRates('ups', validRateRequest);

      expect(rates).toHaveLength(4);

      const ground = rates.find((r) => r.serviceCode === '03');
      expect(ground).toBeDefined();
      expect(ground!.carrier).toBe('ups');
      expect(ground!.serviceName).toBe('UPS Ground');
      expect(ground!.totalCharges).toBe(12.35);
      expect(ground!.currency).toBe('USD');
      expect(ground!.billingWeight).toBe(5.0);
      expect(ground!.billingWeightUnit).toBe('LBS');
      expect(ground!.transitDays).toBe(5);
      expect(ground!.guaranteedDelivery).toBe(true);

      expect(ground!.surcharges).toHaveLength(1);
      expect(ground!.surcharges[0]!.code).toBe('376');
      expect(ground!.surcharges[0]!.amount).toBe(1.85);

      const nextDay = rates.find((r) => r.serviceCode === '01');
      expect(nextDay).toBeDefined();
      expect(nextDay!.totalCharges).toBe(68.45);
      expect(nextDay!.transitDays).toBe(1);
    });

    it('normalizes Rate mode single RatedShipment object (not an array)', async () => {
      httpClient.onPost('/api/rating/v2403/rate', {
        status: 200,
        data: singleRateFixture,
        headers: {},
      });

      const request = { ...validRateRequest, serviceCode: '03' };
      const rates = await service.getRates('ups', request);

      expect(rates).toHaveLength(1);
      expect(rates[0]!.serviceCode).toBe('03');
      expect(rates[0]!.totalCharges).toBe(18.75);
      expect(rates[0]!.billingWeight).toBe(10.0);
    });

    it('flattens multiple ItemizedCharges per service', async () => {
      httpClient.onPost('/api/rating/v2403/rate', {
        status: 200,
        data: shopRateFixture,
        headers: {},
      });

      const rates = await service.getRates('ups', validRateRequest);

      const secondDay = rates.find((r) => r.serviceCode === '02');
      expect(secondDay).toBeDefined();
      expect(secondDay!.surcharges).toHaveLength(2);
      expect(secondDay!.surcharges[0]!.description).toBe('Fuel Surcharge');
      expect(secondDay!.surcharges[1]!.description).toBe('Residential Surcharge');
    });
  });

  describe('request shaping & auth headers', () => {
    it('maps domain shipment into UPS Rating API payload (Shop)', async () => {
      httpClient.onPost('/api/rating/v2403/rate', {
        status: 200,
        data: shopRateFixture,
        headers: {},
      });

      await service.getRates('ups', validRateRequest);

      const rateCalls = httpClient.getCallsTo('/api/rating/v2403/rate');
      expect(rateCalls).toHaveLength(1);

      const payload = rateCalls[0]!.data as Record<string, unknown>;
      const shipment = (payload as { RateRequest: { Shipment: unknown } }).RateRequest
        .Shipment as Record<string, unknown>;

      expect(shipment.Shipper).toMatchObject({
        Name: 'Test Shipper',
        ShipperNumber: testUpsConfig.accountNumber,
        Address: expect.objectContaining({
          PostalCode: '10001',
          CountryCode: 'US',
        }),
      });

      expect(shipment.ShipTo).toMatchObject({
        Address: expect.objectContaining({
          PostalCode: '90001',
          ResidentialAddressIndicator: 'Y',
        }),
      });

      expect(shipment.Package).toHaveLength(1);
      expect((shipment.Package as unknown[])[0]).toMatchObject({
        PackageWeight: { Weight: '5' },
        Dimensions: { Length: '12' },
      });

      expect(
        (payload as { RateRequest: { Request: { RequestOption: string } } }).RateRequest.Request
          .RequestOption,
      ).toBe('Shop');
    });

    it('switches to Rate request option when serviceCode is set', async () => {
      httpClient.onPost('/api/rating/v2403/rate', {
        status: 200,
        data: singleRateFixture,
        headers: {},
      });

      await service.getRates('ups', {
        ...validRateRequest,
        serviceCode: '03',
      });

      const rateCalls = httpClient.getCallsTo('/api/rating/v2403/rate');
      const payload = rateCalls[0]!.data as {
        RateRequest: { Request: { RequestOption: string }; Shipment: { Service: { Code: string } } };
      };
      expect(payload.RateRequest.Request.RequestOption).toBe('Rate');
      expect(payload.RateRequest.Shipment.Service.Code).toBe('03');
    });

    it('sends Bearer token on the rating POST', async () => {
      httpClient.onPost('/api/rating/v2403/rate', {
        status: 200,
        data: shopRateFixture,
        headers: {},
      });

      await service.getRates('ups', validRateRequest);

      const rateCalls = httpClient.getCallsTo('/api/rating/v2403/rate');
      const config = rateCalls[0]!.config as { headers?: { Authorization?: string } };
      expect(config.headers?.Authorization).toMatch(/^Bearer /);
    });
  });

  describe('OAuth reuse across sequential rate calls', () => {
    it('reuses the cached token: one OAuth round-trip, two rating round-trips', async () => {
      httpClient.onPost('/api/rating/v2403/rate', {
        status: 200,
        data: shopRateFixture,
        headers: {},
      });

      const first = await service.getRates('ups', validRateRequest);
      const second = await service.getRates('ups', validRateRequest);

      expect(first.length).toBeGreaterThan(0);
      expect(second.length).toBeGreaterThan(0);

      expect(httpClient.getCallsTo('/security/v1/oauth/token')).toHaveLength(1);
      expect(httpClient.getCallsTo('/api/rating/v2403/rate')).toHaveLength(2);
    });
  });

  describe('validation & registry', () => {
    it('rejects invalid payloads before HTTP', async () => {
      const invalidRequest = {
        origin: {
          addressLines: ['123 Main St'],
          city: 'New York',
          postalCode: '10001',
          countryCode: 'US',
        },
        destination: {
          addressLines: ['456 Oak Ave'],
          city: 'Los Angeles',
          postalCode: '90001',
          countryCode: 'US',
        },
        packages: [],
      };

      await expectCarrierRejection(service.getRates('ups', invalidRequest as never), {
        type: 'VALIDATION_ERROR',
        carrier: 'ups',
        retryable: false,
      });
    });

    it('rejects unknown carrier id', async () => {
      await expectCarrierRejection(service.getRates('fedex', validRateRequest), {
        type: 'UNKNOWN_CARRIER',
        carrier: 'fedex',
        retryable: false,
      });
    });
  });
});
