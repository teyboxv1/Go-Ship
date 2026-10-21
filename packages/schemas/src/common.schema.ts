import { z } from 'zod';

export const IdSchema = z.string().min(1);

/** Where a Blueprint fact came from. Inferred facts must be confirmed by the user. */
export const SourceSchema = z.enum(['user', 'inferred']);
export type Source = z.infer<typeof SourceSchema>;

export const ItemStatusSchema = z.enum(['unconfirmed', 'confirmed', 'rejected']);
export type ItemStatus = z.infer<typeof ItemStatusSchema>;
