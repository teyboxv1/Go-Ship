import type { Lang } from '@/lib/i18n/dictionary';

/** UI copy for the roles list: who gets each role, and the roles every new account gets. */
export const signUpCopy: Record<Lang, Record<string, string>> = {
  en: {
    roles: 'Roles',
    rolesIntro:
      'A permission says what a role may do, not who has the role. Tick the roles everyone who signs up gets. Without one, a new account cannot use what the role allows until you give it the role from the database (see the pack). Nobody can give a role to themselves.',
    signUpGiven: 'New accounts get it',
    signUpAllows: 'What every new account could do',
    signUpAck:
      'I understand that everyone who registers gets the ticked roles at once, with no approval step. Existing accounts keep the roles they have.',
    signUpSave: 'Save sign-up roles',
  },
  ar: {
    roles: 'الأدوار',
    rolesIntro:
      'الصلاحية تحدد ما يفعله الدور، لا من يملكه. حدّد الأدوار التي يحصل عليها كل من يسجّل. بدونها لا يستطيع الحساب الجديد استخدام ما يسمح به الدور حتى تعطيه إياه من قاعدة البيانات (انظر الحزمة). لا أحد يستطيع إعطاء نفسه دورًا.',
    signUpGiven: 'تحصل عليه الحسابات الجديدة',
    signUpAllows: 'ما يستطيعه كل حساب جديد',
    signUpAck:
      'أفهم أن كل من يسجّل يحصل على الأدوار المحددة فورًا، دون خطوة موافقة. الحسابات الحالية تبقى بأدوارها.',
    signUpSave: 'حفظ أدوار التسجيل',
  },
};
