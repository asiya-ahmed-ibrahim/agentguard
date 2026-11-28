
import { checkDatabaseConnection } from "../src/config/database";
import "dotenv/config";
import {
    saveEvaluation,
    getEvaluations,
    getEvaluationById
} from "../src/repositories/evaluationHistoryRepository";

import {
    getPolicies,
    updatePolicies
} from "../src/repositories/policy.repository";

async function testSupabase() {

    console.log("\n===== AGENTGUARD DATABASE TEST =====\n");

    // 1. Connection test

    const connected = await checkDatabaseConnection();

    if (!connected) {
        throw new Error("Supabase connection failed");
    }

    console.log("1. Connection test: PASSED");


    // 2. Test all three decisions

    const decisions = ["ALLOW", "REVIEW", "BLOCK"] as const;

    for (const decision of decisions) {

        const evaluation = await saveEvaluation({
            decision,
            intent_match: decision === "ALLOW",
            intent_status: decision === "ALLOW" ? "MATCH" : decision === "BLOCK" ? "MISMATCH" : "UNCERTAIN",

            user_intent: {
                test_data: true,
                recipient: "TestRecipient",
                amount_sol: 0.1
            },

            transaction_inspection: {
                test_data: true,
                transaction_type: "SOL_TRANSFER",
                network: "DEVNET"
            },

            reasons: [`TEST_DATA: ${decision} evaluation`],

            simulation_attempted: true,

            simulation_success: decision === "ALLOW"
        });

        console.log(`Saved ${decision}:`, evaluation.id);

        const retrieved = await getEvaluationById(evaluation.id);

        if (!retrieved || retrieved.decision !== decision) {
            throw new Error(`${decision} retrieval test failed`);
        }

        console.log(`${decision} retrieval: PASSED`);
    }


    // 3. History test

    const history = await getEvaluations(10);

    console.log("History records:", history.length);


    // 4. Policy test

    const originalPolicy = await getPolicies();

    console.log("Original policy:", originalPolicy);


    // 5. Policy update test

    const updatedPolicy = await updatePolicies({
        max_transfer_sol: originalPolicy.max_transfer_sol + 0.01
    });

    console.log("Updated policy:", updatedPolicy);

    // Restore the original test setting

    await updatePolicies({
        max_transfer_sol: originalPolicy.max_transfer_sol
    });


    console.log("\n===== ALL DATABASE TESTS PASSED =====");
}

testSupabase().catch((error) => {
    console.error("\nDATABASE TEST FAILED:", error.message);
    process.exitCode = 1;
});
