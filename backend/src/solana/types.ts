export interface TransactionInspection {
  supported: boolean;
  transactionType: string;
  sender: string | null;
  recipient: string | null;
  asset: string | null;
  amountSol: number | null;
  programIds: string[];
  simulation: {
    attempted: boolean;
    success: boolean | null;
    error: string | null;
    logs: string[];
  };
  warnings: string[];
}

export const TX_TYPE = {
  SOL_TRANSFER: "SOL_TRANSFER",
  UNSUPPORTED: "UNSUPPORTED",
  INVALID: "INVALID",
} as const;