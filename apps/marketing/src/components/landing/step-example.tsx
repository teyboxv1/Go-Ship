import type { StepExample as Example } from '@/content/types';

/** The example shown inside one walkthrough step (rendered on the server). */
export function StepExample({ example }: { example: Example }) {
  switch (example.kind) {
    case 'idea':
      return (
        <div className="grid gap-3">
          <p className="m-0 max-w-[46ch] rounded-xl bg-bg2 px-4 py-3.5 font-serif text-[19px] italic">
            “{example.quote}”
          </p>
          <p className="m-0 max-w-[52ch] text-sm text-ink3">{example.note}</p>
        </div>
      );
    case 'questions':
      return (
        <ul className="m-0 grid list-none gap-2.5 p-0">
          {example.items.map((q) => (
            <li
              key={q.question}
              className="flex flex-wrap items-start gap-x-3 gap-y-1 rounded-xl border border-line px-3.5 py-3 text-[14.5px]"
            >
              <i aria-hidden="true" className="mt-2 size-2 flex-none rounded-full bg-acc" />
              <span className="min-w-0 flex-1 font-medium">{q.question}</span>
              <span className="ms-auto text-[13px] whitespace-nowrap text-ink3">{q.topic}</span>
            </li>
          ))}
        </ul>
      );
    case 'decisions':
      return (
        <dl className="m-0 grid gap-2.5 min-[521px]:grid-cols-2">
          {example.items.map((d) => (
            <div key={d.area} className="rounded-xl bg-bg2 px-3.5 py-3 text-sm">
              <dt className="text-[12.5px] text-ink3">{d.area}</dt>
              <dd className="m-0">
                <b className="font-semibold">{d.choice}</b>
                <br />
                {d.why}
              </dd>
            </div>
          ))}
        </dl>
      );
    case 'prompt':
      return (
        <pre
          dir="ltr"
          className="m-0 overflow-x-auto rounded-xl bg-deep px-[18px] py-4 font-mono text-[13px]/[1.65] whitespace-pre-wrap text-[#efe6da] [overflow-wrap:anywhere]"
        >
          <span className="text-[#a69c8f]"># {example.heading}</span>
          {example.lines.map((line) => (
            <span key={line.text} className="block">
              {line.label ? <span className="text-[#e9a283]">{line.label}: </span> : null}
              {line.text}
            </span>
          ))}
        </pre>
      );
  }
}
