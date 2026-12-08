import { useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Table as TableIcon, LineChart as ChartIcon } from 'lucide-react';
import type { ConsumptionRecord, ForecastResult, StockoutPrediction } from '../../types';
import { formatAxisDate, formatShortDate } from '../../utils/date';
import { formatDaysRemaining, roundTo } from '../../utils/sanitize';
import { RiskIndicator, TrendIndicator } from '../common/RiskIndicator';

interface ForecastChartProps {
  medicineName: string;
  medicineAlias: string;
  facilityName: string;
  unit: string;
  history: readonly ConsumptionRecord[];
  forecast: ForecastResult;
  stockout: StockoutPrediction;
}

interface CombinedRow {
  date: string;
  label: string;
  actual: number | null;
  predicted: number | null;
  bandBase: number | null;
  bandRange: number | null;
  lower: number | null;
  upper: number | null;
  projectedStock: number | null;
}

/**
 * Lazy-loaded Recharts demand forecast chart displaying trailing 14-day actual consumption,
 * 21-day exponential smoothing forecast with 95% confidence band, and projected stockout date.
 * Includes WCAG 2.1 AA `aria-label`, plain-text summary, and a toggleable accessible data table.
 */
export default function ForecastChart({
  medicineName,
  medicineAlias,
  facilityName,
  unit,
  history,
  forecast,
  stockout,
}: ForecastChartProps) {
  const [showTable, setShowTable] = useState(false);

  const chartData = useMemo<CombinedRow[]>(() => {
    const recentHistory = history.slice(-14);
    const histRows: CombinedRow[] = recentHistory.map((h) => ({
      date: h.date,
      label: formatAxisDate(h.date),
      actual: roundTo(h.unitsDispensed, 2),
      predicted: null,
      bandBase: null,
      bandRange: null,
      lower: null,
      upper: null,
      projectedStock: null,
    }));

    const stockByDate = new Map(stockout.depletionCurve.map((p) => [p.date, p.projectedStock]));
    const forecastRows: CombinedRow[] = forecast.dailyForecast.slice(0, 21).map((pt) => ({
      date: pt.date,
      label: formatAxisDate(pt.date),
      actual: null,
      predicted: roundTo(pt.predicted, 2),
      bandBase: roundTo(pt.lower, 2),
      bandRange: roundTo(Math.max(0, pt.upper - pt.lower), 2),
      lower: roundTo(pt.lower, 2),
      upper: roundTo(pt.upper, 2),
      projectedStock: stockByDate.get(pt.date) ?? null,
    }));

    return [...histRows, ...forecastRows];
  }, [history, forecast, stockout]);

  const stockoutAxisLabel =
    stockout.projectedStockoutDate &&
    chartData.some((row) => row.date === stockout.projectedStockoutDate)
      ? formatAxisDate(stockout.projectedStockoutDate)
      : undefined;

  const textSummary = `${medicineAlias} (${medicineName}) at ${facilityName}: ${stockout.currentStock} ${unit} on hand, average forecasted demand ${roundTo(forecast.averageDailyDemand, 2)} ${unit} per day (${forecast.trend} trend), estimated ${formatDaysRemaining(stockout.daysUntilStockout)} until stockout${stockout.projectedStockoutDate ? ` (${formatShortDate(stockout.projectedStockoutDate)})` : ''}.`;

  return (
    <div className="rounded-lg border border-[#E2E6EC] bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E6EC] pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#526071]">
            <span className="font-mono font-medium text-[#0F172A]">{medicineAlias}</span>
            <span aria-hidden="true">·</span>
            <span>{facilityName}</span>
            <span aria-hidden="true">·</span>
            <TrendIndicator trend={forecast.trend} />
            <span aria-hidden="true">·</span>
            <RiskIndicator level={stockout.riskLevel} compact />
          </div>
          <h3 className="mt-1 truncate text-base font-semibold text-[#0F172A]">{medicineName}</h3>
        </div>

        <button
          type="button"
          onClick={() => setShowTable((prev) => !prev)}
          aria-pressed={showTable}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[#CBD3DE] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] transition-colors hover:bg-[#F1F4F8] whitespace-nowrap shrink-0"
        >
          {showTable ? (
            <>
              <ChartIcon className="h-3.5 w-3.5" aria-hidden="true" />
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

      <p className="mt-3 text-xs leading-relaxed text-[#526071]">{textSummary}</p>

      <div className="mt-3 grid grid-cols-2 gap-4 border-y border-[#E2E6EC] py-3 text-xs sm:grid-cols-4">
        <div>
          <span className="text-[#526071]">Usable stock</span>
          <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#0F172A]">
            {stockout.currentStock} {unit}
          </p>
        </div>
        <div>
          <span className="text-[#526071]">Forecast avg / day</span>
          <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#0F172A]">
            {roundTo(forecast.averageDailyDemand, 2)} {unit}
          </p>
        </div>
        <div>
          <span className="text-[#526071]">Days until stockout</span>
          <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#0F172A]">
            {formatDaysRemaining(stockout.daysUntilStockout)}
          </p>
        </div>
        <div>
          <span className="text-[#526071]">Projected stockout</span>
          <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#0F172A]">
            {formatShortDate(stockout.projectedStockoutDate)}
          </p>
        </div>
      </div>

      {!showTable ? (
        <div
          role="img"
          aria-label={`Demand forecast chart. ${textSummary}`}
          className="mt-4 h-64 w-full"
        >
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 4 }}>
              <CartesianGrid stroke="#E9EEF3" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#526071' }}
                tickLine={false}
                axisLine={{ stroke: '#E2E6EC' }}
                minTickGap={24}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#526071' }}
                tickLine={false}
                axisLine={false}
                width={38}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #CBD3DE',
                  borderRadius: '6px',
                  fontSize: '12px',
                  color: '#0F172A',
                }}
                formatter={(value, name) => {
                  if (value === null || value === undefined) {
                    return ['—', String(name)];
                  }
                  const num = typeof value === 'number' ? value.toFixed(2) : String(value);
                  if (name === 'actual') return [`${num} ${unit}`, 'Actual dispensed'];
                  if (name === 'predicted') return [`${num} ${unit}`, 'Forecasted demand'];
                  if (name === 'bandRange') return [`±${num} ${unit}`, '95% band width'];
                  return [num, String(name)];
                }}
              />
              <Area
                type="monotone"
                dataKey="bandBase"
                stackId="confidence"
                stroke="none"
                fill="transparent"
                isAnimationActive={false}
                legendType="none"
              />
              <Area
                type="monotone"
                dataKey="bandRange"
                stackId="confidence"
                stroke="none"
                fill="#0F5C5C"
                fillOpacity={0.14}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="actual"
                stroke="#334155"
                strokeWidth={2}
                dot={false}
                connectNulls={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="predicted"
                stroke="#0F5C5C"
                strokeWidth={2}
                strokeDasharray="5 3"
                dot={false}
                connectNulls={false}
                isAnimationActive={false}
              />
              {stockoutAxisLabel ? (
                <ReferenceLine
                  x={stockoutAxisLabel}
                  stroke="#B91C1C"
                  strokeDasharray="3 3"
                  label={{
                    value: 'Projected stockout',
                    position: 'insideTopRight',
                    fill: '#B91C1C',
                    fontSize: 11,
                  }}
                />
              ) : null}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="mt-4 max-h-64 overflow-auto rounded-md border border-[#E2E6EC]">
          <table className="w-full border-collapse text-left text-xs">
            <caption className="sr-only">
              Daily consumption history and forecast table for {medicineName} at {facilityName}
            </caption>
            <thead className="sticky top-0 bg-[#F7F8FA] text-[#334155]">
              <tr>
                <th scope="col" className="border-b border-[#E2E6EC] px-3 py-2 font-semibold">
                  Date
                </th>
                <th
                  scope="col"
                  className="border-b border-[#E2E6EC] px-3 py-2 text-right font-semibold"
                >
                  Actual ({unit})
                </th>
                <th
                  scope="col"
                  className="border-b border-[#E2E6EC] px-3 py-2 text-right font-semibold"
                >
                  Forecast ({unit})
                </th>
                <th
                  scope="col"
                  className="border-b border-[#E2E6EC] px-3 py-2 text-right font-semibold"
                >
                  95% Range
                </th>
                <th
                  scope="col"
                  className="border-b border-[#E2E6EC] px-3 py-2 text-right font-semibold"
                >
                  Proj. Stock
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E6EC] font-mono tabular-nums">
              {chartData.map((row) => (
                <tr key={row.date} className="hover:bg-[#F7F8FA]">
                  <td className="px-3 py-1.5 font-sans text-[#0F172A]">{row.label}</td>
                  <td className="px-3 py-1.5 text-right text-[#334155]">
                    {row.actual !== null ? row.actual.toFixed(2) : '—'}
                  </td>
                  <td className="px-3 py-1.5 text-right text-[#0F5C5C]">
                    {row.predicted !== null ? row.predicted.toFixed(2) : '—'}
                  </td>
                  <td className="px-3 py-1.5 text-right text-[#526071]">
                    {row.lower !== null && row.upper !== null
                      ? `${row.lower.toFixed(1)}–${row.upper.toFixed(1)}`
                      : '—'}
                  </td>
                  <td className="px-3 py-1.5 text-right text-[#0F172A]">
                    {row.projectedStock !== null ? row.projectedStock.toFixed(1) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!showTable ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#526071]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-[#334155]" aria-hidden="true" />
            Actual (14d)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-0.5 w-4 border-t-2 border-dashed border-[#0F5C5C]"
              aria-hidden="true"
            />
            Forecast (21d)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-4 bg-[#0F5C5C]/20" aria-hidden="true" />
            95% confidence band
          </span>
          {stockoutAxisLabel ? (
            <span className="inline-flex items-center gap-1.5 text-[#B91C1C]">
              <span
                className="inline-block h-3 w-0 border-l border-dashed border-[#B91C1C]"
                aria-hidden="true"
              />
              Stockout ({stockoutAxisLabel})
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
