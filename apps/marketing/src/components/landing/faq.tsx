import { Kicker } from '@/components/ui/kicker';
import { Section } from '@/components/ui/section';
import type { FaqCopy } from '@/content/types';

/**
 * FAQ as native <details>/<summary>: keyboard and screen-reader support built in, no JavaScript.
 * The first answer starts open, as in the reference. Styles in styles/landing.css.
 */
export function Faq({ id, copy }: { id: string; copy: FaqCopy }) {
  return (
    <Section id={id} labelledBy="faq-h">
      <div className="grid gap-[clamp(32px,5vw,80px)] min-[861px]:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div>
          <Kicker>{copy.kicker}</Kicker>
          <h2 id="faq-h" className="max-w-[18ch] text-[clamp(34px,4.6vw,54px)]">
            {copy.title}
          </h2>
        </div>
        <div>
          {copy.items.map((item, n) => (
            <details key={item.question} className="faq-item" open={n === 0}>
              <summary>
                <h3>{item.question}</h3>
                <span className="pm" aria-hidden="true" />
              </summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </Section>
  );
}
