import {
  buildFallbackAlertExplanation,
  buildFallbackAskAnswer,
  buildFallbackDailyBriefing,
  buildFallbackTransferExplanation,
} from '../domain';
import type {
  AIExplanation,
  AIExplanationPayload,
  CompactMedicineContext,
  RiskAlert,
  TransferProposal,
} from '../types';
import { AIExplanationPayloadSchema, AskQuestionSchema } from '../types';
import {
  AI_DAILY_USER_CAP,
  AI_MAX_RETRIES,
  AI_MIN_INTERVAL_MS,
  AI_RETRY_BASE_DELAY_MS,
  AI_TIMEOUT_MS,
  LOCAL_STORAGE_AI_USAGE_KEY,
} from '../utils/constants';
import { AppError, AppErrorCode } from '../utils/errors';
import { computeCacheKey } from '../utils/hash';
import { sanitizePlainText } from '../utils/sanitize';
import {
  getCachedAIExplanation,
  incrementDailyAIUsage,
  saveCachedAIExplanation,
} from './dbService';

/** Injectable dependencies enabling clean deterministic unit testing without global pollution. */
export interface AIServiceDeps {
  fetchFn?: typeof fetch;
  getCacheFn?: (key: string) => Promise<AIExplanation | null>;
  saveCacheFn?: (key: string, payload: AIExplanationPayload) => Promise<void>;
  incrementUsageFn?: (dateKey: string) => Promise<number>;
  sleepFn?: (ms: number) => Promise<void>;
  nowFn?: () => number;
  timeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  minIntervalMs?: number;
  dailyCap?: number;
  bypassThrottle?: boolean;
}

const memoryCache = new Map<string, AIExplanation>();
let lastLiveCallTimestamp = 0;

/** Clear the in-memory AI cache (primarily used by tests and user resets). */
export function clearAIMemoryCache(): void {
  memoryCache.clear();
  lastLiveCallTimestamp = 0;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Read and update client-side daily usage counter (for unauthenticated sandbox caps). */
function getLocalDailyUsage(dateKey: string): number {
  if (typeof window === 'undefined' || !window.localStorage) {
    return 0;
  }
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_AI_USAGE_KEY);
    if (!raw) {
      return 0;
    }
    const parsed = JSON.parse(raw) as { dateKey?: string; count?: number };
    return parsed.dateKey === dateKey && typeof parsed.count === 'number' ? parsed.count : 0;
  } catch {
    return 0;
  }
}

function setLocalDailyUsage(dateKey: string, count: number): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(
      LOCAL_STORAGE_AI_USAGE_KEY,
      JSON.stringify({ dateKey, count }),
    );
  } catch {
    // Ignore storage quota errors safely.
  }
}

/**
 * Execute a single POST request to `/api/ai/explain` with an AbortController timeout
 * linked to any caller-provided abort signal.
 */
async function postExplanationOnce(
  body: Record<string, unknown>,
  timeoutMs: number,
  fetchFn: typeof fetch,
  externalSignal?: AbortSignal,
): Promise<AIExplanationPayload> {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      throw new AppError({
        code: AppErrorCode.TIMEOUT,
        message: 'Request cancelled.',
        retryable: false,
      });
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchFn('/api/ai/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      let errorText = `AI endpoint failed (${response.status}).`;
      let errorCode = AppErrorCode.AI_UNAVAILABLE;
      try {
        const errJson = (await response.json()) as { error?: string; code?: string };
        if (typeof errJson.error === 'string' && errJson.error.length > 0) {
          errorText = errJson.error;
        }
        if (errJson.code === 'RATE_LIMITED' || response.status === 429) {
          errorCode = AppErrorCode.RATE_LIMITED;
        } else if (errJson.code === 'TIMEOUT' || response.status === 504) {
          errorCode = AppErrorCode.TIMEOUT;
        } else if (errJson.code === 'AI_SCHEMA_INVALID') {
          errorCode = AppErrorCode.AI_SCHEMA_INVALID;
        } else if (response.status === 400 || response.status === 413) {
          errorCode = AppErrorCode.VALIDATION_ERROR;
        }
      } catch {
        // Keep status message
      }
      const retryable = response.status >= 500 || response.status === 408;
      throw new AppError({
        code: errorCode,
        message: errorText,
        userMessage: errorText,
        retryable,
        statusCode: response.status,
      });
    }

    let json: unknown;
    try {
      json = await response.json();
    } catch {
      throw new AppError({
        code: AppErrorCode.AI_SCHEMA_INVALID,
        message: 'Malformed JSON received from AI endpoint.',
        userMessage: 'AI returned unreadable JSON; displaying verified rule-based explanation.',
        retryable: true,
        statusCode: 502,
      });
    }

    const envelope = json as { data?: unknown };
    const validated = AIExplanationPayloadSchema.safeParse(envelope.data ?? json);
    if (!validated.success) {
      throw new AppError({
        code: AppErrorCode.AI_SCHEMA_INVALID,
        message: 'AI response failed Zod schema validation.',
        userMessage: 'AI response did not match the expected schema; displaying verified fallback.',
        retryable: true,
        statusCode: 502,
      });
    }

    return validated.data;
  } catch (error: unknown) {
    if (error instanceof AppError) {
      throw error;
    }
    if (error instanceof Error && error.name === 'AbortError') {
      const userCancelled = Boolean(externalSignal?.aborted);
      throw new AppError({
        code: AppErrorCode.TIMEOUT,
        message: userCancelled ? 'Request cancelled.' : `AI request timed out after ${timeoutMs}ms.`,
        userMessage: userCancelled
          ? 'Request cancelled.'
          : 'Gemini timed out; showing deterministic rule-based explanation.',
        retryable: !userCancelled,
        statusCode: 408,
        cause: error,
      });
    }
    throw new AppError({
      code: AppErrorCode.NETWORK_ERROR,
      message: error instanceof Error ? error.message : 'Network error calling AI service.',
      userMessage: 'Network error reaching AI service; showing deterministic fallback.',
      retryable: true,
      statusCode: 503,
      cause: error,
    });
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

/**
 * Core orchestrator for all Gemini AI Decision Intelligence requests.
 * Implements:
 * 1. Deterministic hash lookup in memory cache and Firestore `/aiCache/{hash}`.
 * 2. Client throttle (`AI_MIN_INTERVAL_MS`) and per-user daily cap (`AI_DAILY_USER_CAP`).
 * 3. Retry with exponential backoff (up to `AI_MAX_RETRIES`) and 20s timeout.
 * 4. Strict Zod schema validation before accepting any Gemini output.
 * 5. Deterministic rule-based fallback so the UI is never blank and provenance is explicit.
 */
async function executeWithCacheAndFallback(options: {
  mode: 'alert' | 'transfer' | 'briefing' | 'ask';
  cacheKey: string;
  context: Record<string, unknown>;
  question?: string;
  userKey?: string;
  isLiveAuth?: boolean;
  signal?: AbortSignal;
  buildFallback: () => AIExplanationPayload;
  deps?: AIServiceDeps;
}): Promise<AIExplanation> {
  const { mode, cacheKey, context, question, userKey, isLiveAuth, signal, buildFallback, deps } =
    options;
  const fetchFn = deps?.fetchFn ?? globalThis.fetch;
  const getCacheFn = deps?.getCacheFn ?? getCachedAIExplanation;
  const saveCacheFn = deps?.saveCacheFn ?? saveCachedAIExplanation;
  const incrementUsageFn = deps?.incrementUsageFn ?? incrementDailyAIUsage;
  const sleepFn = deps?.sleepFn ?? defaultSleep;
  const nowFn = deps?.nowFn ?? Date.now;
  const timeoutMs = deps?.timeoutMs ?? AI_TIMEOUT_MS;
  const maxRetries = Math.max(1, deps?.maxRetries ?? AI_MAX_RETRIES);
  const baseDelayMs = deps?.baseDelayMs ?? AI_RETRY_BASE_DELAY_MS;
  const minIntervalMs = deps?.minIntervalMs ?? AI_MIN_INTERVAL_MS;
  const dailyCap = deps?.dailyCap ?? AI_DAILY_USER_CAP;

  // 1. In-memory cache hit
  const memHit = memoryCache.get(cacheKey);
  if (memHit && memHit.source !== 'fallback') {
    return { ...memHit, source: 'cache' };
  }

  // 2. Firestore hash cache hit (only when authenticated or custom mock provided)
  if (isLiveAuth || deps?.getCacheFn) {
    const remoteHit = await getCacheFn(cacheKey);
    if (remoteHit) {
      memoryCache.set(cacheKey, remoteHit);
      return remoteHit;
    }
  }

  // 3. Enforce per-session throttle & daily usage cap
  const now = nowFn();
  const dateKey = new Date(now).toISOString().slice(0, 10);

  if (!deps?.bypassThrottle && lastLiveCallTimestamp > 0) {
    const elapsed = now - lastLiveCallTimestamp;
    if (elapsed < minIntervalMs) {
      await sleepFn(minIntervalMs - elapsed);
    }
  }

  const localCount = getLocalDailyUsage(dateKey);
  if (localCount >= dailyCap) {
    return {
      ...buildFallback(),
      cacheKey,
      source: 'fallback',
      generatedAtIso: new Date(nowFn()).toISOString(),
      fallbackReason: `Daily AI limit (${dailyCap} live calls) reached. Showing verified deterministic analysis.`,
    };
  }

  if (isLiveAuth || deps?.incrementUsageFn) {
    try {
      await incrementUsageFn(dateKey);
    } catch (error) {
      const reason =
        error instanceof AppError
          ? error.userMessage
          : 'Daily AI limit reached. Showing deterministic analysis.';
      return {
        ...buildFallback(),
        cacheKey,
        source: 'fallback',
        generatedAtIso: new Date(nowFn()).toISOString(),
        fallbackReason: reason,
      };
    }
  }

  // 4. Retry loop with exponential backoff
  lastLiveCallTimestamp = nowFn();
  let lastError: AppError | null = null;

  for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
    if (signal?.aborted) {
      throw new AppError({
        code: AppErrorCode.TIMEOUT,
        message: 'AI explanation cancelled.',
      });
    }
    try {
      const payload = await postExplanationOnce(
        {
          mode,
          context,
          ...(question ? { question } : {}),
          ...(userKey ? { userKey } : {}),
        },
        timeoutMs,
        fetchFn,
        signal,
      );

      setLocalDailyUsage(dateKey, localCount + 1);
      const result: AIExplanation = {
        ...payload,
        cacheKey,
        source: 'gemini',
        generatedAtIso: new Date(nowFn()).toISOString(),
      };
      memoryCache.set(cacheKey, result);
      if (isLiveAuth || deps?.saveCacheFn) {
        await saveCacheFn(cacheKey, payload);
      }
      return result;
    } catch (error: unknown) {
      if (signal?.aborted) {
        throw error;
      }
      lastError =
        error instanceof AppError
          ? error
          : new AppError({
              code: AppErrorCode.AI_UNAVAILABLE,
              message: 'Live AI explanation unavailable.',
              retryable: true,
            });
      if (!lastError.retryable || attempt === maxRetries) {
        break;
      }
      const backoff = baseDelayMs * Math.pow(2, attempt - 1);
      await sleepFn(backoff);
    }
  }

  // 5. Explicit deterministic rule-based fallback (never blank, clearly labeled)
  return {
    ...buildFallback(),
    cacheKey,
    source: 'fallback',
    generatedAtIso: new Date(nowFn()).toISOString(),
    fallbackReason:
      lastError?.userMessage ??
      'Live Gemini service is currently unavailable. Showing deterministic domain explanation.',
  };
}

/**
 * Explain a specific stockout or expiry risk alert using strictly summarized domain metrics.
 *
 * @param alert Selected {@link RiskAlert}.
 * @param context Compact cross-facility summary for the alert's medicine.
 * @param options Auth, abort signal, and optional test dependency overrides.
 * @returns Structured, Zod-validated {@link AIExplanation}.
 */
export async function explainRiskAlert(
  alert: RiskAlert,
  context: CompactMedicineContext,
  options: {
    userKey?: string;
    isLiveAuth?: boolean;
    signal?: AbortSignal;
    deps?: AIServiceDeps;
  } = {},
): Promise<AIExplanation> {
  const payloadContext = {
    focusAlert: {
      facility: `${alert.facilityName} (${alert.facilityCode})`,
      medicine: `${alert.medicineAlias} — ${alert.medicineName}`,
      riskLevel: alert.riskLevel,
      currentStock: alert.currentStock,
      avgDailyDemand: alert.averageDailyDemand,
      daysUntilStockout: Number.isFinite(alert.daysUntilStockout) ? alert.daysUntilStockout : null,
      projectedStockoutDate: alert.projectedStockoutDate,
      trend: alert.trend,
      unitsAtExpiryRisk: alert.unitsAtExpiryRisk,
      nearestExpiryDate: alert.nearestExpiryDate,
    },
    networkContext: context,
  };
  const cacheKey = computeCacheKey(payloadContext, 'alert');

  return executeWithCacheAndFallback({
    mode: 'alert',
    cacheKey,
    context: payloadContext,
    userKey: options.userKey,
    isLiveAuth: options.isLiveAuth,
    signal: options.signal,
    buildFallback: () => buildFallbackAlertExplanation(alert, context),
    deps: options.deps,
  });
}

/**
 * Explain a specific cross-facility transfer proposal and its safety buffer verification.
 *
 * @param proposal Candidate {@link TransferProposal}.
 * @param options Auth, abort signal, and optional test dependency overrides.
 * @returns Structured, Zod-validated {@link AIExplanation}.
 */
export async function explainTransferProposal(
  proposal: TransferProposal,
  options: {
    userKey?: string;
    isLiveAuth?: boolean;
    signal?: AbortSignal;
    deps?: AIServiceDeps;
  } = {},
): Promise<AIExplanation> {
  const payloadContext = {
    proposal: {
      id: proposal.id,
      medicine: `${proposal.medicineAlias} — ${proposal.medicineName}`,
      unit: proposal.unit,
      from: proposal.fromFacilityName,
      to: proposal.toFacilityName,
      quantity: proposal.quantity,
      transitHours: proposal.transitHours,
      distanceKm: proposal.distanceKm,
      estimatedCostUsd: proposal.estimatedCostUsd,
      recipientDaysBefore: proposal.recipientDaysBefore,
      recipientDaysAfter: proposal.recipientDaysAfter,
      donorStockBefore: proposal.donorStockBefore,
      donorStockAfter: proposal.donorStockAfter,
      donorSafetyBufferUnits: proposal.donorSafetyBufferUnits,
      expiryUnitsSaved: proposal.expiryUnitsSaved,
      status: proposal.status,
      batches: proposal.batches.map((b) => ({
        batchNumber: b.batchNumber,
        quantity: b.quantity,
        expiryDate: b.expiryDate,
        daysRemainingOnArrival: b.daysRemainingOnArrival,
      })),
    },
  };
  const cacheKey = computeCacheKey(payloadContext, 'trf');

  return executeWithCacheAndFallback({
    mode: 'transfer',
    cacheKey,
    context: payloadContext,
    userKey: options.userKey,
    isLiveAuth: options.isLiveAuth,
    signal: options.signal,
    buildFallback: () => buildFallbackTransferExplanation(proposal),
    deps: options.deps,
  });
}

/**
 * Generate the executive Daily Supply Briefing from compact network KPIs and top alerts.
 *
 * @param params Summarized network snapshot.
 * @returns Structured, Zod-validated {@link AIExplanation}.
 */
export async function generateDailyBriefing(params: {
  referenceDate: string;
  alerts: readonly RiskAlert[];
  pendingTransfers: readonly TransferProposal[];
  totalExpiryUnits: number;
  totalExpiryValueUsd: number;
  pendingPoCount: number;
  pendingPoValueUsd: number;
  userKey?: string;
  isLiveAuth?: boolean;
  signal?: AbortSignal;
  deps?: AIServiceDeps;
}): Promise<AIExplanation> {
  const {
    referenceDate,
    alerts,
    pendingTransfers,
    totalExpiryUnits,
    totalExpiryValueUsd,
    pendingPoCount,
    pendingPoValueUsd,
  } = params;

  const topRisks = alerts
    .filter((a) => a.riskLevel === 'critical' || a.riskLevel === 'high')
    .slice(0, 8)
    .map((a) => ({
      med: a.medicineAlias,
      name: a.medicineName,
      fac: `${a.facilityCode} (${a.facilityName})`,
      stock: a.currentStock,
      daily: a.averageDailyDemand,
      daysLeft: Number.isFinite(a.daysUntilStockout) ? a.daysUntilStockout : null,
      risk: a.riskLevel,
      expiryRiskUnits: a.unitsAtExpiryRisk,
    }));

  const payloadContext = {
    referenceDate,
    counts: {
      criticalAlerts: alerts.filter((a) => a.riskLevel === 'critical').length,
      highAlerts: alerts.filter((a) => a.riskLevel === 'high').length,
      pendingTransfers: pendingTransfers.length,
      totalExpiryUnits: Math.round(totalExpiryUnits),
      totalExpiryValueUsd: Math.round(totalExpiryValueUsd),
      pendingPoCount,
      pendingPoValueUsd: Math.round(pendingPoValueUsd),
    },
    topRisks,
    topPendingTransfers: pendingTransfers.slice(0, 5).map((t) => ({
      id: t.id,
      med: t.medicineAlias,
      from: t.fromFacilityName,
      to: t.toFacilityName,
      qty: t.quantity,
      transitHours: t.transitHours,
      expiryUnitsSaved: t.expiryUnitsSaved,
      daysBefore: t.recipientDaysBefore,
      daysAfter: t.recipientDaysAfter,
    })),
  };

  const cacheKey = computeCacheKey(payloadContext, 'brief');

  return executeWithCacheAndFallback({
    mode: 'briefing',
    cacheKey,
    context: payloadContext,
    userKey: params.userKey,
    isLiveAuth: params.isLiveAuth,
    signal: params.signal,
    buildFallback: () =>
      buildFallbackDailyBriefing(alerts, pendingTransfers, totalExpiryUnits, pendingPoCount),
    deps: params.deps,
  });
}

/**
 * Answer a natural-language "Ask MediFlow" query strictly from pre-computed domain data.
 * Validates question length via Zod and sanitizes before sending to the server-side proxy
 * where prompt-injection delimiters are applied.
 *
 * @param rawQuestion Free-text question entered by the user.
 * @param contexts Compact cross-facility summaries for all medicines.
 * @param options Auth, abort signal, and optional test dependency overrides.
 * @returns Structured, Zod-validated {@link AIExplanation}.
 */
export async function askMediFlow(
  rawQuestion: string,
  contexts: readonly CompactMedicineContext[],
  options: {
    userKey?: string;
    isLiveAuth?: boolean;
    signal?: AbortSignal;
    deps?: AIServiceDeps;
  } = {},
): Promise<AIExplanation> {
  const cleaned = sanitizePlainText(rawQuestion, 300);
  const parsed = AskQuestionSchema.safeParse(cleaned);
  if (!parsed.success) {
    throw new AppError({
      code: AppErrorCode.VALIDATION_ERROR,
      message: parsed.error.issues[0]?.message ?? 'Invalid question.',
      userMessage: parsed.error.issues[0]?.message ?? 'Please enter a valid question (3–300 chars).',
      statusCode: 400,
    });
  }

  const question = parsed.data;
  const payloadContext = {
    simulatedDataOnly: true,
    medicines: contexts,
  };
  const cacheKey = computeCacheKey({ q: question.toLowerCase(), ctx: payloadContext }, 'ask');

  return executeWithCacheAndFallback({
    mode: 'ask',
    cacheKey,
    context: payloadContext,
    question,
    userKey: options.userKey,
    isLiveAuth: options.isLiveAuth,
    signal: options.signal,
    buildFallback: () => buildFallbackAskAnswer(question, contexts),
    deps: options.deps,
  });
}
