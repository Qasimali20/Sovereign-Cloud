import Add from "@mui/icons-material/Add";
import Close from "@mui/icons-material/Close";
import HubOutlined from "@mui/icons-material/HubOutlined";
import PlayArrow from "@mui/icons-material/PlayArrow";
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  IconButton,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { ApiError } from "../api/client";
import { embedTest } from "../api/embeddings";
import { keys } from "../api/hooks";
import type { EmbedResult, Resource } from "../api/types";
import { count, rupees } from "../format";
import { useProjectId } from "../project";
import { brand } from "../theme";

const MAX_INPUTS = 8;
const EXAMPLE = ["How do I open a bank account?", "بینک اکاؤنٹ کیسے کھولیں؟", "The weather is hot today"];

/** Heat for a similarity cell: a green wash proportional to how similar two texts are, readable in both modes. */
function heat(similarity: number): string {
  const pct = Math.round(Math.max(0, Math.min(1, similarity)) * 55);
  return `color-mix(in srgb, ${brand.green} ${pct}%, transparent)`;
}

const short = (text: string, n = 28) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);

/** Replaces the Playground on endpoints that serve an embeddings model. */
export function EmbeddingsTester({ endpoint }: { endpoint: Resource }) {
  const project = useProjectId();
  const queryClient = useQueryClient();
  const full = Number(endpoint.spec.dimensions) || 0;
  const [inputs, setInputs] = useState<string[]>(EXAMPLE);
  const [dimensions, setDimensions] = useState<number>(full && full > 1024 ? 1024 : full);
  const [ran, setRan] = useState<{ texts: string[]; result: EmbedResult } | null>(null);
  const ready = endpoint.status === "running";
  const texts = inputs.map((t) => t.trim()).filter(Boolean);
  const choices = [full, 1024, 512, 256].filter((d, i, all) => d > 0 && d <= full && all.indexOf(d) === i);

  const run = useMutation({
    mutationFn: () => embedTest(project, endpoint.id, texts, dimensions && dimensions < full ? dimensions : undefined),
    onSuccess: (result) => {
      setRan({ texts, result });
      void queryClient.invalidateQueries({ queryKey: keys.resource(project, "llm", endpoint.id) });
      void queryClient.invalidateQueries({ queryKey: keys.usage(project) });
    },
  });

  return (
    <Card sx={{ display: "flex", flexDirection: "column" }}>
      <Stack direction="row" sx={{ alignItems: "center", gap: 1, px: 2, py: 1.25, borderBottom: `1px solid ${brand.line}` }}>
        <HubOutlined sx={{ color: "primary.dark" }} />
        <Typography sx={{ fontWeight: 600 }}>Embeddings tester</Typography>
        <Chip size="small" label={String(endpoint.spec.model_name)} sx={{ bgcolor: brand.greenSoft, color: brand.ink }} />
      </Stack>
      <Box sx={{ p: 2 }}>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Embed up to {MAX_INPUTS} texts and compare them. Texts that mean the same thing score close to 1, in any
          language. Each run is billed per input token.
        </Typography>
        <Stack sx={{ gap: 1, mb: 1.5 }}>
          {inputs.map((text, i) => (
            <Stack key={i} direction="row" sx={{ gap: 1, alignItems: "center" }}>
              <Typography variant="caption" color="text.secondary" sx={{ width: 18, textAlign: "right" }}>
                {i + 1}
              </Typography>
              <TextField
                size="small"
                value={text}
                placeholder="Text to embed"
                onChange={(e) => setInputs((all) => all.map((t, j) => (j === i ? e.target.value : t)))}
                slotProps={{ htmlInput: { "aria-label": `Text ${i + 1}`, maxLength: 32000, dir: "auto" } }}
              />
              <IconButton
                size="small"
                aria-label={`Remove text ${i + 1}`}
                disabled={inputs.length === 1}
                onClick={() => setInputs((all) => all.filter((_, j) => j !== i))}
              >
                <Close fontSize="small" />
              </IconButton>
            </Stack>
          ))}
        </Stack>
        <Stack direction="row" sx={{ gap: 1.5, alignItems: "center", flexWrap: "wrap" }}>
          <Button
            size="small"
            startIcon={<Add />}
            disabled={inputs.length >= MAX_INPUTS}
            onClick={() => setInputs((all) => [...all, ""])}
          >
            Add text
          </Button>
          <Box sx={{ flex: 1 }} />
          <TextField
            select
            size="small"
            label="Dimensions"
            value={dimensions}
            onChange={(e) => setDimensions(Number(e.target.value))}
            sx={{ width: 170 }}
          >
            {choices.map((d) => (
              <MenuItem key={d} value={d}>
                {d === full ? `${d} (full)` : d}
              </MenuItem>
            ))}
          </TextField>
          <Button
            variant="contained"
            startIcon={<PlayArrow />}
            disabled={!ready || run.isPending || texts.length === 0}
            onClick={() => run.mutate()}
          >
            {run.isPending ? "Embedding…" : "Run"}
          </Button>
        </Stack>
        {!ready && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
            The tester opens when the endpoint is running.
          </Typography>
        )}
        {run.error && (
          <Alert severity="error" sx={{ mt: 1.5 }}>
            {run.error instanceof ApiError ? run.error.message : "The texts could not be embedded."}
          </Alert>
        )}
      </Box>

      {ran && (
        <Box sx={{ borderTop: `1px solid ${brand.line}`, p: 2 }}>
          <Stack direction="row" sx={{ gap: 3, mb: 1.5, flexWrap: "wrap" }}>
            {[
              [String(ran.result.dimensions), "dimensions"],
              [count(ran.result.input_tokens), "input tokens"],
              [rupees(ran.result.cost), "billed"],
            ].map(([value, label]) => (
              <Box key={label}>
                <Typography sx={{ fontWeight: 700, fontSize: 18 }}>{value}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {label}
                </Typography>
              </Box>
            ))}
          </Stack>

          <Typography variant="subtitle2" sx={{ mb: 0.75 }}>
            Cosine similarity
          </Typography>
          <Box sx={{ overflowX: "auto", mb: 2 }}>
            <Table size="small" sx={{ "& td, & th": { borderColor: brand.line } }}>
              <TableHead>
                <TableRow>
                  <TableCell />
                  {ran.texts.map((t, j) => (
                    <TableCell key={j} align="center" sx={{ fontWeight: 600 }}>
                      <Tooltip title={t}>
                        <span>{j + 1}</span>
                      </Tooltip>
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {ran.result.similarity.map((row, i) => (
                  <TableRow key={i}>
                    <TableCell sx={{ whiteSpace: "nowrap", fontSize: 13 }}>
                      <Tooltip title={ran.texts[i]}>
                        <span dir="auto">
                          {i + 1}. {short(ran.texts[i] ?? "")}
                        </span>
                      </Tooltip>
                    </TableCell>
                    {row.map((value, j) => (
                      <TableCell
                        key={j}
                        align="center"
                        sx={{
                          bgcolor: heat(value),
                          color: brand.ink,
                          fontVariantNumeric: "tabular-nums",
                          fontWeight: i === j ? 400 : 600,
                          opacity: i === j ? 0.6 : 1,
                        }}
                      >
                        {value.toFixed(3)}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>

          <Typography variant="subtitle2" sx={{ mb: 0.75 }}>
            First 8 values of each vector
          </Typography>
          <Stack sx={{ gap: 0.5 }}>
            {ran.result.preview.map((values, i) => (
              <Box
                key={i}
                sx={{
                  fontFamily: "ui-monospace, Menlo, monospace",
                  fontSize: 12,
                  bgcolor: brand.muted,
                  borderRadius: 1,
                  px: 1,
                  py: 0.5,
                  overflowX: "auto",
                  whiteSpace: "nowrap",
                }}
              >
                {i + 1}: [{values.map((v) => v.toFixed(4)).join(", ")}, …]
              </Box>
            ))}
          </Stack>
        </Box>
      )}
    </Card>
  );
}
