import { z } from 'zod';
import 'dotenv/config';

import type { HttpConfig } from '../../core/http-client.js';
import type { UpsConfig } from './ups-config.js';

const envSchema = z.object({
  UPS_CLIENT_ID: z.string().min(1, 'UPS_CLIENT_ID is required'),
  UPS_CLIENT_SECRET: z.string().min(1, 'UPS_CLIENT_SECRET is required'),
  UPS_ACCOUNT_NUMBER: z.string().min(1, 'UPS_ACCOUNT_NUMBER is required'),
  UPS_BASE_URL: z
    .string()
    .url()
    .default('https://wwwcie.ups.com'),
  HTTP_TIMEOUT_MS: z.coerce.number().positive().default(10_000),
  HTTP_MAX_RETRIES: z.coerce.number().int().min(0).max(10).default(3),
  LOG_LEVEL: z
    .enum(['error', 'warn', 'info', 'debug'])
    .default('info'),
});

export interface AppConfig {
  ups: UpsConfig;
  http: HttpConfig;
  logLevel: string;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const parsed = envSchema.parse(env);

  return {
    ups: {
      clientId: parsed.UPS_CLIENT_ID,
      clientSecret: parsed.UPS_CLIENT_SECRET,
      accountNumber: parsed.UPS_ACCOUNT_NUMBER,
      baseUrl: parsed.UPS_BASE_URL,
    },
    http: {
      timeoutMs: parsed.HTTP_TIMEOUT_MS,
      maxRetries: parsed.HTTP_MAX_RETRIES,
    },
    logLevel: parsed.LOG_LEVEL,
  };
}
