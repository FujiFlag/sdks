import type { FujiFlagClient } from "@fujiflag/js";
import { useFujiFlagContext } from "../provider";

/**
 * Hook to access the FujiFlag client instance directly
 */
export function useFujiFlag(): FujiFlagClient | null {
  const { client } = useFujiFlagContext();
  return client;
}
