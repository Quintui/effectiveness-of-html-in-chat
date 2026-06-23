import { openrouter } from "@openrouter/ai-sdk-provider";
import { convertToModelMessages, streamText, type UIMessage } from "ai";

import { MARKDOWN_MODEL, MARKDOWN_SYSTEM_PROMPT } from "@/lib/markdown-prompt";

// Allow streaming responses up to 30 seconds.
export const maxDuration = 30;

export async function POST(req: Request) {
  const {
    messages,
    model = MARKDOWN_MODEL,
  }: {
    messages: UIMessage[];
    model?: string;
  } = await req.json();

  const result = streamText({
    model: openrouter(model),
    messages: await convertToModelMessages(messages),
    system: MARKDOWN_SYSTEM_PROMPT,
  });

  return result.toUIMessageStreamResponse();
}
