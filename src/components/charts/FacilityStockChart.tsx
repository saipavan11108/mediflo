import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Table as TableIcon } from 'lucide-react';

export interface FacilityComparisonRow {
  facilityLabel: string;
  consumedBeforeExpiry: number;
  unitsAtRisk: number;
  valueAtRiskUsd: number;
}

interface FacilityStockChartProps {
  title: string;
  subtitle: string;
  rows: readonly FacilityComparisonRow[];
  primaryLabel?: string;
  secondaryLabel?: string;
}

/**
 * Lazy-loaded Recharts stacked/grouped bar chart comparing FEFO consumed units
 * versus at-risk expiring units across facilities, with an accessible data table toggle.
 */
export default function FacilityStockChart({
  title,
  subtitle,
  rows,
  primaryLabel = 'Consumed before expiry',
  secondaryLabel = 'At risk of expiry',
}: FacilityStockChartProps) {
  const [showTable, setShowTable] = useState(false);

  const summary = rows
    .map(
      (r) =>
        `${r.facilityLabel}: ${r.consumedBeforeExpiry} ${primaryLabel.toLowerCase()}, ${r.unitsAtRisk} ${secondaryLabel.toLowerCase()}`,
    )
    .join('; ');

  return (
    <div className="rounded-lg border border-[#E2E6EC] bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-[#0F172A]">{title}</h3>
          <p className="mt-0.5 text-xs text-[#526071]">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => setShowTable((prev) => !prev)}
          aria-pressed={showTable}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[#CBD3DE] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] transition-colors hover:bg-[#F1F4F8] whitespace-nowrap shrink-0"
        >
          {showTable ? (
            <>
              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>View chart</span>
            </>
          ) : (
            <>
              <TableIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>View data table</span>
            </>
          )}
        </button>
      </div>

      <p className="sr-only">{summary}</p>

      {!showTable ? (
        <div role="img" aria-label={`${title}. ${summary}`} className="mt-4 h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={[...rows]} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
              <CartesianGrid stroke="#E9EEF3" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="facilityLabel"
                tick={{ fontSize: 12, fill: '#334155' }}
                tickLine={false}
                axisLine={{ stroke: '#E2E6EC' }}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#526071' }}
                tickLine={false}
                axisLine={false}
                width={42}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #CBD3DE',
                  borderRadius: '6px',
                  fontSize: '12px',
                  color: '#0F172A',
                }}
              />
              <Bar
                dataKey="consumedBeforeExpiry"
                name={primaryLabel}
                fill="#0F5C5C"
                radius={[3, 3, 0, 0]}
                isAnimationActive={false}
              />
              <Bar
                dataKey="unitsAtRisk"
                name={secondaryLabel}
                fill="#B45309"
                radius={[3, 3, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-md border border-[#E2E6EC]">
          <table className="w-full border-collapse text-left text-xs">
            <caption className="sr-only">{title}</caption>
            <thead className="bg-[#F7F8FA] text-[#334155]">
              <tr>
                <th scope="col" className="border-b border-[#E2E6EC] px-3 py-2 font-semibold">
                  Facility
                </th>
                <th
                  scope="col"
                  className="border-b border-[#E2E6EC] px-3 py-2 text-right font-semibold"
                >
                  {primaryLabel}
                </th>
                <th
                  scope="col"
                  className="border-b border-[#E2E6EC] px-3 py-2 text-right font-semibold"
                >
                  {secondaryLabel}
                </th>
                <th
                  scope="col"
                  className="border-b border-[#E2E6EC] px-3 py-2 text-right font-semibold"
                >
                  Value at risk (USD)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E6EC] font-mono tabular-nums">
              {rows.map((row) => (
                <tr key={row.facilityLabel} className="hover:bg-[#F7F8FA]">
                  <td className="px-3 py-2 font-sans font-medium text-[#0F172A]">
                    {row.facilityLabel}
                  </td>
                  <td className="px-3 py-2 text-right text-[#0F5C5C]">
                    {row.consumedBeforeExpiry}
                  </td>
                  <td className="px-3 py-2 text-right text-[#B45309]">{row.unitsAtRisk}</td>
                  <td className="px-3 py-2 text-right text-[#0F172A]">
                    ${row.valueAtRiskUsd.toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!showTable ? (
        <div className="mt-3 flex flex-wrap items-center gap-5 text-xs text-[#526071]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#0F5C5C]" aria-hidden="true" />
            {primaryLabel}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#B45309]" aria-hidden="true" />
            {secondaryLabel}
          </span>
        </div>
      ) : null}
    </div>
  );
}
