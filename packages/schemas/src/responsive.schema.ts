import { z } from 'zod';

/** Mobile rules every generated web app follows, plus the check each phase ends with. */
export const ResponsiveGuideSchema = z.object({
  rules: z.array(z.string()).min(1),
  navigation: z.object({
    /** Up to this many main sections → bottom tab bar on phones; more → drawer. */
    maxTabs: z.number().int().positive(),
    /** `{count}` = number of main sections. */
    tabs: z.string(),
    drawer: z.string(),
  }),
  /** Added to every phase's "Done when" list. */
  doneCheck: z.string(),
});
export type ResponsiveGuide = z.infer<typeof ResponsiveGuideSchema>;
