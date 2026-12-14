import type { HowItWorksCopy } from '@/content/types';

/**
 * "What changes": a real table (row and column headers for screen readers). Below 720px each
 * row stacks, and the column names are repeated as visible labels.
 */
export function RequirementTable({ copy }: { copy: HowItWorksCopy['changes'] }) {
  const [area, direct, goShip] = copy.columns;
  return (
    <div>
      <div className="overflow-hidden rounded-2xl border border-line bg-card">
        <table className="gs-req w-full border-collapse text-start text-[14.5px]">
          <caption className="sr-only">{copy.caption}</caption>
          <thead>
            <tr>
              <th scope="col">{area}</th>
              <th scope="col">{direct}</th>
              <th scope="col">{goShip}</th>
            </tr>
          </thead>
          <tbody>
            {copy.rows.map((row) => (
              <tr key={row.area}>
                <th scope="row">{row.area}</th>
                <td data-label={direct} className="gs-req-d">
                  {row.direct}
                </td>
                <td data-label={goShip} className="gs-req-g">
                  {row.goShip}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-sm text-ink3">{copy.note}</p>
    </div>
  );
}
