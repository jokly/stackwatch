type ChainRecord = {
  /** As a person reads it: `Base`. */
  name: string;
  /** The chain's own coin, by the name it has on an exchange: `ETH`. */
  coin: string;
  /** With no slash at the end: `/tx/<hash>` and `/address/<contract>` are added to it. */
  explorer: string;
  /**
   * What a contract is called, checked on the chain, the address in lower case: the `STABLES`, and
   * the own coin of another chain where it is the real one.
   */
  contracts: Record<string, string>;
};

/**
 * The chains wallets are read on, each by its name on DefiLlama. The ID is kept with the transfers
 * found there and the parts of the positions: a record is never renamed or deleted.
 */
const chains = {
  ethereum: {
    name: "Ethereum",
    coin: "ETH",
    explorer: "https://etherscan.io",
    // December 2026.
    contracts: {
      "0xdac17f958d2ee523a2206206994597c13d831ec7": "USDT",
      "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": "USDC",
      "0x6c3ea9036406852006290770bedfcaba0e23a0e8": "PYUSD",
      "0x8292bb45bf1ee4d140127049757c2e0ff06317ed": "RLUSD",
      "0x07041776f5007aca2a54844f50503a18a72a8b68": "USAT",
      "0x8d0d000ee44948fc98c9b98a4fa4921476f08b0d": "USD1",
      "0x4c9edd5852cd905f086c759e8383e09bff1e68b3": "USDE",
      "0xe343167631d89b6ffc58b88d6b7fb0228795491d": "USDG",
      "0xdc035d45d973e3ec169d2276ddab16f1e407384f": "USDS",
      "0xc139190f447e929f090edeb554d95abb8b18ac1c": "USDTB",
      "0xc08e7e23c235073c6807c2efe7021304cb7c2815": "XUSD",
      "0xa3931d71877c0e7a3148cb7eb4463524fec27fbd": "sUSDS",
      "0x6b175474e89094c44da98b954eedeac495271d0f": "DAI",
      "0x40d16fc0246ad3160ccc09b8d0d3a2cd28ae6c2f": "GHO",
    },
  },
  base: {
    name: "Base",
    coin: "ETH",
    explorer: "https://basescan.org",
    // December 2026.
    contracts: {
      "0xfde4c96c8593536e31f229ea8f37b2ada2699bb2": "USDT",
      "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913": "USDC",
      "0x5d3a1ff2b6bab83b63cd9ad0787074081a52ef34": "USDE",
      "0x820c137fa70c8691f0e44dc420a5e53c168921dc": "USDS",
      "0x5875eee11cf8398102fdad704c9e96607675467a": "sUSDS",
      "0x50c5725949a6f0c72e6c4a641f24049a917db0cb": "DAI",
      "0x6bb7a212910682dcfdbd5bcbb3e28fb4e8da10ee": "GHO",
    },
  },
} satisfies Record<string, ChainRecord>;

export type Chain = keyof typeof chains;
export const CHAINS: Record<Chain, ChainRecord> = chains;
