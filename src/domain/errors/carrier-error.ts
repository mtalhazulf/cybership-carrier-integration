export type CarrierErrorType =
  | 'VALIDATION_ERROR'
  | 'AUTH_FAILURE'
  | 'RATE_LIMIT'
  | 'NETWORK_TIMEOUT'
  | 'NETWORK_ERROR'
  | 'CARRIER_API_ERROR'
  | 'PARSE_ERROR'
  | 'UNKNOWN_CARRIER';

export class CarrierError extends Error {
  public readonly type: CarrierErrorType;
  public readonly carrier: string;
  public readonly httpStatus?: number;
  public readonly details?: unknown;
  public readonly retryable: boolean;

  constructor(params: {
    type: CarrierErrorType;
    message: string;
    carrier: string;
    httpStatus?: number;
    details?: unknown;
    retryable?: boolean;
    cause?: Error;
  }) {
    super(params.message, { cause: params.cause });
    this.name = 'CarrierError';
    this.type = params.type;
    this.carrier = params.carrier;
    this.httpStatus = params.httpStatus;
    this.details = params.details;
    this.retryable = params.retryable ?? false;
  }

  toJSON() {
    return {
      name: this.name,
      type: this.type,
      message: this.message,
      carrier: this.carrier,
      httpStatus: this.httpStatus,
      retryable: this.retryable,
      details: this.details,
    };
  }
}
