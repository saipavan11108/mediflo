import { lazy, Suspense, useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { AIExplanationDrawer } from '../components/ai/AIExplanationDrawer';
import { AskMediFlowBox } from '../components/ai/AskMediFlowBox';
import { ChartSkeleton } from '../components/common/Skeleton';
import { DailyBriefingPanel } from '../components/dashboard/DailyBriefingPanel';
import { RiskSummaryStrip } from '../components/dashboard/RiskSummaryStrip';
import { StockoutRiskTable } from '../components/dashboard/StockoutRiskTable';
import { facilityMedicineKey } from '../domain';
import { useAIExplanationDrawer, useDailyBriefing } from '../hooks/useAIExplanation';
import { useInventoryData } from '../hooks/useInventoryData';
import type { RiskAlert } from '../types';

const ForecastChart = lazy(() => import('../components/charts/ForecastChart'));

/**
 * Primary MediFlow Dashboard screen showing network risk summary KPIs,
 * on-demand Daily Briefing, natural-language Ask MediFlow, Medicine X spotlight &
 * interactive Recharts forecast explorer, and sortable stockout risk table.
 */
export default function DashboardPage() {
  const { dataset, intelligence, isLoading, error, reloadFromFirestore } = useInventoryData();
  const drawer = useAIExplanationDrawer();
  const briefingState = useDailyBriefing();
  const medSelectId = useId();
  const facSelectId = useId();

  // Default to the mandated Medicine X @ Facility A scenario (~4 days until stockout)
  const [selectedMedicineId, setSelectedMedicineId] = useState('med-x');
  const [selectedFacilityId, setSelectedFacilityId] = useState('fac-a');

  const selectedKey = facilityMedicineKey(selectedFacilityId, selectedMedicineId);
  const selectedMedicine = useMemo(
    () => dataset.medicines.find((m) => m.id === selectedMedicineId) ?? dataset.medicines[0],
    [dataset.medicines, selectedMedicineId],
  );
  const selectedFacility = useMemo(
    () => dataset.facilities.find((f) => f.id === selectedFacilityId) ?? dataset.facilities[0],
    [dataset.facilities, selectedFacilityId],
  );

  const selectedForecast = intelligence.forecasts.get(selectedKey);
  const selectedStockout = intelligence.stockoutByKey.get(selectedKey);
  const selectedHistory = intelligence.historyByKey.get(selectedKey) ?? [];
  const selectedAlertId = `alt_${selectedMedicineId}_${selectedFacilityId}`;

  const handleSelectAlert = (alert: RiskAlert) => {
    setSelectedMedicineId(alert.medicineId);
    setSelectedFacilityId(alert.facilityId);
  };

  const handleExplainAlert = (alert: RiskAlert) => {
    const context = intelligence.compactContextByMedicine.get(alert.medicineId);
    if (context) {
      void drawer.openAlertExplanation(alert, context);
    }
  };

  const handleGenerateBriefing = () => {
    const pendingTransfers = intelligence.transferProposals.filter((t) => t.status === 'pending');
    void briefingState.loadBriefing({
      referenceDate: dataset.referenceDate,
      alerts: intelligence.riskAlerts,
      pendingTransfers,
      totalExpiryUnits: intelligence.kpis.totalUnitsAtExpiryRisk,
      totalExpiryValueUsd: intelligence.kpis.totalValueAtExpiryRiskUsd,
      pendingPoCount: intelligence.kpis.pendingProcurements,
      pendingPoValueUsd: intelligence.kpis.pendingProcurementValueUsd,
    });
  };

  const medXTransfer = intelligence.transferProposals.find(
    (t) => t.medicineId === 'med-x' && t.toFacilityId === 'fac-a',
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">
            Supply Intelligence Overview
          </h1>
          <p className="mt-1 text-sm text-[#526071]">
            Predictive stockout horizons, FEFO expiry exposure, and coordinated redistribution
            across 3 facilities and {dataset.medicines.length} essential medicines.
          </p>
        </div>
        {medXTransfer ? (
          <Link
            to="/redistribution"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-[#CBD3DE] bg-white px-4 py-2 text-xs font-medium text-[#0F172A] transition-colors hover:border-[#0F5C5C] hover:text-[#0F5C5C] whitespace-nowrap shrink-0"
          >
            <span>
              Review {medXTransfer.medicineAlias} proposal ({medXTransfer.quantity}{' '}
              {medXTransfer.unit})
            </span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        ) : null}
      </div>

      <RiskSummaryStrip
        criticalStockouts={intelligence.kpis.criticalStockouts}
        highStockouts={intelligence.kpis.highStockouts}
        totalUnitsAtExpiryRisk={intelligence.kpis.totalUnitsAtExpiryRisk}
        totalValueAtExpiryRiskUsd={intelligence.kpis.totalValueAtExpiryRiskUsd}
        pendingTransfers={intelligence.kpis.pendingTransfers}
        expiryUnitsRescuable={intelligence.kpis.expiryUnitsRescuable}
        pendingProcurements={intelligence.kpis.pendingProcurements}
        pendingProcurementValueUsd={intelligence.kpis.pendingProcurementValueUsd}
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <DailyBriefingPanel
          briefing={briefingState.briefing}
          isLoading={briefingState.isLoading}
          error={briefingState.error}
          criticalCount={intelligence.kpis.criticalStockouts}
          pendingTransfersCount={intelligence.kpis.pendingTransfers}
          expiryUnitsRescuable={intelligence.kpis.expiryUnitsRescuable}
          onGenerate={handleGenerateBriefing}
        />
        <AskMediFlowBox contexts={intelligence.compactContexts} />
      </div>

      <section aria-label="Demand forecast explorer" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">Demand Forecast Explorer</h2>
            <p className="text-xs text-[#526071]">
              Exponential smoothing with 7-day clinic seasonality and 95% confidence band. Click any
              table row below to inspect its series.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div>
              <label htmlFor={medSelectId} className="sr-only">
                Select medicine for forecast chart
              </label>
              <select
                id={medSelectId}
                value={selectedMedicineId}
                onChange={(e) => setSelectedMedicineId(e.target.value)}
                className="min-h-9 rounded-md border border-[#CBD3DE] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#0F5C5C]"
              >
                {dataset.medicines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.aliasCode} · {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={facSelectId} className="sr-only">
                Select facility for forecast chart
              </label>
              <select
                id={facSelectId}
                value={selectedFacilityId}
                onChange={(e) => setSelectedFacilityId(e.target.value)}
                className="min-h-9 rounded-md border border-[#CBD3DE] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#0F5C5C]"
              >
                {dataset.facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.shortName}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {selectedForecast && selectedStockout && selectedMedicine && selectedFacility ? (
          <Suspense fallback={<ChartSkeleton label="Loading demand forecast chart" />}>
            <ForecastChart
              medicineName={selectedMedicine.name}
              medicineAlias={selectedMedicine.aliasCode}
              facilityName={selectedFacility.name}
              unit={selectedMedicine.unit}
              history={selectedHistory}
              forecast={selectedForecast}
              stockout={selectedStockout}
            />
          </Suspense>
        ) : null}
      </section>

      <div className="space-y-3">
        <div>
          <h2 className="text-base font-semibold text-[#0F172A]">Network Stockout Risk Matrix</h2>
          <p className="text-xs text-[#526071]">
            Sorted by days remaining. Risk tiers: Critical ≤5d, High ≤10d, Medium ≤21d, Low &gt;21d.
          </p>
        </div>
        <StockoutRiskTable
          alerts={intelligence.riskAlerts}
          facilities={dataset.facilities}
          selectedAlertId={selectedAlertId}
          isLoading={isLoading}
          error={error}
          onRetry={() => void reloadFromFirestore()}
          onSelectForChart={handleSelectAlert}
          onExplainAlert={handleExplainAlert}
        />
      </div>

      <AIExplanationDrawer
        isOpen={drawer.isOpen}
        title={drawer.title}
        explanation={drawer.explanation}
        isLoading={drawer.isLoading}
        error={drawer.error}
        onClose={drawer.closeDrawer}
      />
    </div>
  );
}
