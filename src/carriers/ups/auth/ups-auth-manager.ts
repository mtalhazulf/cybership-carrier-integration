import type { IHttpClient } from '../../../core/http-client.js';
import type { UpsConfig } from '../ups-config.js';
import type { UpsOAuthResponse } from '../types/ups-api.types.js';
import { CarrierError } from '../../../domain/errors/carrier-error.js';

interface CachedToken {
  accessToken: string;
  expiresAt: number; // Unix epoch ms 
}

export class UpsAuthManager {
  private cachedToken: CachedToken | null = null;
  // Buffer before expiry to avoid race conditions (5 minutes)
  private readonly expiryBufferMs = 5 * 60 * 1000;

  constructor(
    private readonly config: UpsConfig,
    private readonly httpClient: IHttpClient,
  ) {}

  async getAccessToken(): Promise<string> {
    if (this.cachedToken && !this.isExpired(this.cachedToken)) {
      return this.cachedToken.accessToken;
    }

    return this.acquireToken();
  }

  async refreshToken(): Promise<string> {
    this.cachedToken = null;
    return this.acquireToken();
  }

  hasValidToken(): boolean {
    return this.cachedToken !== null && !this.isExpired(this.cachedToken);
  }

  clearCache(): void {
    this.cachedToken = null;
  }

  private isExpired(token: CachedToken): boolean {
    return Date.now() >= token.expiresAt - this.expiryBufferMs;
  }

  private async acquireToken(): Promise<string> {
    const url = `${this.config.baseUrl}/security/v1/oauth/token`;

    // UPS expects Basic auth
    const credentials = Buffer.from(
      `${this.config.clientId}:${this.config.clientSecret}`,
    ).toString('base64');

    try {
      const response = await this.httpClient.post<UpsOAuthResponse>(url, 'grant_type=client_credentials', {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${credentials}`,
        },
      });

      const data = response.data;

      if (!data.access_token) {
        throw new CarrierError({
          type: 'AUTH_FAILURE',
          message: 'UPS OAuth response missing access_token',
          carrier: 'ups',
          httpStatus: response.status,
          details: data,
          retryable: false,
        });
      }

      const expiresInMs = parseInt(data.expires_in, 10) * 1000;

      this.cachedToken = {
        accessToken: data.access_token,
        expiresAt: Date.now() + expiresInMs,
      };

      return this.cachedToken.accessToken;
    } catch (error) {
      if (error instanceof CarrierError) {
        if (error.carrier === 'unknown') {
          throw new CarrierError({
            type: error.type === 'CARRIER_API_ERROR' ? 'AUTH_FAILURE' : error.type,
            message: `UPS authentication failed: ${error.message}`,
            carrier: 'ups',
            httpStatus: error.httpStatus,
            details: error.details,
            retryable: error.retryable,
            cause: error.cause instanceof Error ? error.cause : undefined,
          });
        }
        throw error;
      }
      throw new CarrierError({
        type: 'AUTH_FAILURE',
        message: `UPS authentication failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        carrier: 'ups',
        retryable: false,
        cause: error instanceof Error ? error : undefined,
      });
    }
  }
}
