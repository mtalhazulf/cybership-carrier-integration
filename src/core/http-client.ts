import axios, {
  type AxiosInstance,
  type AxiosRequestConfig,
  type AxiosResponse,
  AxiosError,
} from 'axios';
import { CarrierError } from '../domain/errors/carrier-error.js';

export interface HttpConfig {
  timeoutMs: number;
  maxRetries: number;
}

export interface HttpResponse<T = unknown> {
  status: number;
  data: T;
  headers: Record<string, string>;
}

export interface IHttpClient {
  post<T = unknown>(url: string, data: unknown, config?: AxiosRequestConfig): Promise<HttpResponse<T>>;
  get<T = unknown>(url: string, config?: AxiosRequestConfig): Promise<HttpResponse<T>>;
}

export class HttpClient implements IHttpClient {
  private readonly client: AxiosInstance;
  private readonly maxRetries: number;

  constructor(config: HttpConfig) {
    this.maxRetries = config.maxRetries;
    this.client = axios.create({
      timeout: config.timeoutMs,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  async post<T = unknown>(
    url: string,
    data: unknown,
    config?: AxiosRequestConfig,
  ): Promise<HttpResponse<T>> {
    return this.executeWithRetry<T>(() =>
      this.client.post<T>(url, data, config),
    );
  }

  async get<T = unknown>(
    url: string,
    config?: AxiosRequestConfig,
  ): Promise<HttpResponse<T>> {
    return this.executeWithRetry<T>(() => this.client.get<T>(url, config));
  }

  private async executeWithRetry<T>(
    fn: () => Promise<AxiosResponse<T>>,
  ): Promise<HttpResponse<T>> {
    let lastError: Error | undefined;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        const response = await fn();
        return {
          status: response.status,
          data: response.data,
          headers: response.headers as Record<string, string>,
        };
      } catch (error) {
        lastError = error as Error;

        if (!this.isRetryable(error) || attempt === this.maxRetries) {
          throw this.normalizeError(error);
        }

        // Exponential backoff: 200ms, 400ms, 800ms...
        const delay = Math.min(200 * Math.pow(2, attempt), 5000);
        await this.sleep(delay);
      }
    }

    throw this.normalizeError(lastError);
  }

  private isRetryable(error: unknown): boolean {
    if (!(error instanceof AxiosError)) return false;

    if (!error.response) return true;

    return error.response.status >= 500 || error.response.status === 429;
  }

  private normalizeError(error: unknown): CarrierError {
    if (error instanceof CarrierError) return error;

    if (error instanceof AxiosError) {
      if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
        return new CarrierError({
          type: 'NETWORK_TIMEOUT',
          message: `Request timed out: ${error.message}`,
          carrier: 'unknown',
          retryable: true,
          cause: error,
        });
      }

      if (!error.response) {
        return new CarrierError({
          type: 'NETWORK_ERROR',
          message: `Network error: ${error.message}`,
          carrier: 'unknown',
          retryable: true,
          cause: error,
        });
      }

      const status = error.response.status;

      if (status === 429) {
        return new CarrierError({
          type: 'RATE_LIMIT',
          message: 'Rate limit exceeded',
          carrier: 'unknown',
          httpStatus: status,
          retryable: true,
          details: error.response.data,
          cause: error,
        });
      }

      if (status === 401 || status === 403) {
        return new CarrierError({
          type: 'AUTH_FAILURE',
          message: `Authentication failed (${status})`,
          carrier: 'unknown',
          httpStatus: status,
          retryable: false,
          details: error.response.data,
          cause: error,
        });
      }

      return new CarrierError({
        type: 'CARRIER_API_ERROR',
        message: `API error (${status}): ${error.message}`,
        carrier: 'unknown',
        httpStatus: status,
        retryable: status >= 500,
        details: error.response.data,
        cause: error,
      });
    }

    return new CarrierError({
      type: 'CARRIER_API_ERROR',
      message: error instanceof Error ? error.message : 'Unknown error',
      carrier: 'unknown',
      retryable: false,
      cause: error instanceof Error ? error : undefined,
    });
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
