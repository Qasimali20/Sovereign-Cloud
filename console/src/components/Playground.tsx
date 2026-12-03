import PsychologyOutlined from "@mui/icons-material/PsychologyOutlined";
import Send from "@mui/icons-material/Send";
import { Alert, Box, Card, Chip, IconButton, Stack, TextField, Typography } from "@mui/material";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { streamChat, type ChatMessage } from "../api/chat";
import { ApiError } from "../api/client";
import { keys } from "../api/hooks";
import type { Resource } from "../api/types";
import { count, rupees } from "../format";
import { useProjectId } from "../project";
import { Markdown } from "./Markdown";
import { brand } from "../theme";

interface Turn extends ChatMessage {
  tokens?: number;
}

/** Chat with an endpoint: answers stream token by token, and every token is metered. */
export function Playground({ endpoint }: { endpoint: Resource }) {
  const project = useProjectId();
  const queryClient = useQueryClient();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState({ tokens: 0, cost: 0 });
  const abort = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const modelName = String(endpoint.spec.model_name);
  const ready = endpoint.status === "running";

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [turns]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    const history: ChatMessage[] = [...turns.map(({ role, content }) => ({ role, content })), { role: "user", content: text }];
    setTurns([...history, { role: "assistant", content: "" }]);
    setDraft("");
    setBusy(true);
    setError(null);
    abort.current = new AbortController();
    try {
      const done = await streamChat(
        project,
        endpoint.id,
        history,
        (delta) =>
          setTurns((t) => {
            const last = t.at(-1);
            return last ? [...t.slice(0, -1), { ...last, content: last.content + delta }] : t;
          }),
        abort.current.signal,
      );
      setTurns((t) => {
        const last = t.at(-1);
        return last ? [...t.slice(0, -1), { ...last, tokens: done.output_tokens }] : t;
      });
      setSession((s) => ({ tokens: s.tokens + done.input_tokens + done.output_tokens, cost: s.cost + done.cost }));
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        setError(e instanceof ApiError ? e.message : "The answer could not be completed.");
        setTurns((t) => (t.at(-1)?.content ? t : t.slice(0, -1)));
      }
    } finally {
      setBusy(false);
      void queryClient.invalidateQueries({ queryKey: keys.resource(project, "llm", endpoint.id) });
      void queryClient.invalidateQueries({ queryKey: keys.usage(project) });
    }
  };

  return (
    <Card sx={{ display: "flex", flexDirection: "column", height: { md: "calc(100vh - 210px)" }, minHeight: 520 }}>
      <Stack direction="row" sx={{ alignItems: "center", gap: 1, px: 2, py: 1.25, borderBottom: `1px solid ${brand.line}` }}>
        <PsychologyOutlined sx={{ color: "primary.dark" }} />
        <Typography sx={{ fontWeight: 600 }}>Playground</Typography>
        <Chip size="small" label={modelName} sx={{ bgcolor: brand.greenSoft, color: brand.ink }} />
        <Box sx={{ flex: 1 }} />
        <Typography variant="caption" color="text.secondary">
          session: {count(session.tokens)} tokens · {rupees(session.cost)}
        </Typography>
      </Stack>
      <Box ref={scroller} sx={{ flex: 1, overflowY: "auto", px: 2.5, py: 2 }}>
        {turns.length === 0 ? (
          <Stack sx={{ height: "100%", alignItems: "center", justifyContent: "center", textAlign: "center", color: "text.secondary", gap: 1 }}>
            <PsychologyOutlined sx={{ fontSize: 36, opacity: 0.6 }} />
            <Typography variant="body2">
              {ready
                ? "Ask the model anything — responses stream live and are billed per token."
                : "Deploying model — the Playground opens when it's running."}
            </Typography>
          </Stack>
        ) : (
          turns.map((turn, i) => (
            <Box key={i} sx={{ mb: 2.5 }}>
              <Stack direction="row" sx={{ alignItems: "center", gap: 0.75, mb: 0.5 }}>
                <Box
                  sx={{
                    width: 20,
                    height: 20,
                    borderRadius: "50%",
                    display: "grid",
                    placeItems: "center",
                    fontSize: 11,
                    fontWeight: 700,
                    color: "#fff",
                    bgcolor: turn.role === "user" ? brand.ink : brand.green,
                  }}
                >
                  {turn.role === "user" ? "Y" : "AI"}
                </Box>
                <Typography variant="caption" color="text.secondary">
                  {turn.role === "user" ? "You" : modelName}
                  {turn.tokens ? ` · ${turn.tokens} tokens` : ""}
                </Typography>
              </Stack>
              <Box sx={{ pl: 3.5 }}>
                {turn.role === "assistant" && turn.content ? (
                  <Markdown text={turn.content} />
                ) : (
                  <Typography sx={{ whiteSpace: "pre-wrap", fontSize: 14.5 }}>
                    {turn.content || (busy && i === turns.length - 1 ? "…" : "")}
                  </Typography>
                )}
              </Box>
            </Box>
          ))
        )}
      </Box>
      {error && (
        <Alert severity="error" sx={{ mx: 2, mb: 1 }}>
          {error}
        </Alert>
      )}
      <Box component="form" onSubmit={send} sx={{ display: "flex", gap: 1, p: 1.5, borderTop: `1px solid ${brand.line}` }}>
        <TextField
          placeholder="Send a message…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          disabled={!ready}
          multiline
          maxRows={5}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(e);
            }
          }}
        />
        <IconButton type="submit" color="primary" disabled={!ready || busy || !draft.trim()} aria-label="Send">
          <Send />
        </IconButton>
      </Box>
    </Card>
  );
}
