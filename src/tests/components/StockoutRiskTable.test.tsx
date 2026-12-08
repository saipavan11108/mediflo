import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { StockoutRiskTable } from '../../components/dashboard/StockoutRiskTable';
import { SEED_FACILITIES } from '../../data/seedData';
import type { RiskAlert } from '../../types';

const alerts: RiskAlert[] = [
  {
    id: 'alt_med-x_fac-a',
    type: 'stockout',
    facilityId: 'fac-a',
    facilityName: 'Northgate General Hospital',
    facilityCode: 'A',
    medicineId: 'med-x',
    medicineName: 'Medicine X',
    medicineAlias: 'MED-X',
    category: 'Antibiotic',
    unit: 'packs',
    riskLevel: 'critical',
    currentStock: 5,
    averageDailyDemand: 1.25,
    daysUntilStockout: 4,
    projectedStockoutDate: '2026-12-12',
    trend: 'stable',
    unitsAtExpiryRisk: 0,
    nearestExpiryDate: '2027-04-05',
    candidateTransferCount: 1,
    summaryLine: '5 packs left',
  },
  {
    id: 'alt_med-met_fac-b',
    type: 'stockout',
    facilityId: 'fac-b',
    facilityName: 'Mercy Regional Medical Center',
    facilityCode: 'B',
    medicineId: 'med-met',
    medicineName: 'Metformin 500mg',
    medicineAlias: 'MED-06',
    category: 'Endocrine',
    unit: 'packs',
    riskLevel: 'low',
    currentStock: 215,
    averageDailyDemand: 5.1,
    daysUntilStockout: 42.2,
    projectedStockoutDate: '2027-01-19',
    trend: 'stable',
    unitsAtExpiryRisk: 0,
    nearestExpiryDate: '2027-06-11',
    candidateTransferCount: 0,
    summaryLine: '215 packs left',
  },
];

describe('StockoutRiskTable component', () => {
  it('renders rows with explicit non-color-only risk labels and triggers Explain callback', async () => {
    const user = userEvent.setup();
    const onExplain = vi.fn();
    const onSelect = vi.fn();

    render(
      <StockoutRiskTable
        alerts={alerts}
        facilities={SEED_FACILITIES}
        selectedAlertId="alt_med-x_fac-a"
        onSelectForChart={onSelect}
        onExplainAlert={onExplain}
      />,
    );

    expect(screen.getByText('Medicine X')).toBeInTheDocument();
    expect(screen.getByText('Critical')).toBeInTheDocument();
    expect(screen.getByText('Low')).toBeInTheDocument();

    const explainBtn = screen.getByRole('button', {
      name: /Explain alert for MED-X at Northgate General Hospital/i,
    });
    await user.click(explainBtn);
    expect(onExplain).toHaveBeenCalledWith(alerts[0]);
  });

  it('filters by risk level and shows accessible empty state when no rows match', async () => {
    const user = userEvent.setup();
    render(
      <StockoutRiskTable
        alerts={alerts}
        facilities={SEED_FACILITIES}
        selectedAlertId=""
        onSelectForChart={vi.fn()}
        onExplainAlert={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'medium' }));
    expect(screen.getByText(/No inventory records match these filters/i)).toBeInTheDocument();
  });

  it('renders accessible role="alert" error state and skeleton loading state', () => {
    const { rerender } = render(
      <StockoutRiskTable
        alerts={[]}
        facilities={SEED_FACILITIES}
        selectedAlertId=""
        error="Database permission denied"
        onSelectForChart={vi.fn()}
        onExplainAlert={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Database permission denied');

    rerender(
      <StockoutRiskTable
        alerts={[]}
        facilities={SEED_FACILITIES}
        selectedAlertId=""
        isLoading
        onSelectForChart={vi.fn()}
        onExplainAlert={vi.fn()}
      />,
    );
    expect(screen.getByRole('status', { name: /Loading inventory table/i })).toBeInTheDocument();
  });
});
