import AddPhotoAlternateOutlined from "@mui/icons-material/AddPhotoAlternateOutlined";
import Close from "@mui/icons-material/Close";
import PsychologyOutlined from "@mui/icons-material/PsychologyOutlined";
import Send from "@mui/icons-material/Send";
import { Alert, Box, Card, Chip, IconButton, Stack, TextField, Tooltip, Typography } from "@mui/material";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type FormEvent } from "react";

import { streamChat, type ChatMessage, type ContentPart } from "../api/chat";
import { ApiError } from "../api/client";
import { keys, useCatalog } from "../api/hooks";
import type { Resource } from "../api/types";
import { count, rupees } from "../format";
import { ACCEPT_ATTRIBUTE, MAX_IMAGES, prepareImage, withinImageBudget, type Attachment } from "../lib/images";
import { useProjectId } from "../project";
import { brand } from "../theme";
import { Markdown } from "./Markdown";

interface Turn {
  role: "user" | "assistant";
  text: string;
  images?: Attachment[];
  tokens?: number;
}

/** What the API receives for a turn: plain text, or text plus image parts for vision models. */
function toMessage(turn: Turn): ChatMessage {
  if (!turn.images?.length) return { role: turn.role, content: turn.text };
  const parts: ContentPart[] = turn.text ? [{ type: "text", text: turn.text }] : [];
  for (const image of turn.images) parts.push({ type: "image_url", image_url: { url: image.url } });
  return { role: turn.role, content: parts };
}

function Thumbnail({ image, onRemove, size = 56 }: { image: Attachment; onRemove?: () => void; size?: number }) {
  return (
    <Box sx={{ position: "relative", width: size, height: size, flex: "none" }}>
      <Box
        component="img"
        src={image.url}
        alt={image.name}
        title={image.name}
        sx={{ width: size, height: size, objectFit: "cover", borderRadius: 1.5, border: `1px solid ${brand.line}` }}
      />
      {onRemove && (
        <IconButton
          size="small"
          aria-label={`Remove ${image.name}`}
          onClick={onRemove}
          sx={{ position: "absolute", top: -8, right: -8, p: 0.25, bgcolor: brand.surface, boxShadow: 1, "&:hover": { bgcolor: brand.surface } }}
        >
          <Close sx={{ fontSize: 14 }} />
        </IconButton>
      )}
    </Box>
  );
}

/** Chat with an endpoint: answers stream token by token, every token is metered, and vision models take images. */
export function Playground({ endpoint }: { endpoint: Resource }) {
  const project = useProjectId();
  const queryClient = useQueryClient();
  const { data: catalog } = useCatalog();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState({ tokens: 0, cost: 0 });
  const abort = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const modelName = String(endpoint.spec.model_name);
  const vision = Boolean(catalog?.models.find((m) => m.id === endpoint.spec.model)?.vision);
  const ready = endpoint.status === "running";

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [turns]);

  const attach = async (files: Iterable<File>) => {
    if (!vision) return;
    setError(null);
    const room = MAX_IMAGES - attachments.length;
    const picked = [...files].filter((f) => f.type.startsWith("image/"));
    if (picked.length > room) setError(`You can attach up to ${MAX_IMAGES} images per message.`);
    try {
      const prepared = await Promise.all(picked.slice(0, Math.max(0, room)).map(prepareImage));
      setAttachments((current) => [...current, ...prepared].slice(0, MAX_IMAGES));
    } catch (e) {
      setError(e instanceof Error ? e.message : "That image could not be attached.");
    }
  };

  const onPaste = (event: ClipboardEvent) => {
    const images = [...event.clipboardData.files].filter((f) => f.type.startsWith("image/"));
    if (vision && images.length) {
      event.preventDefault();
      void attach(images);
    }
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    void attach(event.dataTransfer.files);
  };

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if ((!text && attachments.length === 0) || busy) return;
    const userTurn: Turn = { role: "user", text, images: attachments.length ? attachments : undefined };
    const history = [...turns, userTurn];
    setTurns([...history, { role: "assistant", text: "" }]);
    setDraft("");
    setAttachments([]);
    setBusy(true);
    setError(null);
    abort.current = new AbortController();
    try {
      const done = await streamChat(
        project,
        endpoint.id,
        withinImageBudget(history.map(toMessage)),
        (delta) =>
          setTurns((t) => {
            const last = t.at(-1);
            return last ? [...t.slice(0, -1), { ...last, text: last.text + delta }] : t;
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
        setTurns((t) => (t.at(-1)?.text ? t : t.slice(0, -1)));
      }
    } finally {
      setBusy(false);
      void queryClient.invalidateQueries({ queryKey: keys.resource(project, "llm", endpoint.id) });
      void queryClient.invalidateQueries({ queryKey: keys.usage(project) });
    }
  };

  const canSend = ready && !busy && (draft.trim().length > 0 || attachments.length > 0);

  return (
    <Card
      onDragOver={(e) => {
        if (vision && ready) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={onDrop}
      sx={{
        display: "flex",
        flexDirection: "column",
        height: { md: "calc(100vh - 210px)" },
        minHeight: 520,
        outline: dragging ? `2px dashed ${brand.green}` : "none",
        outlineOffset: -4,
      }}
    >
      <Stack direction="row" sx={{ alignItems: "center", gap: 1, px: 2, py: 1.25, borderBottom: `1px solid ${brand.line}` }}>
        <PsychologyOutlined sx={{ color: "primary.dark" }} />
        <Typography sx={{ fontWeight: 600 }}>Playground</Typography>
        <Chip size="small" label={modelName} sx={{ bgcolor: brand.greenSoft, color: brand.ink }} />
        {vision && <Chip size="small" variant="outlined" label="Images" />}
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
              {!ready
                ? "Deploying model: the Playground opens when it's running."
                : vision
                  ? "Ask anything, or attach, paste or drop images; responses stream live and are billed per token."
                  : "Ask the model anything; responses stream live and are billed per token."}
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
                    bgcolor: turn.role === "user" ? brand.hero : brand.green,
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
                {turn.images && (
                  <Stack direction="row" sx={{ gap: 1, mb: turn.text ? 1 : 0, flexWrap: "wrap" }}>
                    {turn.images.map((image) => (
                      <Thumbnail key={image.id} image={image} size={120} />
                    ))}
                  </Stack>
                )}
                {turn.role === "assistant" && turn.text ? (
                  <Markdown text={turn.text} />
                ) : (
                  <Typography sx={{ whiteSpace: "pre-wrap", fontSize: 14.5 }}>
                    {turn.text || (busy && i === turns.length - 1 ? "…" : "")}
                  </Typography>
                )}
              </Box>
            </Box>
          ))
        )}
      </Box>
      {error && (
        <Alert severity="error" sx={{ mx: 2, mb: 1 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
      {attachments.length > 0 && (
        <Stack direction="row" sx={{ gap: 1.5, px: 2, pt: 1.5, borderTop: `1px solid ${brand.line}` }}>
          {attachments.map((image) => (
            <Thumbnail key={image.id} image={image} onRemove={() => setAttachments((a) => a.filter((x) => x.id !== image.id))} />
          ))}
        </Stack>
      )}
      <Box
        component="form"
        onSubmit={send}
        sx={{ display: "flex", alignItems: "flex-end", gap: 1, p: 1.5, borderTop: attachments.length ? "none" : `1px solid ${brand.line}` }}
      >
        {vision && (
          <>
            <input
              ref={filePicker}
              type="file"
              accept={ACCEPT_ATTRIBUTE}
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files) void attach(e.target.files);
                e.target.value = "";
              }}
            />
            <Tooltip title={`Attach images (up to ${MAX_IMAGES})`}>
              <span>
                <IconButton
                  aria-label="Attach images"
                  onClick={() => filePicker.current?.click()}
                  disabled={!ready || busy || attachments.length >= MAX_IMAGES}
                >
                  <AddPhotoAlternateOutlined />
                </IconButton>
              </span>
            </Tooltip>
          </>
        )}
        <TextField
          placeholder={vision ? "Send a message, or attach an image…" : "Send a message…"}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onPaste={onPaste}
          disabled={!ready}
          fullWidth
          sx={{ flex: 1 }}
          multiline
          maxRows={5}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(e);
            }
          }}
        />
        <IconButton type="submit" color="primary" disabled={!canSend} aria-label="Send">
          <Send />
        </IconButton>
      </Box>
    </Card>
  );
}
