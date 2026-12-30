import { Refused } from "@stackwatch/contract/input";
import type { z } from "zod";

export class ServerError extends Error {
  readonly status: number;
  /** What is wrong with the values that were sent, by their names. */
  readonly fields: Refused["fields"];
  constructor(status: number, refused?: Partial<Refused>) {
    super(refused?.error ?? `The server answered ${status}`);
    this.status = status;
    this.fields = refused?.fields ?? {};
  }
}

async function errorOf(response: Response): Promise<ServerError> {
  // 502: a source did not answer, and the message says which. Of the rest there is nothing to tell.
  if (response.status >= 500 && response.status !== 502) return new ServerError(response.status);
  const refused = Refused.partial({ fields: true }).safeParse(
    await response.json().catch(() => null),
  );
  return new ServerError(response.status, refused.data);
}

/** Everything the dashboard asks the server goes through here. An error's text is for the user. */
async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`/api/${path}`, init);
  if (!response.ok) throw await errorOf(response);
  return response;
}

/**
 * The answer is checked with the same schema the Worker is typed by. `params` go into the address,
 * without those that are undefined.
 */
export async function get<T>(
  path: string,
  shape: z.ZodType<T>,
  params: Record<string, string | undefined> = {},
): Promise<T> {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params))
    if (value !== undefined) query.set(name, value);
  return read(await request(query.size > 0 ? `${path}?${query}` : path), shape);
}

/** For what does something and says how it went. */
export const post = async <T>(path: string, shape: z.ZodType<T>): Promise<T> =>
  read(await request(path, { method: "POST" }), shape);

async function read<T>(response: Response, shape: z.ZodType<T>): Promise<T> {
  const data = shape.safeParse(await response.json());
  if (!data.success)
    throw new Error("The server's answer has another shape", { cause: data.error });
  return data.data;
}

/** For what has no answer but that it is done. A `body` goes as JSON. */
export async function send(
  method: "POST" | "PUT" | "DELETE",
  path: string,
  body?: object,
): Promise<void> {
  await request(path, {
    method,
    ...(body && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
}
