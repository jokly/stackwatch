import { ServerError } from "./client.ts";

/** What the server says is wrong with the values of a request, by their names. */
export const wrongFields = (error: unknown): Record<string, string> =>
  error instanceof ServerError ? error.fields : {};
