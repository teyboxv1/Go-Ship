import { Kicker } from './kicker';

/**
 * Kicker + h2 (+ optional lead) used at the top of every landing section: the reference's
 * .kicker, .h2 and .lead classes. The id labels the enclosing <section>.
 */
export function SectionHeading({
  id,
  kicker,
  title,
  lead,
}: {
  id: string;
  kicker: string;
  title: string;
  lead?: string;
}) {
  return (
    <>
      <Kicker>{kicker}</Kicker>
      <h2 id={id} className="max-w-[18ch] text-[clamp(34px,4.6vw,54px)]">
        {title}
      </h2>
      {lead ? (
        <p className="mt-[18px] max-w-[58ch] text-[clamp(17px,1.5vw,19px)] text-ink2">{lead}</p>
      ) : null}
    </>
  );
}
