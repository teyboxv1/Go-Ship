import type { ReactNode } from 'react';
import type { HeroCopy } from '@/content/types';

/*
 * Eight floating plan artifacts around the hero, from the reference design. Purely decorative:
 * the whole group is aria-hidden, hidden below 1100px, and still under reduced motion.
 * Positions use inline-start/end, so they mirror in RTL. Styles live in styles/landing.css.
 */

function Floater({
  slot,
  delay,
  far = false,
  caption,
  art,
  children,
}: {
  slot: string;
  delay: string;
  far?: boolean;
  caption: string;
  art?: string;
  children: ReactNode;
}) {
  return (
    <figure className={`fl ${slot}${far ? ' far' : ''}`} style={{ animationDelay: delay }}>
      <div className={`art${art ? ` ${art}` : ''}`}>{children}</div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

const bar = (width: string) => <i style={{ width }} />;

export function HeroArtifacts({ captions }: { captions: HeroCopy['artifacts'] }) {
  return (
    <div className="floaters" aria-hidden="true">
      <Floater slot="l1" delay="0s" caption={captions.prd} art="art-doc">
        <div className="doc-h">
          <b>PRD</b>
          <span>Salon booking</span>
        </div>
        {bar('92%')}
        {bar('78%')}
        {bar('85%')}
        <div className="doc-s">Must have</div>
        {bar('70%')}
        {bar('60%')}
      </Floater>
      <Floater slot="l2" delay="-2.5s" caption={captions.flow}>
        <svg viewBox="0 0 150 100">
          <rect x="4" y="12" width="40" height="22" rx="6" />
          <rect x="56" y="12" width="40" height="22" rx="6" />
          <path d="M126 12l20 11-20 11-20-11z" className="hl" />
          <rect x="56" y="64" width="40" height="22" rx="6" className="ok" />
          <path d="M44 23h12M96 23h10M126 34v41H96" className="ln" />
          <text x="24" y="26">
            Browse
          </text>
          <text x="76" y="26">
            Pick slot
          </text>
          <text x="126" y="26">
            Auth?
          </text>
          <text x="76" y="78">
            Confirm
          </text>
        </svg>
      </Floater>
      <Floater slot="l3" delay="-4s" caption={captions.checklist} art="art-chk">
        {['Sign-in & roles', 'Slot availability', 'No double bookings'].map((item) => (
          <div key={item}>
            <span className="on">✓</span>
            {item}
          </div>
        ))}
        <div>
          <span />
          Cancellation rules
        </div>
      </Floater>
      <Floater slot="l4" delay="-1s" far caption={captions.blueprint} art="art-bp">
        <svg viewBox="0 0 150 90">
          <path d="M10 60h130" className="ln" />
          <circle cx="20" cy="60" r="6" className="dn" />
          <circle cx="62" cy="60" r="6" className="dn" />
          <circle cx="104" cy="60" r="6" />
          <circle cx="140" cy="60" r="4" />
          <text x="20" y="40">
            Plan
          </text>
          <text x="62" y="40">
            MVP
          </text>
          <text x="104" y="40">
            v1
          </text>
        </svg>
      </Floater>
      <Floater slot="r1" delay="-3s" caption={captions.app} art="art-app">
        <div className="app-b">
          <i />
          <span>Book a visit</span>
        </div>
        <div className="app-g">
          {['', 'x', 'p', '', 'x', ''].map((kind, n) => (
            <s key={n} className={kind || undefined} />
          ))}
        </div>
        <div className="app-c">Confirm booking</div>
      </Floater>
      <Floater slot="r2" delay="-1.5s" caption={captions.prompt} art="art-prm">
        <div>
          <em>## Goal</em>
        </div>
        <div>Clients book visits</div>
        <div>
          <em>## Rules</em>
        </div>
        <div>- 1 booking per slot</div>
        <div>- Cancel ≤ 24h</div>
        <div>
          <em>## Done when</em>
        </div>
      </Floater>
      <Floater slot="r3" delay="-5s" caption={captions.architecture}>
        <svg viewBox="0 0 150 100">
          <rect x="45" y="6" width="60" height="20" rx="6" />
          <rect x="45" y="40" width="60" height="20" rx="6" className="hl" />
          <rect x="8" y="74" width="60" height="20" rx="6" />
          <rect x="82" y="74" width="60" height="20" rx="6" />
          <path d="M75 26v14M60 60l-22 14M90 60l22 14" className="ln" />
          <text x="75" y="19">
            Web app
          </text>
          <text x="75" y="53">
            API
          </text>
          <text x="38" y="87">
            Database
          </text>
          <text x="112" y="87">
            Email
          </text>
        </svg>
      </Floater>
      <Floater slot="r4" delay="-3.5s" far caption={captions.schema} art="art-db">
        {[
          ['users', 'id', 'email', 'role'],
          ['bookings', 'id', 'user_id', 'slot_at'],
        ].map(([table, ...columns]) => (
          <div className="tb" key={table}>
            <b>{table}</b>
            {columns.map((c) => (
              <span key={c}>{c}</span>
            ))}
          </div>
        ))}
      </Floater>
    </div>
  );
}
