import { z } from 'zod';
import { addressSchema, type Address } from './address.js';
import { packageSchema, type Package } from './package.js';

export const rateRequestSchema = z.object({
  origin: addressSchema,
  destination: addressSchema,
  packages: z.array(packageSchema).min(1),
  // If omitted, "Shop" mode returns rates for all services
  serviceCode: z.string().optional(),
  referenceId: z.string().optional(),
});

export type RateRequest = z.infer<typeof rateRequestSchema>;

export interface RateQuote {
  carrier: string;
  serviceCode: string;
  serviceName: string;
  totalCharges: number;
  currency: string;
  billingWeight: number;
  billingWeightUnit: string;
  transitDays: number | null;
  guaranteedDelivery: boolean;
  surcharges: Surcharge[];
}

export interface Surcharge {
  code: string;
  description: string;
  amount: number;
  currency: string;
}
