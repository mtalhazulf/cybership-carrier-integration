import type { IHttpClient } from '../../../core/http-client.js';
import type { UpsAuthManager } from '../auth/ups-auth-manager.js';
import type { UpsConfig } from '../ups-config.js';
import type { RateRequest, RateQuote } from '../../../domain/models/index.js';
import type { UpsRateResponse } from '../types/ups-api.types.js';
import { mapRateRequest } from '../mappers/rate-request.mapper.js';
import { mapRateResponse } from '../mappers/rate-response.mapper.js';
import { CarrierError } from '../../../domain/errors/carrier-error.js';

export class RateOperation {
  private readonly rateEndpoint: string;

  constructor(
    private readonly config: UpsConfig,
    private readonly httpClient: IHttpClient,
    private readonly authManager: UpsAuthManager,
  ) {
    this.rateEndpoint = `${config.baseUrl}/api/rating/v2403/rate`;
  }

  async execute(request: RateRequest): Promise<RateQuote[]> {
    const upsPayload = mapRateRequest(request, this.config.accountNumber);
    const token = await this.authManager.getAccessToken();

    let response;
    try {
      response = await this.httpClient.post<UpsRateResponse>(
        this.rateEndpoint,
        upsPayload,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            transId: request.referenceId ?? crypto.randomUUID(),
            transactionSrc: 'cybership',
          },
        },
      );
    } catch (error) {
      // If auth failed, try refreshing token once and retrying
      if (
        error instanceof CarrierError &&
        error.type === 'AUTH_FAILURE'
      ) {
        const freshToken = await this.authManager.refreshToken();
        response = await this.httpClient.post<UpsRateResponse>(
          this.rateEndpoint,
          upsPayload,
          {
            headers: {
              Authorization: `Bearer ${freshToken}`,
              transId: request.referenceId ?? crypto.randomUUID(),
              transactionSrc: 'cybership',
            },
          },
        );
      } else {
        throw this.tagCarrier(error);
      }
    }

    try {
      return mapRateResponse(response.data);
    } catch (error) {
      if (error instanceof CarrierError) throw error;
      throw new CarrierError({
        type: 'PARSE_ERROR',
        message: `Failed to parse UPS rate response: ${error instanceof Error ? error.message : 'Unknown error'}`,
        carrier: 'ups',
        details: response.data,
        retryable: false,
        cause: error instanceof Error ? error : undefined,
      });
    }
  }

  private tagCarrier(error: unknown): CarrierError {
    if (error instanceof CarrierError) {
      if (error.carrier === 'unknown') {
        return new CarrierError({
          type: error.type,
          message: error.message,
          carrier: 'ups',
          httpStatus: error.httpStatus,
          details: error.details,
          retryable: error.retryable,
          cause: error.cause instanceof Error ? error.cause : undefined,
        });
      }
      return error;
    }
    return new CarrierError({
      type: 'CARRIER_API_ERROR',
      message: error instanceof Error ? error.message : 'Unknown UPS error',
      carrier: 'ups',
      retryable: false,
      cause: error instanceof Error ? error : undefined,
    });
  }
}
