const BLOCK_TAGS = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "details",
  "dialog",
  "dd",
  "div",
  "dl",
  "dt",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hr",
  "li",
  "main",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "table",
  "ul",
]);

function inlineText(value: string): string {
  return value.replace(/\s+/g, " ");
}

function inline(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return inlineText(node.nodeValue ?? "");
  if (node.nodeType !== Node.ELEMENT_NODE) return "";

  const element = node as Element;
  const tag = element.tagName.toLowerCase();
  if (tag === "br") return "\n";
  if (tag === "img") return element.getAttribute("alt") ?? "";
  if (tag === "script" || tag === "style") return "";

  const inner = Array.from(element.childNodes).map(inline).join("");
  if (!inner.trim()) return inner;

  const style = (element.getAttribute("style") ?? "").toLowerCase();
  const bold =
    tag === "strong" ||
    tag === "b" ||
    /font-weight:\s*(?:bold|[6-9]\d\d)/.test(style);
  const italic =
    tag === "em" ||
    tag === "i" ||
    /font-style:\s*italic/.test(style);
  const underline =
    tag === "u" ||
    /text-decoration(?:-line)?:\s*(?:[^;]*\bunderline\b)/.test(style);
  const strike =
    tag === "s" ||
    tag === "del" ||
    /text-decoration(?:-line)?:\s*(?:[^;]*\b(?:strike|line-through)\b)/.test(style);

  let result = inner;
  if (bold) result = `**${result}**`;
  if (italic) result = `*${result}*`;
  if (underline) result = `<u>${result}</u>`;
  if (strike) result = `~~${result}~~`;

  if (tag === "a") {
    const href = element.getAttribute("href");
    if (href && /^(https?:|mailto:)/i.test(href)) return `[${result}](${href})`;
  }
  return result;
}

function flow(node: Node): string {
  let output = "";
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      output += inlineText(child.nodeValue ?? "");
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;

    const element = child as Element;
    const tag = element.tagName.toLowerCase();
    if (tag === "br") {
      output += "\n";
      continue;
    }
    if (tag === "img") {
      output += element.getAttribute("alt") ?? "";
      continue;
    }
    if (tag === "script" || tag === "style") continue;
    if (BLOCK_TAGS.has(tag)) {
      output += `\n${block(element).trim()}\n`;
      continue;
    }
    output += inline(element);
  }
  return output;
}

function block(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return inlineText(node.nodeValue ?? "");
  if (node.nodeType !== Node.ELEMENT_NODE) return "";

  const element = node as Element;
  const tag = element.tagName.toLowerCase();
  if (tag === "br") return "\n";
  if (tag === "img") return element.getAttribute("alt") ?? "";
  if (tag === "script" || tag === "style") return "";

  if (tag === "li") {
    const parent = element.parentElement;
    const ordered = parent?.tagName.toLowerCase() === "ol";
    const index = parent
      ? Array.from(parent.children)
          .filter((child) => child.tagName.toLowerCase() === "li")
          .indexOf(element)
      : 0;
    const marker = ordered ? `${index + 1}. ` : "• ";
    const content = flow(element).trim();
    return content ? `${marker}${content}` : "";
  }

  if (tag === "ul" || tag === "ol") {
    return Array.from(element.children)
      .filter((child) => child.tagName.toLowerCase() === "li")
      .map((child) => block(child))
      .filter(Boolean)
      .join("\n");
  }

  if (tag === "blockquote") {
    const content = flow(element).trim();
    return content
      .split("\n")
      .map((line) => (line.trim() ? `> ${line}` : ">"))
      .join("\n");
  }

  if (BLOCK_TAGS.has(tag)) return flow(element).trim();
  return inline(element);
}

function cleanup(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function htmlToMarkup(html: string): string {
  const document = new DOMParser().parseFromString(html, "text/html");
  const source = document.body ?? document.documentElement;
  if (!source) return "";
  return cleanup(flow(source));
}