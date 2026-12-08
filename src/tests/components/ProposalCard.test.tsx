import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ProposalCard } from '../../components/redistribution/ProposalCard';
import type { TransferProposal, UserProfile } from '../../types';

const proposal: TransferProposal = {
  id: 'trf_med-x_fac-b_to_fac-a',
  medicineId: 'med-x',
  medicineName: 'Medicine X (Amoxicillin-Clavulanate 625mg)',
  medicineAlias: 'MED-X',
  unit: 'packs',
  fromFacilityId: 'fac-b',
  fromFacilityName: 'Mercy Regional Medical Center',
  toFacilityId: 'fac-a',
  toFacilityName: 'Northgate General Hospital',
  quantity: 22,
  batches: [
    {
      batchId: 'bat-mx-b1',
      batchNumber: 'AMX-26B1',
      quantity: 22,
      expiryDate: '2027-01-01',
      daysRemainingOnArrival: 23,
    },
  ],
  distanceKm: 42,
  transitHours: 2.5,
  transitDays: 1,
  estimatedCostUsd: 65,
  recipientDaysBefore: 4,
  recipientDaysAfter: 21.6,
  donorStockBefore: 100,
  donorStockAfter: 78,
  donorSafetyBufferUnits: 40,
  expiryUnitsSaved: 22,
  priorityScore: 95,
  status: 'pending',
};

const supplyManager: UserProfile = {
  uid: 'u-mgr',
  displayName: 'Elena Vance',
  email: 'elena@example.com',
  role: 'supply_manager',
  facilityId: null,
  isLiveAuth: true,
};

const pharmacist: UserProfile = {
  uid: 'u-ph',
  displayName: 'Priya Nair',
  email: 'priya@example.com',
  role: 'pharmacist',
  facilityId: 'fac-a',
  isLiveAuth: true,
};

describe('ProposalCard role gating', () => {
  it('allows Supply Manager to trigger Approve and Reject callbacks', async () => {
    const user = userEvent.setup();
    const onApprove = vi.fn();
    const onReject = vi.fn();
    const onExplain = vi.fn();

    render(
      <ProposalCard
        proposal={proposal}
        user={supplyManager}
        onApprove={onApprove}
        onReject={onReject}
        onExplain={onExplain}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Approve transfer/i }));
    expect(onApprove).toHaveBeenCalledWith(proposal);

    await user.click(screen.getByRole('button', { name: /Reject/i }));
    expect(onReject).toHaveBeenCalledWith(proposal);

    await user.click(screen.getByRole('button', { name: /Explain this proposal/i }));
    expect(onExplain).toHaveBeenCalledWith(proposal);
  });

  it('hides Approve/Reject controls for Facility Pharmacist (separation of duties)', () => {
    render(
      <ProposalCard
        proposal={proposal}
        user={pharmacist}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onExplain={vi.fn()}
      />,
    );

    expect(screen.queryByRole('button', { name: /Approve transfer/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reject/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Supply Manager or Admin required/i)).toBeInTheDocument();
    // Pharmacists can still read AI explanation
    expect(screen.getByRole('button', { name: /Explain this proposal/i })).toBeInTheDocument();
  });
});
