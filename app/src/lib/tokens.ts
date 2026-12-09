// Tokens players can pay with. On devnet each one is a test token that mirrors a real Solana token:
// its price, chart and liquidity come from the real token on CoinGecko.
// Rule for the list: deepest USDC/SOL pool >= $400k liquidity, so ±2% depth >= ~$2,000.
export type GameToken = {
  symbol: string;
  name: string;
  /** Real mainnet mint, used for CoinGecko prices. */
  mainnetMint: string;
  /** Deepest real USDC/SOL pool, used for CoinGecko charts and liquidity. */
  pool: string;
  decimals: number;
  color: string;
};

export const GAME_TOKENS: GameToken[] = [
  { symbol: "SOL", name: "Solana", mainnetMint: "So11111111111111111111111111111111111111112", pool: "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE", decimals: 9, color: "#9945FF" },
  { symbol: "JUP", name: "Jupiter", mainnetMint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", pool: "C8Gr6AUuq9hEdSYJzoEpNcdjpojPZwqG5MtQbeouNNwg", decimals: 6, color: "#22C55E" },
  { symbol: "WIF", name: "dogwifhat", mainnetMint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", pool: "EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKkirfPm5eyMx", decimals: 6, color: "#F59E0B" },
  { symbol: "PENGU", name: "Pudgy Penguins", mainnetMint: "2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv", pool: "FAqh648xeeaTqL7du49sztp9nfj5PjRQrfvaMccyd9cz", decimals: 6, color: "#38BDF8" },
  { symbol: "POPCAT", name: "POPCAT", mainnetMint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", pool: "FRhB8L7Y9Qq41qZXYLtC2nw8An1RJfLLxRF2x9RwLLMo", decimals: 9, color: "#F472B6" },
  { symbol: "TRUMP", name: "OFFICIAL TRUMP", mainnetMint: "6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN", pool: "3C5YE97HADPDxZehYq9Cis8AXr9aNyrUsczKzE1nDbW9", decimals: 6, color: "#EF4444" },
  { symbol: "RAY", name: "Raydium", mainnetMint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", pool: "6UmmUiYoBjSrhakAobJw8BvkmJtDVxaeBtbt7rxWo1mg", decimals: 6, color: "#6366F1" },
  { symbol: "FARTCOIN", name: "Fartcoin", mainnetMint: "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump", pool: "Bzc9NZfMqkXR6fz1DBph7BDf9BroyEf6pnzESP7v5iiw", decimals: 6, color: "#A3E635" },
];

export const MIN_LIQUIDITY_USD = 400_000;
export const MIN_DEPTH_2PCT_USD = 2_000;

export const bySymbol = (s: string) => GAME_TOKENS.find((t) => t.symbol === s);
