import { useCallback, useEffect, useRef, useState } from 'react';
import {
  askMediFlow,
  explainRiskAlert,
  explainTransferProposal,
  generateDailyBriefing,
} from '../services/aiService';
import type {
  AIExplanation,
  CompactMedicineContext,
  RiskAlert,
  TransferProposal,
} from '../types';
import { getSafeUserErrorMessage } from '../utils/errors';
import { useAuth } from './useAuth';

interface UseAIExplanationReturn {
  explanation: AIExplanation | null;
  title: string;
  isOpen: boolean;
  isLoading: boolean;
  error: string | null;
  openAlertExplanation: (alert: RiskAlert, context: CompactMedicineContext) => Promise<void>;
  openTransferExplanation: (proposal: TransferProposal) => Promise<void>;
  closeDrawer: () => void;
}

/**
 * Manage on-demand Gemini AI explanations inside the slide-over drawer with
 * automatic `AbortController` cleanup so stale requests never overwrite newer results.
 */
export function useAIExplanationDrawer(): UseAIExplanationReturn {
  const { user } = useAuth();
  const [explanation, setExplanation] = useState<AIExplanation | null>(null);
  const [title, setTitle] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const cancelInFlight = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  useEffect(() => cancelInFlight, [cancelInFlight]);

  const openAlertExplanation = useCallback(
    async (alert: RiskAlert, context: CompactMedicineContext) => {
      cancelInFlight();
      const controller = new AbortController();
      abortRef.current = controller;

      setTitle(`${alert.medicineAlias} · ${alert.facilityName}`);
      setIsOpen(true);
      setIsLoading(true);
      setError(null);
      setExplanation(null);

      try {
        const result = await explainRiskAlert(alert, context, {
          userKey: user?.uid,
          isLiveAuth: user?.isLiveAuth,
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setExplanation(result);
        }
      } catch (err: unknown) {
        if (!controller.signal.aborted) {
          setError(getSafeUserErrorMessage(err));
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    },
    [cancelInFlight, user?.uid, user?.isLiveAuth],
  );

  const openTransferExplanation = useCallback(
    async (proposal: TransferProposal) => {
      cancelInFlight();
      const controller = new AbortController();
      abortRef.current = controller;

      setTitle(
        `Transfer ${proposal.medicineAlias} · ${proposal.fromFacilityName} to ${proposal.toFacilityName}`,
      );
      setIsOpen(true);
      setIsLoading(true);
      setError(null);
      setExplanation(null);

      try {
        const result = await explainTransferProposal(proposal, {
          userKey: user?.uid,
          isLiveAuth: user?.isLiveAuth,
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setExplanation(result);
        }
      } catch (err: unknown) {
        if (!controller.signal.aborted) {
          setError(getSafeUserErrorMessage(err));
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    },
    [cancelInFlight, user?.uid, user?.isLiveAuth],
  );

  const closeDrawer = useCallback(() => {
    cancelInFlight();
    setIsOpen(false);
  }, [cancelInFlight]);

  return {
    explanation,
    title,
    isOpen,
    isLoading,
    error,
    openAlertExplanation,
    openTransferExplanation,
    closeDrawer,
  };
}

/**
 * Manage on-demand Daily Supply Briefing generation with AbortController cleanup.
 */
export function useDailyBriefing() {
  const { user } = useAuth();
  const [briefing, setBriefing] = useState<AIExplanation | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const loadBriefing = useCallback(
    async (params: {
      referenceDate: string;
      alerts: readonly RiskAlert[];
      pendingTransfers: readonly TransferProposal[];
      totalExpiryUnits: number;
      totalExpiryValueUsd: number;
      pendingPoCount: number;
      pendingPoValueUsd: number;
    }) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsLoading(true);
      setError(null);
      try {
        const res = await generateDailyBriefing({
          ...params,
          userKey: user?.uid,
          isLiveAuth: user?.isLiveAuth,
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setBriefing(res);
        }
      } catch (err: unknown) {
        if (!controller.signal.aborted) {
          setError(getSafeUserErrorMessage(err));
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    },
    [user?.uid, user?.isLiveAuth],
  );

  return { briefing, isLoading, error, loadBriefing };
}

/**
 * Manage natural-language "Ask MediFlow" queries grounded in domain summaries.
 */
export function useAskMediFlow() {
  const { user } = useAuth();
  const [answer, setAnswer] = useState<AIExplanation | null>(null);
  const [lastQuestion, setLastQuestion] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const submitQuestion = useCallback(
    async (question: string, contexts: readonly CompactMedicineContext[]) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsLoading(true);
      setError(null);
      try {
        const result = await askMediFlow(question, contexts, {
          userKey: user?.uid,
          isLiveAuth: user?.isLiveAuth,
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setLastQuestion(question.trim());
          setAnswer(result);
        }
      } catch (err: unknown) {
        if (!controller.signal.aborted) {
          setError(getSafeUserErrorMessage(err));
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    },
    [user?.uid, user?.isLiveAuth],
  );

  const clearAnswer = useCallback(() => {
    abortRef.current?.abort();
    setAnswer(null);
    setError(null);
    setLastQuestion('');
  }, []);

  return { answer, lastQuestion, isLoading, error, submitQuestion, clearAnswer };
}
