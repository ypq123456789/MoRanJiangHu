export type OpeningStageId = 'polish' | 'variable' | 'world' | 'planning' | 'map';

export type OpeningFailureDecision = 'retry' | 'reroll' | 'skip';

type OpeningFailureDetails = {
    stageId: OpeningStageId;
    stageLabel: string;
    errorText: string;
    manualAttempt: number;
};

type OpeningFailureKind =
    | { kind: 'stage'; canReroll: false }
    | { kind: 'variable-repair'; canReroll: true };

export type OpeningFailureRequest = OpeningFailureDetails & OpeningFailureKind & {
    signal: AbortSignal;
};

/** Only presentation data crosses into the UI; cancellation and resolvers stay in the hook. */
export type OpeningFailureDisplay = Readonly<OpeningFailureDetails & OpeningFailureKind & {
    requestId: number;
}>;
