import { z } from 'zod';

export const addressSchema = z.object({
  name: z.string().min(1).optional(),
  company: z.string().optional(),
  addressLines: z.array(z.string().min(1)).min(1).max(3),
  city: z.string().min(1),
  stateProvince: z.string().optional(),
  postalCode: z.string().min(1),
  countryCode: z.string().length(2).toUpperCase(),
  isResidential: z.boolean().optional(),
});

export type Address = z.infer<typeof addressSchema>;
