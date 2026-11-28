import { Connection, clusterApiUrl } from "@solana/web3.js";

// Devnet only. Deliberately hardcoded: no env var, no parameter.
export const DEVNET_RPC_URL = clusterApiUrl("devnet");

let connection: Connection | null = null;

export function getDevnetConnection(): Connection {
  if (!connection) {
    connection = new Connection(DEVNET_RPC_URL, "confirmed");
  }
  return connection;
}