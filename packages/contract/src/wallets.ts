import { z } from "zod";

/** `GET /api/wallets`: the addresses that are read with every snapshot, the oldest first. */
export const Wallets = z.object({
  /** Where they are read from, as a person reads it: `Zerion`. */
  source: z.string(),
  /** The chains they are read on, as a person reads them: `Base`. */
  chains: z.array(z.string()),
  /** What to set up before a wallet can be added or read. Null: nothing. */
  missing: z.string().nullable(),
  wallets: z.array(
    z.object({
      /** For the address of a request: `/api/wallets/<accountId>`. */
      accountId: z.string(),
      address: z.string(),
      name: z.string(),
    }),
  ),
});
export type Wallets = z.infer<typeof Wallets>;

/** 64 hex digits, or a dozen words and more. */
const SECRET = /^(0x)?[0-9a-f]{64}$|^(\S+\s+){11,}\S+$/i;

/** `POST /api/wallets`: 204, or 422 with `Refused`. It is in the numbers from the next snapshot on. */
export const NewWallet = z.object({
  address: z
    .string()
    .trim()
    .refine((text) => !SECRET.test(text), {
      error: "This looks like a private key or a seed phrase: never enter it. Enter the address",
      abort: true,
    })
    .regex(/^0x[0-9a-fA-F]{40}$/, "Enter an address: 0x and 40 characters from 0 to f"),
  /** Empty: the address shortened. */
  name: z.string().trim().max(40, "Use 40 characters at most"),
});
export type NewWallet = z.infer<typeof NewWallet>;

// `DELETE /api/wallets/<accountId>`: it is not read any more, its past snapshots stay. 204 or 404.
