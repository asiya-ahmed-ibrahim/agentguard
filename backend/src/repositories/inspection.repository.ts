
import { supabase } from "../config/database";

export async function saveInspection(
  agentId: string,
  userIntent: object,
  transactionSummary: object
) {
  const { data, error } = await supabase
    .from("inspections")
    .insert({
      agent_id: agentId,
      user_intent: userIntent,
      transaction_summary: transactionSummary,
      status: "PENDING"
    })
    .select()
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return data;
}

export async function getInspectionHistory(agentId: string) {
  const { data, error } = await supabase
    .from("inspections")
    .select("*, decisions(*)")
    .eq("agent_id", agentId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return data;
}
