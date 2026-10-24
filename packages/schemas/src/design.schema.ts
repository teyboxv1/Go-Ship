import { z } from 'zod';
import { IdSchema } from './common.schema';

const Hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a 6-digit hex color like #2563EB');

/** Semantic color tokens (shadcn-compatible names). */
export const PaletteSchema = z.object({
  primary: Hex,
  onPrimary: Hex,
  secondary: Hex,
  onSecondary: Hex,
  accent: Hex,
  onAccent: Hex,
  background: Hex,
  foreground: Hex,
  card: Hex,
  cardForeground: Hex,
  muted: Hex,
  mutedForeground: Hex,
  border: Hex,
  destructive: Hex,
  onDestructive: Hex,
  ring: Hex,
});
export type Palette = z.infer<typeof PaletteSchema>;

/* ---------- Design data (content, adapted from UI UX Pro Max — MIT) ---------- */

export const DesignProductSchema = z.object({
  id: z.string(),
  name: z.string(),
  keywords: z.array(z.string()),
  primaryStyle: z.string(),
  secondaryStyles: z.array(z.string()),
  pattern: z.string(),
  colorMood: z.string(),
  typographyMood: z.string(),
  effects: z.string(),
  antiPatterns: z.array(z.string()),
  considerations: z.string(),
  palette: PaletteSchema,
  paletteNotes: z.string(),
});
export type DesignProduct = z.infer<typeof DesignProductSchema>;

export const DesignStyleSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  aliases: z.array(z.string()),
  keywords: z.array(z.string()),
  effects: z.string(),
  bestFor: z.string(),
  doNotUseFor: z.string(),
  lightMode: z.string(),
  darkMode: z.string(),
  accessibility: z.string(),
  complexity: z.string(),
  checklist: z.array(z.string()),
  cssVariables: z.string(),
});
export type DesignStyle = z.infer<typeof DesignStyleSchema>;

export const FontPairingSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string(),
  heading: z.string(),
  body: z.string(),
  mood: z.array(z.string()),
  bestFor: z.string(),
  googleFontsUrl: z.string(),
  notes: z.string(),
});
export type FontPairing = z.infer<typeof FontPairingSchema>;

export const UxRuleSchema = z.object({
  category: z.string(),
  issue: z.string(),
  description: z.string(),
  do: z.string(),
  dont: z.string(),
  severity: z.string(),
});
export type UxRule = z.infer<typeof UxRuleSchema>;

/** Go Ship addition: Arabic-capable Google Fonts for RTL projects. */
export const ArabicFontSchema = z.object({
  family: z.string(),
  role: z.enum(['heading', 'body', 'both']),
  mood: z.array(z.string()),
});
export type ArabicFont = z.infer<typeof ArabicFontSchema>;

/* ---------- Design options & the chosen design system ---------- */

export const DesignFontsSchema = z.object({
  pairing: z.string(),
  heading: z.string(),
  body: z.string(),
  googleFontsUrl: z.string(),
  /** RTL projects: Arabic-capable families used for Arabic text (font stack after the Latin font). */
  arabicHeading: z.string().nullable(),
  arabicBody: z.string().nullable(),
});
export type DesignFonts = z.infer<typeof DesignFontsSchema>;

export const ContrastCheckSchema = z.object({
  pair: z.string(),
  ratio: z.number(),
  passes: z.boolean(),
});

/** One coherent direction: style + palette + fonts, with the reasons it fits this product. */
export const DesignOptionSchema = z.object({
  id: IdSchema,
  label: z.string(),
  productType: z.string(),
  style: z.object({ id: z.string(), name: z.string(), effects: z.string() }),
  palette: PaletteSchema,
  mode: z.enum(['light', 'dark']),
  fonts: DesignFontsSchema,
  reasons: z.array(z.string()),
  antiPatterns: z.array(z.string()),
  contrast: z.array(ContrastCheckSchema),
});
export type DesignOption = z.infer<typeof DesignOptionSchema>;

export const DesignSystemSchema = DesignOptionSchema.extend({
  projectId: IdSchema,
  /** Picked by the user (true) or the recommended default used until they choose (false). */
  confirmed: z.boolean(),
  /** Which values the user changed from the option. */
  customized: z.array(z.string()).default([]),
});
export type DesignSystem = z.infer<typeof DesignSystemSchema>;

export const DesignChooseInputSchema = z.object({
  projectId: IdSchema,
  optionId: IdSchema,
  overrides: z
    .object({
      primary: Hex.optional(),
      accent: Hex.optional(),
      headingFont: z.string().trim().min(1).max(60).optional(),
      bodyFont: z.string().trim().min(1).max(60).optional(),
      mode: z.enum(['light', 'dark']).optional(),
    })
    .default({}),
});
export type DesignChooseInput = z.input<typeof DesignChooseInputSchema>;

export const DesignChecklistItemSchema = z.object({
  priority: z.enum(['critical', 'high', 'medium']),
  rule: z.string(),
});
export type DesignChecklistItem = z.infer<typeof DesignChecklistItemSchema>;

export const DesignCopyLangSchema = z.object({
  labels: z.record(z.string(), z.string()),
  reasons: z.record(z.string(), z.string()),
});
export type DesignCopyLang = z.infer<typeof DesignCopyLangSchema>;

export const DesignSynonymsSchema = z.object({
  generic: z.array(z.string()),
  map: z.record(z.string(), z.array(z.string())),
  /** Look & feel words → color/mood words ("coffee" → brown, cream, warm). */
  look: z.record(z.string(), z.array(z.string())).default({}),
});
export type DesignSynonyms = z.infer<typeof DesignSynonymsSchema>;

/** All design reference data Go Ship reasons over. */
export interface DesignData {
  copy: { en: DesignCopyLang; ar: DesignCopyLang };
  /** Go Ship addition: generic words to ignore and synonyms mapped to product keywords. */
  synonyms: DesignSynonyms;
  products: DesignProduct[];
  styles: DesignStyle[];
  fonts: FontPairing[];
  uxRules: UxRule[];
  arabicFonts: ArabicFont[];
  checklist: DesignChecklistItem[];
}
