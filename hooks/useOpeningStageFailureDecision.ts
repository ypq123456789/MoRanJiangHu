import { useCallback, useEffect, useRef, useState } from 'react';
import type {
    OpeningFailureDecision,
    OpeningFailureDisplay,
    OpeningFailureRequest
} from '../models/openingStageFailure';

type PendingFailure = {
    display: OpeningFailureDisplay;
    signal: AbortSignal;
    onAbort: () => void;
    resolve: (decision: OpeningFailureDecision) => void;
    reject: (reason: Error) => void;
    settled: boolean;
};

// Shared across hook instances so a late click cannot match a newly mounted queue.
let nextRequestId = 0;

const abortError = () => new DOMException('开局失败决策请求已取消', 'AbortError');

export function useOpeningStageFailureDecision() {
    const [currentFailure, setCurrentFailure] = useState<OpeningFailureDisplay | null>(null);
    const queue = useRef<PendingFailure[]>([]);
    const mounted = useRef(false);

    const showHead = useCallback(() => {
        if (mounted.current) setCurrentFailure(queue.current[0]?.display ?? null);
    }, []);

    const finish = useCallback((entry: PendingFailure, decision?: OpeningFailureDecision) => {
        if (entry.settled) return;
        entry.settled = true;
        entry.signal.removeEventListener('abort', entry.onAbort);
        const index = queue.current.indexOf(entry);
        if (index !== -1) queue.current.splice(index, 1);
        if (decision === undefined) entry.reject(abortError());
        else entry.resolve(decision);
        showHead();
    }, [showHead]);

    useEffect(() => {
        // React StrictMode replays effects; each setup starts a live queue lifetime.
        mounted.current = true;
        showHead();
        return () => {
            mounted.current = false;
            for (const entry of [...queue.current]) finish(entry);
        };
    }, [finish, showHead]);

    const requestDecision = useCallback((request: OpeningFailureRequest): Promise<OpeningFailureDecision> => {
        if (!mounted.current || request.signal.aborted) return Promise.reject(abortError());
        return new Promise((resolve, reject) => {
            const { stageId, stageLabel, errorText, manualAttempt, channelName, modelName, kind, canReroll, signal } = request;
            const display = Object.freeze({
                stageId, stageLabel, errorText, manualAttempt, kind, canReroll,
                ...(channelName ? { channelName } : {}), ...(modelName ? { modelName } : {}),
                requestId: ++nextRequestId
            }) as OpeningFailureDisplay;
            const entry: PendingFailure = {
                display, signal, resolve, reject, settled: false,
                onAbort: () => finish(entry)
            };
            queue.current.push(entry);
            signal.addEventListener('abort', entry.onAbort, { once: true });
            // Also cover cancellation during listener registration.
            if (signal.aborted) finish(entry);
            else showHead();
        });
    }, [finish, showHead]);

    const resolveDecision = useCallback((requestId: number, decision: OpeningFailureDecision) => {
        if (!mounted.current) return;
        const entry = queue.current[0];
        if (!entry || entry.display.requestId !== requestId || entry.settled) return;
        if (entry.signal.aborted) { finish(entry); return; }
        const { stageId, kind, canReroll } = entry.display;
        const allowed = decision === 'retry' || decision === 'skip'
            || (decision === 'reroll' && stageId === 'variable' && kind === 'variable-repair' && canReroll);
        if (allowed) finish(entry, decision);
    }, [finish]);

    return { currentFailure, requestDecision, resolveDecision };
}

export default useOpeningStageFailureDecision;
