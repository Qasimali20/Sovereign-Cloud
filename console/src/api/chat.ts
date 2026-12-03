// Server-sent-events reader for the Playground: content deltas, then one final event with token counts.

import { ApiError, request } from "./client";

export type ContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

export interface ChatMessage {
  role: "user" | "assistant";
  content: string | ContentPart[];
}

export interface ChatDone {
  type: "done";
  input_tokens: number;
  output_tokens: number;
  cost: number;
  seconds: number;
}

type ChatEvent = { type: "delta"; content: string } | ChatDone | { type: "error"; message: string };

export async function streamChat(
  project: string,
  endpointId: string,
  messages: ChatMessage[],
  onDelta: (text: string) => void,
  signal: AbortSignal,
): Promise<ChatDone> {
  const response = await request("POST", `/projects/${project}/llm/${endpointId}/chat`, { messages }, signal);
  if (!response.body) throw new ApiError(500, "The browser did not return a stream.");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let done: ChatDone | null = null;
  let failure: string | null = null;
  for (;;) {
    const { value, done: finished } = await reader.read();
    if (finished) break;
    buffer += value;
    let boundary = buffer.indexOf("\n\n");
    while (boundary !== -1) {
      const frame = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      boundary = buffer.indexOf("\n\n");
      if (!frame.startsWith("data: ")) continue;
      const event = JSON.parse(frame.slice(6)) as ChatEvent;
      if (event.type === "delta") onDelta(event.content);
      else if (event.type === "error") failure = event.message;
      else done = event;
    }
  }
  if (failure) throw new ApiError(502, failure);
  if (!done) throw new ApiError(502, "The answer ended unexpectedly.");
  return done;
}
