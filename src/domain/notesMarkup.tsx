import type { ReactNode } from "react";

type InlineNode =
  | { type: "text"; value: string }
  | { type: "bold"; value: InlineNode[] }
  | { type: "italic"; value: InlineNode[] }
  | { type: "strike"; value: InlineNode[] }
  | { type: "underline"; value: InlineNode[] }
  | { type: "link"; href: string; children: InlineNode[] }
  | { type: "image"; alt: string; src: string };

function safeUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (/^(https?:|mailto:)/i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("/") || trimmed.startsWith("#")) return trimmed;
  return null;
}

function parseInline(input: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  let text = "";
  let index = 0;

  const flush = () => {
    if (text.length > 0) {
      nodes.push({ type: "text", value: text });
      text = "";
    }
  };

  while (index < input.length) {
    const rest = input.slice(index);

    if (rest.startsWith("**")) {
      const end = rest.indexOf("**", 2);
      if (end !== -1) {
        flush();
        nodes.push({ type: "bold", value: parseInline(rest.slice(2, end)) });
        index += end + 2;
        continue;
      }
    }

    if (rest.startsWith("~~")) {
      const end = rest.indexOf("~~", 2);
      if (end !== -1) {
        flush();
        nodes.push({ type: "strike", value: parseInline(rest.slice(2, end)) });
        index += end + 2;
        continue;
      }
    }

    if (rest.startsWith("*")) {
      const end = rest.indexOf("*", 1);
      if (end !== -1) {
        flush();
        nodes.push({ type: "italic", value: parseInline(rest.slice(1, end)) });
        index += end + 1;
        continue;
      }
    }

    if (rest.startsWith("<u>")) {
      const end = rest.toLowerCase().indexOf("</u>", 3);
      if (end !== -1) {
        flush();
        nodes.push({ type: "underline", value: parseInline(rest.slice(3, end)) });
        index += end + 4;
        continue;
      }
    }

    if (rest.startsWith("![")) {
      const altEnd = rest.indexOf("](", 2);
      if (altEnd !== -1) {
        const alt = rest.slice(2, altEnd);
        const urlStart = altEnd + 2;
        const urlEnd = rest.indexOf(")", urlStart);
        if (urlEnd !== -1) {
          const src = rest.slice(urlStart, urlEnd);
          const safe = safeUrl(src);
          if (safe) {
            flush();
            nodes.push({ type: "image", alt, src: safe });
            index = urlEnd + 1;
            continue;
          }
        }
      }
    }

    if (rest.startsWith("[")) {
      const labelEnd = rest.indexOf("](", 1);
      if (labelEnd !== -1) {
        const label = rest.slice(1, labelEnd);
        const urlStart = labelEnd + 2;
        const urlEnd = rest.indexOf(")", urlStart);
        if (urlEnd !== -1) {
          const href = safeUrl(rest.slice(urlStart, urlEnd));
          if (href) {
            flush();
            nodes.push({ type: "link", href, children: parseInline(label) });
            index = urlEnd + 1;
            continue;
          }
        }
      }
    }

    text += rest[0];
    index += 1;
  }

  flush();
  return nodes;
}

function renderInline(nodes: InlineNode[], keyPrefix: string): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;

    switch (node.type) {
      case "text":
        return node.value.split("\n").flatMap((part, partIndex) =>
          partIndex === 0 ? [part] : [<br key={`${key}-br-${partIndex}`} />, part],
        );
      case "bold":
        return <strong key={key}>{renderInline(node.value, `${key}-bold`)}</strong>;
      case "italic":
        return <em key={key}>{renderInline(node.value, `${key}-italic`)}</em>;
      case "strike":
        return <del key={key}>{renderInline(node.value, `${key}-strike`)}</del>;
      case "underline":
        return <u key={key}>{renderInline(node.value, `${key}-underline`)}</u>;
      case "link":
        return (
          <a key={key} href={node.href} rel="noreferrer" target="_blank">
            {renderInline(node.children, `${key}-link`)}
          </a>
        );
      case "image":
        return <img key={key} alt={node.alt} src={node.src} className="my-1 max-w-full rounded" />;
    }
  });
}

function renderParagraph(lines: string[]): ReactNode {
  return lines.flatMap((line, index) =>
    index === 0
      ? renderInline(parseInline(line), `paragraph-${index}`)
      : [<br key={`paragraph-break-${index}`} />, ...renderInline(parseInline(line), `paragraph-${index}`)],
  );
}

interface ListBlock {
  ordered: boolean;
  items: string[];
}

export function renderNotes(markup: string): ReactNode {
  const lines = markup.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let list: ListBlock | null = null;
  let quote: string[] | null = null;
  let blockIndex = 0;

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    blocks.push(
      <p key={`block-${blockIndex}`}>{renderParagraph(paragraph)}</p>,
    );
    blockIndex += 1;
    paragraph = [];
  };

  const flushList = () => {
    if (!list) return;
    const ListTag = list.ordered ? "ol" : "ul";
    blocks.push(
      <ListTag key={`block-${blockIndex}`}>
        {list.items.map((item, itemIndex) => (
          <li key={itemIndex}>{renderInline(parseInline(item), `list-${blockIndex}-${itemIndex}`)}</li>
        ))}
      </ListTag>,
    );
    blockIndex += 1;
    list = null;
  };

  const flushQuote = () => {
    if (!quote) return;
    blocks.push(
      <blockquote key={`block-${blockIndex}`}>
        {quote.map((line, index) => (
          <p key={index}>{renderInline(parseInline(line), `quote-${blockIndex}-${index}`)}</p>
        ))}
      </blockquote>,
    );
    blockIndex += 1;
    quote = null;
  };

  const flushAll = () => {
    flushParagraph();
    flushList();
    flushQuote();
  };

  for (const rawLine of lines) {
    const line = rawLine.replace(/\t/g, "    ");

    if (line.trim() === "") {
      flushAll();
      continue;
    }

    const unordered = line.match(/^\s*[-•]\s+(.*)$/);
    const ordered = line.match(/^\s*\d+[.)]\s+(.*)$/);

    if (unordered || ordered) {
      flushParagraph();
      flushQuote();
      const item = (unordered ?? ordered)?.[1] ?? "";
      if (list && list.ordered === Boolean(ordered)) {
        list.items.push(item);
      } else {
        flushList();
        list = { ordered: Boolean(ordered), items: [item] };
      }
      continue;
    }

    const quoteLine = line.match(/^\s*>\s?(.*)$/);
    if (quoteLine) {
      flushParagraph();
      flushList();
      if (quote) {
        quote.push(quoteLine[1] ?? "");
      } else {
        quote = [quoteLine[1] ?? ""];
      }
      continue;
    }

    flushList();
    flushQuote();
    paragraph.push(line);
  }

  flushAll();
  return blocks;
}