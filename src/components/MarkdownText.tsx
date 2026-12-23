"use client";

import React from "react";

function renderInline(text: string): React.ReactNode[] {
  // Tokenize **bold**, *italic*, and `code` safely without dangerouslySetInnerHTML
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={key++} className="font-semibold text-[#1c1917]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={key++}
          className="px-1.5 py-0.5 rounded bg-[#f3f0ea] text-[#1c1917] font-mono text-[0.85em]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parts.push(
        <em key={key++} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export function MarkdownText({
  content,
  invert = false,
}: {
  content: string;
  invert?: boolean;
}) {
  if (invert) {
    return <p className="whitespace-pre-wrap leading-relaxed">{content}</p>;
  }

  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Bullet list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul key={key++} className="space-y-1.5 my-1.5 pl-4 list-disc marker:text-[#0f5132]">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed pl-0.5">
              {renderInline(item)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Numbered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i++;
      }
      blocks.push(
        <ol key={key++} className="space-y-1.5 my-1.5 pl-4 list-decimal marker:text-[#665e54] marker:font-medium">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed pl-0.5">
              {renderInline(item)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Heading
    if (/^#{1,3}\s+/.test(trimmed)) {
      blocks.push(
        <p key={key++} className="font-semibold text-[#1c1917] mt-2 mb-1">
          {renderInline(trimmed.replace(/^#{1,3}\s+/, ""))}
        </p>
      );
      i++;
      continue;
    }

    // Paragraph
    blocks.push(
      <p key={key++} className="leading-relaxed my-1 first:mt-0 last:mb-0">
        {renderInline(trimmed)}
      </p>
    );
    i++;
  }

  return <div className="space-y-1 text-[14px] text-[#1c1917]">{blocks}</div>;
}

export function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^#{1,3}\s+/gm, "")
    .replace(/^[•\-*]\s+/gm, "")
    .replace(/₹\s*(\d+)/g, "$1 rupees")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}
