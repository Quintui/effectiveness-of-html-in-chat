"use client";

import { useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { MessageSquareTextIcon } from "lucide-react";

import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageContent,
  MessageResponse,
} from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  type PromptInputMessage,
  PromptInputSubmit,
  PromptInputTextarea,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { getMessageText } from "@/lib/messages";

export default function MarkdownChatPage() {
  const [text, setText] = useState("");

  const { messages, sendMessage, status, stop } = useChat({
    transport: new DefaultChatTransport({ api: "/api/markdown-chat" }),
  });

  const handleSubmit = (message: PromptInputMessage) => {
    if (!message.text.trim()) {
      return;
    }

    sendMessage({ text: message.text });
    setText("");
  };

  return (
    <main className="mx-auto flex h-svh max-h-svh w-full max-w-3xl flex-col gap-4 overflow-hidden p-4">
      <Conversation className="min-h-0">
        <ConversationContent>
          {messages.length === 0 ? (
            <ConversationEmptyState
              description="Ask a question to get a markdown response."
              icon={<MessageSquareTextIcon className="size-12" />}
              title="Markdown agent"
            />
          ) : (
            messages.map((message) => {
              const content = getMessageText(message);

              return (
                <Message
                  className={message.role === "assistant" ? "max-w-full" : ""}
                  from={message.role}
                  key={message.id}
                >
                  <MessageContent
                    className={message.role === "assistant" ? "w-full" : ""}
                  >
                    {message.role === "assistant" ? (
                      <MessageResponse>{content}</MessageResponse>
                    ) : (
                      <p className="whitespace-pre-wrap">{content}</p>
                    )}
                  </MessageContent>
                </Message>
              );
            })
          )}
          {status === "submitted" && (
            <Message from="assistant">
              <MessageContent>
                <Shimmer>Thinking...</Shimmer>
              </MessageContent>
            </Message>
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      <PromptInput className="shrink-0" onSubmit={handleSubmit}>
        <PromptInputBody>
          <PromptInputTextarea
            onChange={(event) => setText(event.target.value)}
            placeholder="Ask for a markdown explanation..."
            value={text}
          />
        </PromptInputBody>
        <PromptInputFooter>
          <PromptInputSubmit onStop={stop} status={status} />
        </PromptInputFooter>
      </PromptInput>
    </main>
  );
}
