import { supabase } from "../config/supabase";

import type { PolicyUpdate, SecurityPolicy } from "../types/database.types";

function normalizePolicy(row: SecurityPolicy): SecurityPolicy {
  return {
    ...row,
    max_transfer_sol: Number(row.max_transfer_sol),
  };
}

/** Fetch the current security policy from `public.policies`. */
export async function getPolicies(): Promise<SecurityPolicy> {
  const { data, error } = await supabase
    .from("policies")
    .select("id, max_transfer_sol, require_simulation, review_unsupported_transactions, updated_at")
    .order("updated_at", { ascending: false })
    .limit(1)
    .single();

  if (error || !data) {
    throw new Error(`Failed to load policy: ${error?.message ?? "No policy record found"}`);
  }

  return normalizePolicy(data as SecurityPolicy);
}

/** Validate and update fields on the current security policy row. */
export async function updatePolicies(updates: PolicyUpdate): Promise<SecurityPolicy> {
  const payload: PolicyUpdate & { updated_at: string } = {
    updated_at: new Date().toISOString(),
  };

  if (updates.max_transfer_sol !== undefined) {
    if (
      typeof updates.max_transfer_sol !== "number" ||
      !Number.isFinite(updates.max_transfer_sol) ||
      updates.max_transfer_sol <= 0
    ) {
      throw new Error("max_transfer_sol must be a positive finite number");
    }
    payload.max_transfer_sol = updates.max_transfer_sol;
  }

  if (updates.require_simulation !== undefined) {
    if (typeof updates.require_simulation !== "boolean") {
      throw new Error("require_simulation must be a boolean");
    }
    payload.require_simulation = updates.require_simulation;
  }

  if (updates.review_unsupported_transactions !== undefined) {
    if (typeof updates.review_unsupported_transactions !== "boolean") {
      throw new Error("review_unsupported_transactions must be a boolean");
    }
    payload.review_unsupported_transactions = updates.review_unsupported_transactions;
  }

  if (Object.keys(payload).length === 1) {
    throw new Error("At least one policy field must be provided to update");
  }

  const current = await getPolicies();

  const { data, error } = await supabase
    .from("policies")
    .update(payload)
    .eq("id", current.id)
    .select("id, max_transfer_sol, require_simulation, review_unsupported_transactions, updated_at")
    .single();

  if (error || !data) {
    throw new Error(`Failed to update policy: ${error?.message ?? "No policy record returned"}`);
  }

  return normalizePolicy(data as SecurityPolicy);
}
