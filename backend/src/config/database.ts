import { supabase } from "./supabase";

export async function checkDatabaseConnection(): Promise<boolean> {

    const { error } = await supabase
        .from("evaluations")
        .select("id")
        .limit(1);

    if (error) {
        console.error("Database connection failed:", error.message);
        return false;
    }

    console.log("AgentGuard database connected successfully.");

    return true;
}