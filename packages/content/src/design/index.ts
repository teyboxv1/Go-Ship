import {
  ArabicFontSchema,
  DesignCopyLangSchema,
  DesignSynonymsSchema,
  DesignChecklistItemSchema,
  DesignProductSchema,
  DesignStyleSchema,
  FontPairingSchema,
  UxRuleSchema,
  type DesignData,
} from '@go-ship/schemas';
import arabicFonts from './arabic-fonts.json' with { type: 'json' };
import checklist from './checklist.json' with { type: 'json' };
import copy from './design-copy.json' with { type: 'json' };
import fonts from './fonts.json' with { type: 'json' };
import products from './products.json' with { type: 'json' };
import styles from './styles.json' with { type: 'json' };
import synonyms from './synonyms.json' with { type: 'json' };
import uxRules from './ux-rules.json' with { type: 'json' };

/**
 * Design reference data. products/styles/fonts/ux-rules are adapted from UI UX Pro Max
 * (https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) — MIT, see LICENSE-ui-ux-pro-max.txt.
 * arabic-fonts and checklist are Go Ship additions. Refresh: scripts/design-data/import-ui-ux-pro-max.mjs
 */
export const designData: DesignData = {
  copy: { en: DesignCopyLangSchema.parse(copy.en), ar: DesignCopyLangSchema.parse(copy.ar) },
  synonyms: DesignSynonymsSchema.parse(synonyms),
  products: DesignProductSchema.array().parse(products),
  styles: DesignStyleSchema.array().parse(styles),
  fonts: FontPairingSchema.array().parse(fonts),
  uxRules: UxRuleSchema.array().parse(uxRules),
  arabicFonts: ArabicFontSchema.array().parse(arabicFonts),
  checklist: DesignChecklistItemSchema.array().parse(checklist),
};
