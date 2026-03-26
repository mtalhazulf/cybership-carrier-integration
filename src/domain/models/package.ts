import { z } from 'zod';

export const dimensionsSchema = z.object({
  length: z.number().positive(),
  width: z.number().positive(),
  height: z.number().positive(),
  unit: z.enum(['IN', 'CM']).default('IN'),
});

export const packageSchema = z.object({
  weight: z.number().positive(),
  weightUnit: z.enum(['LBS', 'KGS']).default('LBS'),
  dimensions: dimensionsSchema,
  packagingType: z.string().default('02'), // 02 = Customer Supplied Package (most common) That's Why I set it as Default in Case of Not Given
  description: z.string().optional(),
});

export type Dimensions = z.infer<typeof dimensionsSchema>;
export type Package = z.infer<typeof packageSchema>;
