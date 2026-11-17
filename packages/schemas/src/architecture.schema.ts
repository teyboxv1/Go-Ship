import { z } from 'zod';

/** What a folder is for; Build Check uses it to spot layer breaks (e.g. UI importing mock data). */
export const FolderRoleSchema = z.enum([
  'pages',
  'ui',
  'feature',
  'logic',
  'data',
  'types',
  'other',
]);
export type FolderRole = z.infer<typeof FolderRoleSchema>;

/** The folder structure and code rules for one stack family (Next.js, React + Vite…). */
export const ArchitectureSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Picked when the stack text contains one of these words (lowercase). */
  match: z.array(z.string()).min(1),
  /** Never picked when the stack text contains one of these words (e.g. `native` for React Native). */
  exclude: z.array(z.string()).default([]),
  /** Tools with their own built-in structure (e.g. Base44) never get this one. */
  excludeTools: z.array(z.string()).default([]),
  /** How folder and file names are written for this stack (`order-item`, `order_item`, `orderItem`). */
  naming: z.enum(['kebab', 'snake', 'camel']).default('kebab'),
  folders: z
    .array(
      z.object({
        /** `{feature}` in a path = one sub-folder per feature of the project. */
        path: z.string(),
        role: FolderRoleSchema,
        /** File name pattern per data entity, e.g. `{entity}.ts` → `menu-item.ts`. */
        file: z.string().optional(),
        purpose: z.string(),
        /** Not every app needs it (e.g. helpers) — Build Check does not ask for it. */
        optional: z.boolean().default(false),
      }),
    )
    .min(1),
  rules: z.array(z.string()).min(1),
});
export type Architecture = z.infer<typeof ArchitectureSchema>;
