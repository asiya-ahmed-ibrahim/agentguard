
import { supabase } from "../config/supabase";

import {
    Evaluation,
    EvaluationInput
} from "../types/database.types";

// ==========================================
// SAVE EVALUATION
// ==========================================

export async function saveEvaluation(
    evaluation: EvaluationInput
): Promise<Evaluation> {

    if (!["ALLOW", "REVIEW", "BLOCK"].includes(evaluation.decision)) {
        throw new Error("Invalid evaluation decision");
    }

    if (
        typeof evaluation.intent_match !== "boolean" ||
        !Array.isArray(evaluation.reasons) ||
        typeof evaluation.simulation_attempted !== "boolean" ||
        !(
            evaluation.simulation_success === null ||
            typeof evaluation.simulation_success === "boolean"
        )
    ) {
        throw new Error("Invalid evaluation data");
    }

    if (
        evaluation.simulation_success === true &&
        !evaluation.simulation_attempted
    ) {
        throw new Error("Simulation cannot succeed if it was not attempted");
    }

    const { data, error } = await supabase
        .from("evaluations")
        .insert({
            decision: evaluation.decision,
            intent_match: evaluation.intent_match,
            intent_status: evaluation.intent_status,
            user_intent: evaluation.user_intent,
            transaction_inspection: evaluation.transaction_inspection,
            reasons: evaluation.reasons,
            simulation_attempted: evaluation.simulation_attempted,
            simulation_success: evaluation.simulation_success
        })
        .select()
        .single();

    if (error) {
        throw new Error(
            `Failed to save evaluation: ${error.message}`
        );
    }

    return data as Evaluation;
}


// ==========================================
// GET EVALUATION HISTORY
// ==========================================

export async function getEvaluations(
    limit = 50
): Promise<Evaluation[]> {

    if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
        throw new Error("Limit must be between 1 and 500");
    }

    const { data, error } = await supabase
        .from("evaluations")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(limit);

    if (error) {
        throw new Error(
            `Failed to retrieve evaluations: ${error.message}`
        );
    }

    return (data ?? []) as Evaluation[];
}


// ==========================================
// GET EVALUATION BY ID
// ==========================================

export async function getEvaluationById(
    id: string
): Promise<Evaluation | null> {

    const uuidPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(id)) {
        throw new Error("Invalid evaluation UUID");
    }

    const { data, error } = await supabase
        .from("evaluations")
        .select("*")
        .eq("id", id)
        .maybeSingle();

    if (error) {
        throw new Error(
            `Failed to retrieve evaluation: ${error.message}`
        );
    }

    return data as Evaluation | null;
}
