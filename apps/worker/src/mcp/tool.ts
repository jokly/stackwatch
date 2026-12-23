import { Refusal } from "@stackwatch/core/common/refusal";
import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import type { z } from "zod";

type Tool<Asked> = {
  title: string;
  /** For the model: it knows nothing else about the tool. */
  description: string;
  input: z.ZodType<Asked>;
  /** The answer, as JSON: a `Decimal` in it becomes text with every digit. */
  run: (asked: Asked) => Promise<object>;
};

/** Of a Decimal a division left nothing of, `toJSON` keeps the minus; the API does not. */
const json = (answer: object) =>
  JSON.stringify(answer, (_, value: unknown) => (value === "-0" ? "0" : value));

const text = (value: string): CallToolResult => ({ content: [{ type: "text", text: value }] });

/** A tool that only reads: there are no others here. */
export function addTool<Asked>(
  server: McpServer,
  name: string,
  { title, description, input, run }: Tool<Asked>,
): void {
  server.registerTool(
    name,
    {
      title,
      description,
      inputSchema: input,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (asked: Asked) => {
      try {
        return text(json(await run(asked)));
      } catch (error) {
        if (error instanceof Refusal) return { ...text(error.message), isError: true };
        // The SDK would give the error's own text away.
        console.error(error);
        return { ...text("Something broke on the server"), isError: true };
      }
    },
  );
}
