/**
 * Build the desktop “In this chat” list from persisted action results.
 */

import type {
  AssistantChatActionResultItem,
  AssistantChatUiMessage,
} from "@/lib/assistant-chat-storage";

export type ChatThreadArtifact = {
  key: string;
  eyebrow: string;
  title: string;
  href?: string;
};

export function collectChatThreadArtifacts(
  messages: AssistantChatUiMessage[],
): ChatThreadArtifact[] {
  const out: ChatThreadArtifact[] = [];
  const seen = new Set<string>();

  const push = (item: {
    eyebrow: string;
    title: string;
    href?: string;
    id?: string;
  }) => {
    const title = item.title.trim();
    if (!title) return;
    const key = item.href || item.id || `${item.eyebrow}:${title}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({
      key,
      eyebrow: item.eyebrow,
      title,
      href: item.href,
    });
  };

  for (const msg of messages) {
    if (msg.role !== "assistant") continue;
    for (const src of msg.sources ?? []) {
      push({
        eyebrow: src.kind.replace("_", " "),
        title: src.label,
        href: src.href,
        id: src.id,
      });
    }
    for (const sug of msg.suggestions ?? []) {
      if (sug.state === "created" && sug.createdHref) {
        push({
          eyebrow: "Created",
          title: sug.title,
          href: sug.createdHref,
          id: sug.createdItemId ?? sug.id,
        });
      }
    }
    if (!msg.actionResults?.length) continue;
    for (const result of msg.actionResults) {
      if (result.items?.length) {
        for (const row of result.items) {
          push(artifactFromItem(row, result.label));
        }
        continue;
      }
      if (result.href) {
        push({
          eyebrow: result.label || "Open",
          title: result.detail?.trim() || result.linkLabel || result.label,
          href: result.href,
        });
      }
    }
  }

  return out;
}

function artifactFromItem(
  item: AssistantChatActionResultItem,
  fallbackEyebrow: string,
): {
  eyebrow: string;
  title: string;
  href?: string;
  id?: string;
} {
  const eyebrow = (item.meta || item.title || fallbackEyebrow).trim();
  const title = (
    item.subtitle?.trim() ||
    item.lines?.[0]?.trim() ||
    item.body?.trim() ||
    item.title
  ).trim();
  return {
    eyebrow,
    title,
    href: item.href,
    id: item.id,
  };
}
