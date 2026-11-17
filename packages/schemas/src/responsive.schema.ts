import { z } from 'zod';

/** Mobile rules every generated web app follows, plus the check each phase ends with. */
export const ResponsiveGuideSchema = z.object({
  rules: z.array(z.string()).min(1),
  navigation: z.object({
    /** Up to this many main sections → bottom tab bar on phones; more → drawer. */
    maxTabs: z.number().int().positive(),
    /** `{count}` = number of main sections, `{names}` = their names. */
    tabs: z.string(),
    drawer: z.string(),
    /** A section whose name contains one of these words (lowercase) is for staff, not for every user. */
    staffWords: z.array(z.string()).default([]),
    /** Where staff sections go instead of the phone navigation; `{names}` = their names. */
    staff: z.string(),
  }),
  /** Added to every phase's "Done when" list. */
  doneCheck: z.string(),
});
export type ResponsiveGuide = z.infer<typeof ResponsiveGuideSchema>;
