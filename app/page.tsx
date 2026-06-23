"use client";

import { useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { MessageSquareIcon } from "lucide-react";

import { Lesson } from "@/components/lesson";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent } from "@/components/ai-elements/message";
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

export default function ChatPage() {
  const [text, setText] = useState("");

  const { messages, sendMessage, status, stop } = useChat({
    transport: new DefaultChatTransport({ api: "/api/chat" }),
  });

  console.log(messages);

  const handleSubmit = (message: PromptInputMessage) => {
    if (!message.text.trim()) {
      return;
    }

    sendMessage({ text: message.text });
    setText("");
  };

  const lastMessageId = messages.at(-1)?.id;

  return (
    <main className="mx-auto flex h-svh max-h-svh w-full max-w-3xl flex-col gap-4 overflow-hidden p-4">
      <Conversation className="min-h-0">
        <ConversationContent>
          {messages.length === 0 ? (
            <ConversationEmptyState
              icon={<MessageSquareIcon className="size-12" />}
              title="How can I help you today?"
              description="Ask a question to start the conversation."
            />
          ) : (
            messages.map((message) => {
              const content = getMessageText(message);
              const isStreamingLesson =
                message.role === "assistant" &&
                status === "streaming" &&
                message.id === lastMessageId;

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
                      <Lesson raw={content} isStreaming={isStreamingLesson} />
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
            placeholder="Ask anything..."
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
