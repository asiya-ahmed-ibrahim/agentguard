
export type Decision = "ALLOW" | "REVIEW" | "BLOCK";

export type IntentStatus = 'MATCH' | 'MISMATCH' | 'UNCERTAIN';

export type Json =
    | string
    | number
    | boolean
    | null
    | { [key: string]: Json | undefined }
    | Json[];

export interface Evaluation {
    id: string;
    created_at: string;

    decision: Decision;

    intent_match: boolean;

    intent_status: IntentStatus;

    user_intent: Json;

    transaction_inspection: Json;

    reasons: string[];

    simulation_attempted: boolean;

    simulation_success: boolean | null;
}

export interface EvaluationInput {
    decision: Decision;

    intent_match: boolean;

    user_intent: Json;

    transaction_inspection: Json;

    reasons: string[];

    simulation_attempted: boolean;

    intent_status: IntentStatus;

    simulation_success: boolean | null;
}

export interface SecurityPolicy {
    id: string;

    max_transfer_sol: number;

    require_simulation: boolean;

    review_unsupported_transactions: boolean;

    updated_at: string;
}

export interface PolicyUpdate {
    max_transfer_sol?: number;

    require_simulation?: boolean;

    review_unsupported_transactions?: boolean;
}
