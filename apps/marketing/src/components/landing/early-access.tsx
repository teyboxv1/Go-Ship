import { Kicker } from '@/components/ui/kicker';
import { Section } from '@/components/ui/section';
import type { EarlyAccessCopy } from '@/content/types';

/**
 * Early access (replaces pricing). The form is a disabled shell: no action, no client code and no
 * data leaves the page. M5 swaps it for features/waitlist's WaitlistForm.
 */
export function EarlyAccess({ id, copy }: { id: string; copy: EarlyAccessCopy }) {
  const { form } = copy;
  return (
    <Section id={id} labelledBy="early-access-h" className="bg-bg2">
      <div className="grid gap-[clamp(32px,5vw,80px)] min-[861px]:grid-cols-2">
        <div>
          <Kicker>{copy.kicker}</Kicker>
          <h2 id="early-access-h" className="max-w-[18ch] text-[clamp(34px,4.6vw,54px)]">
            {copy.title}
          </h2>
          <p className="mt-[18px] max-w-[58ch] text-[clamp(17px,1.5vw,19px)] text-ink2">
            {copy.lead}
          </p>
          <ul aria-label={copy.pointsLabel} className="mt-8 grid list-none gap-3 p-0">
            {copy.points.map((point) => (
              <li key={point} className="ea-point">
                {point}
              </li>
            ))}
          </ul>
        </div>
        <form className="self-start rounded-card border border-line bg-card p-[clamp(24px,3vw,36px)] shadow-card">
          <fieldset disabled aria-describedby="ea-status" className="m-0 border-0 p-0">
            <legend className="mb-5 font-serif text-[26px]">{form.legend}</legend>
            <label htmlFor="ea-email" className="mb-1.5 block text-sm font-medium text-ink2">
              {form.emailLabel}
            </label>
            <input
              id="ea-email"
              type="email"
              name="email"
              autoComplete="email"
              placeholder={form.emailPlaceholder}
              className="min-h-12 w-full rounded-xl border border-line bg-bg px-3.5 text-base text-ink disabled:cursor-not-allowed disabled:opacity-60"
            />
            <label className="mt-4 flex min-h-11 items-center gap-2.5 text-[15px] text-ink2">
              <input type="checkbox" name="updates" className="size-[18px] accent-acc" />
              {form.updatesLabel}
            </label>
            <button
              type="submit"
              className="mt-5 min-h-12 w-full rounded-full bg-ink px-[22px] font-medium text-bg disabled:cursor-not-allowed disabled:opacity-60"
            >
              {form.submit}
            </button>
          </fieldset>
          <p id="ea-status" role="status" className="mt-4 text-sm font-medium text-acc-ink">
            {form.notOpenYet}
          </p>
          <p className="mt-2 text-[13px] text-ink3">
            {form.confirmNote} {form.privacyPrefix}{' '}
            <a href={form.privacyLink.href} className="underline hover:text-ink">
              {form.privacyLink.label}
            </a>
          </p>
        </form>
      </div>
    </Section>
  );
}
