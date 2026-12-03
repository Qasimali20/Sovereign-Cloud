// A small, safe Markdown renderer for model answers: paragraphs, headings, lists, code blocks, and inline
// **bold**, *italic* and `code`. It builds React elements (never HTML strings), so model output cannot inject markup.

import { Box, Typography } from "@mui/material";
import type { ReactNode } from "react";

import { brand } from "../theme";

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g;

function inline(text: string): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return <b key={i}>{part.slice(2, -2)}</b>;
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <Box key={i} component="code" sx={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: "0.9em", bgcolor: brand.muted, px: 0.5, borderRadius: 0.5 }}>
          {part.slice(1, -1)}
        </Box>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) return <i key={i}>{part.slice(1, -1)}</i>;
    return part;
  });
}

type Block =
  | { type: "p"; text: string }
  | { type: "h"; text: string }
  | { type: "ul" | "ol"; items: string[] }
  | { type: "code"; text: string };

function parse(source: string): Block[] {
  const blocks: Block[] = [];
  const lines = source.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (line.startsWith("```")) {
      const code: string[] = [];
      while (++i < lines.length && !(lines[i] ?? "").startsWith("```")) code.push(lines[i] ?? "");
      blocks.push({ type: "code", text: code.join("\n") });
      continue;
    }
    const heading = /^#{1,6}\s+(.*)/.exec(line);
    const bullet = /^\s*[-*+]\s+(.*)/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)/.exec(line);
    const last = blocks.at(-1);
    if (heading) blocks.push({ type: "h", text: heading[1] ?? "" });
    else if (bullet || numbered) {
      const type = bullet ? "ul" : "ol";
      const text = (bullet ?? numbered)?.[1] ?? "";
      if (last && last.type === type) last.items.push(text);
      else blocks.push({ type, items: [text] });
    } else if (!line.trim()) blocks.push({ type: "p", text: "" });
    else if (last && last.type === "p" && last.text) last.text += `\n${line}`;
    else blocks.push({ type: "p", text: line });
  }
  return blocks.filter((b) => b.type !== "p" || b.text);
}

export function Markdown({ text }: { text: string }) {
  return (
    <Box sx={{ fontSize: 14.5, lineHeight: 1.6, "& > *:first-of-type": { mt: 0 }, "& ul, & ol": { pl: 3, my: 1 }, "& li": { mb: 0.5 } }}>
      {parse(text).map((block, i) => {
        switch (block.type) {
          case "h":
            return (
              <Typography key={i} sx={{ fontWeight: 700, mt: 1.5, mb: 0.5 }}>
                {inline(block.text)}
              </Typography>
            );
          case "ul":
            return (
              <ul key={i}>
                {block.items.map((item, j) => (
                  <li key={j}>{inline(item)}</li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={i}>
                {block.items.map((item, j) => (
                  <li key={j}>{inline(item)}</li>
                ))}
              </ol>
            );
          case "code":
            return (
              <Box key={i} component="pre" sx={{ bgcolor: brand.codeBg, color: brand.codeText, p: 1.5, borderRadius: 1.5, overflowX: "auto", fontSize: 12.5 }}>
                {block.text}
              </Box>
            );
          default:
            return (
              <Box key={i} component="p" sx={{ my: 1, whiteSpace: "pre-wrap" }}>
                {inline(block.text)}
              </Box>
            );
        }
      })}
    </Box>
  );
}
