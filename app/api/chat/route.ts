import { openrouter } from "@openrouter/ai-sdk-provider";
import { convertToModelMessages, streamText, type UIMessage } from "ai";

import { TEACHER_MODEL, TEACHER_SYSTEM_PROMPT } from "@/lib/teacher-prompt";

// Allow streaming responses up to 30 seconds.
export const maxDuration = 30;

export async function POST(req: Request) {
  const {
    messages,
    model = TEACHER_MODEL,
  }: {
    messages: UIMessage[];
    model?: string;
  } = await req.json();

  const result = streamText({
    model: openrouter(model),
    messages: await convertToModelMessages(messages),
    system: TEACHER_SYSTEM_PROMPT,
  });

  return result.toUIMessageStreamResponse();
}
