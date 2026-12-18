export class IconSvgError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IconSvgError";
  }
}

const MAX_INPUT_LENGTH = 20_000;
const MAX_PATH_D_LENGTH = 4_000;
const MAX_GROUP_DEPTH = 4;
const MAX_OUTPUT_ELEMENTS = 64;
const DEFAULT_VIEWBOX = "0 0 24 24";

const NUMERIC_RE = /^-?\d+(\.\d+)?$/;
const PATH_D_RE = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]+$/;
const POINTS_RE = /^[0-9eE.,\s+-]+$/;

type LeafTag = "path" | "circle" | "ellipse" | "line" | "polyline" | "polygon" | "rect";
type AttrKind = "numeric" | "path-d" | "points";

interface AttrSpec {
  readonly name: string;
  readonly kind: AttrKind;
  readonly required?: boolean;
}

const LEAF_SPECS: Record<LeafTag, readonly AttrSpec[]> = {
  path: [{ name: "d", kind: "path-d", required: true }],
  circle: [
    { name: "cx", kind: "numeric" },
    { name: "cy", kind: "numeric" },
    { name: "r", kind: "numeric", required: true },
  ],
  ellipse: [
    { name: "cx", kind: "numeric" },
    { name: "cy", kind: "numeric" },
    { name: "rx", kind: "numeric", required: true },
    { name: "ry", kind: "numeric", required: true },
  ],
  line: [
    { name: "x1", kind: "numeric" },
    { name: "y1", kind: "numeric" },
    { name: "x2", kind: "numeric" },
    { name: "y2", kind: "numeric" },
  ],
  polyline: [{ name: "points", kind: "points", required: true }],
  polygon: [{ name: "points", kind: "points", required: true }],
  rect: [
    { name: "x", kind: "numeric" },
    { name: "y", kind: "numeric" },
    { name: "width", kind: "numeric", required: true },
    { name: "height", kind: "numeric", required: true },
    { name: "rx", kind: "numeric" },
    { name: "ry", kind: "numeric" },
  ],
};

type SvgNode =
  { kind: "leaf"; tag: LeafTag; attrs: [string, string][] } | { kind: "g"; children: SvgNode[] };

interface ParsedOpenTag {
  name: string;
  attrs: Map<string, string>;
  selfClosing: boolean;
  nextPos: number;
}

function isLeafTag(tag: string): tag is LeafTag {
  return Object.prototype.hasOwnProperty.call(LEAF_SPECS, tag);
}

function isWhitespace(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 13 || code === 12;
}

function isAsciiAlpha(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function isTagNameChar(code: number): boolean {
  return (
    isAsciiAlpha(code) ||
    (code >= 48 && code <= 57) ||
    code === 58 || // :
    code === 45 || // -
    code === 95 || // _
    code === 46 // .
  );
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatViewBoxNumber(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  return normalized
    .toFixed(3)
    .replace(/(\.\d*?[1-9])0+$/, "$1")
    .replace(/\.0+$/, "");
}

function normalizeViewBox(raw: string | undefined): string {
  if (raw === undefined) return DEFAULT_VIEWBOX;
  const trimmed = raw.trim();
  if (trimmed.length === 0) return DEFAULT_VIEWBOX;

  const parts = trimmed.split(/\s*,\s*|\s+/);
  if (parts.length !== 4) return DEFAULT_VIEWBOX;

  const nums: number[] = [];
  for (const part of parts) {
    if (!NUMERIC_RE.test(part)) return DEFAULT_VIEWBOX;
    const n = Number(part);
    if (!Number.isFinite(n) || Math.abs(n) > 1e9) return DEFAULT_VIEWBOX;
    nums.push(n);
  }

  const [minX, minY, width, height] = nums as [number, number, number, number];
  if (width <= 0 || height <= 0) return DEFAULT_VIEWBOX;
  if (Math.round(width * 1000) <= 0 || Math.round(height * 1000) <= 0) {
    return DEFAULT_VIEWBOX;
  }

  const formatted = `${formatViewBoxNumber(minX)} ${formatViewBoxNumber(minY)} ${formatViewBoxNumber(width)} ${formatViewBoxNumber(height)}`;
  return formatted === DEFAULT_VIEWBOX ? DEFAULT_VIEWBOX : formatted;
}

function validateAttr(raw: string, kind: AttrKind): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  if (kind === "numeric") {
    return NUMERIC_RE.test(trimmed) ? trimmed : null;
  }
  if (kind === "path-d") {
    return trimmed.length <= MAX_PATH_D_LENGTH && PATH_D_RE.test(trimmed) ? trimmed : null;
  }
  return POINTS_RE.test(trimmed) ? trimmed : null;
}

function buildLeafNode(tag: LeafTag, rawAttrs: Map<string, string>): SvgNode | null {
  const specs = LEAF_SPECS[tag];
  const attrs: [string, string][] = [];

  for (const spec of specs) {
    const raw = rawAttrs.get(spec.name);
    const valid = raw !== undefined ? validateAttr(raw, spec.kind) : null;
    if (valid !== null) {
      attrs.push([spec.name, valid]);
    } else if (spec.required) {
      return null;
    }
  }

  return { kind: "leaf", tag, attrs };
}

function skipComment(text: string, pos: number): number {
  const end = text.indexOf("-->", pos + 4);
  return end === -1 ? text.length : end + 3;
}

function skipCdata(text: string, pos: number): number {
  const end = text.indexOf("]]>", pos + 9);
  return end === -1 ? text.length : end + 3;
}

function skipProcessingInstruction(text: string, pos: number): number {
  const end = text.indexOf("?>", pos + 2);
  return end === -1 ? text.length : end + 2;
}

function skipDeclaration(text: string, pos: number): number {
  let i = pos + 2;
  let bracketDepth = 0;
  let quote = 0;

  while (i < text.length) {
    const ch = text.charCodeAt(i);
    if (quote !== 0) {
      if (ch === quote) quote = 0;
      i++;
      continue;
    }
    if (ch === 34 || ch === 39) {
      quote = ch;
    } else if (ch === 91) {
      bracketDepth++;
    } else if (ch === 93) {
      if (bracketDepth > 0) bracketDepth--;
    } else if (ch === 62 && bracketDepth === 0) {
      return i + 1;
    }
    i++;
  }

  return text.length;
}

function skipRawTextElement(text: string, pos: number, tagName: string): number {
  const len = text.length;
  const tagLen = tagName.length;
  let searchFrom = pos;

  while (searchFrom < len) {
    const idx = text.indexOf("</", searchFrom);
    if (idx === -1) return len;
    const afterName = idx + 2 + tagLen;
    if (afterName <= len && text.slice(idx + 2, afterName).toLowerCase() === tagName) {
      let end = afterName;
      while (end < len && isWhitespace(text.charCodeAt(end))) {
        end++;
      }
      if (end < len && text.charCodeAt(end) === 62) {
        return end + 1;
      }
    }
    searchFrom = idx + 2;
  }

  return len;
}

function parseOpenTag(text: string, pos: number): ParsedOpenTag | null {
  const len = text.length;
  let i = pos + 1;
  const nameStart = i;
  while (i < len && isTagNameChar(text.charCodeAt(i))) {
    i++;
  }
  const name = text.slice(nameStart, i).toLowerCase();
  const attrs = new Map<string, string>();

  while (i < len) {
    while (i < len && isWhitespace(text.charCodeAt(i))) {
      i++;
    }
    if (i >= len) return null;

    const ch = text.charCodeAt(i);
    if (ch === 62) {
      return { name, attrs, selfClosing: false, nextPos: i + 1 };
    }
    if (ch === 47) {
      if (i + 1 < len && text.charCodeAt(i + 1) === 62) {
        return { name, attrs, selfClosing: true, nextPos: i + 2 };
      }
      i++;
      continue;
    }

    const attrStart = i;
    while (i < len) {
      const c = text.charCodeAt(i);
      if (isWhitespace(c) || c === 61 || c === 62 || c === 47) break;
      i++;
    }
    if (i === attrStart) {
      i++;
      continue;
    }
    const attrName = text.slice(attrStart, i).toLowerCase();

    while (i < len && isWhitespace(text.charCodeAt(i))) {
      i++;
    }
    if (i >= len || text.charCodeAt(i) !== 61) {
      continue;
    }

    i++; // consume '='
    while (i < len && isWhitespace(text.charCodeAt(i))) {
      i++;
    }
    if (i >= len) return null;

    const q = text.charCodeAt(i);
    let val: string;
    if (q === 34 || q === 39) {
      const valStart = i + 1;
      const closeIdx = text.indexOf(q === 34 ? '"' : "'", valStart);
      if (closeIdx === -1) return null;
      val = text.slice(valStart, closeIdx);
      i = closeIdx + 1;
    } else {
      const valStart = i;
      while (i < len) {
        const c = text.charCodeAt(i);
        if (isWhitespace(c) || c === 62) break;
        if (c === 47 && i + 1 < len && text.charCodeAt(i + 1) === 62) break;
        i++;
      }
      val = text.slice(valStart, i);
    }

    if (!attrs.has(attrName)) {
      attrs.set(attrName, val);
    }
  }

  return null;
}

function findRootSvgOpenTag(text: string): ParsedOpenTag | null {
  let pos = 0;
  const len = text.length;

  while (pos < len) {
    const lt = text.indexOf("<", pos);
    if (lt === -1) return null;

    if (text.startsWith("<!--", lt)) {
      pos = skipComment(text, lt);
      continue;
    }
    if (text.slice(lt, lt + 9).toLowerCase() === "<![cdata[") {
      pos = skipCdata(text, lt);
      continue;
    }
    if (text.startsWith("<?", lt)) {
      pos = skipProcessingInstruction(text, lt);
      continue;
    }
    if (text.startsWith("<!", lt)) {
      pos = skipDeclaration(text, lt);
      continue;
    }

    if (lt + 4 <= len && text.slice(lt + 1, lt + 4).toLowerCase() === "svg") {
      if (lt + 4 < len) {
        const next = text.charCodeAt(lt + 4);
        if (isWhitespace(next) || next === 62 || next === 47) {
          return parseOpenTag(text, lt);
        }
      }
    }

    pos = lt + 1;
  }

  return null;
}

function serializeNodes(nodes: readonly SvgNode[], state: { count: number }): string {
  let out = "";

  for (const node of nodes) {
    if (state.count >= MAX_OUTPUT_ELEMENTS) break;

    if (node.kind === "leaf") {
      state.count++;
      let attrsStr = "";
      for (const [k, v] of node.attrs) {
        attrsStr += ` ${k}="${escapeAttr(v)}"`;
      }
      out += `<${node.tag}${attrsStr}/>`;
    } else {
      const countBefore = state.count;
      state.count++;
      const inner = serializeNodes(node.children, state);
      if (inner.length === 0) {
        state.count = countBefore;
      } else {
        out += `<g>${inner}</g>`;
      }
    }
  }

  return out;
}

/**
 * Extracts the first <svg ...>...</svg> from `text` (the model may wrap it in ```svg fences or prose),
 * and rebuilds it from scratch using only whitelisted elements/attributes.
 * Output form (exactly):
 *   <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">CHILDREN</svg>
 * Throws IconSvgError when no svg is found, when nothing drawable remains, or input is too large.
 */
export function sanitizeIconSvg(text: string): string {
  if (text.length > MAX_INPUT_LENGTH) {
    throw new IconSvgError(`SVG input exceeds maximum length of ${MAX_INPUT_LENGTH} characters`);
  }

  const rootTag = findRootSvgOpenTag(text);
  if (rootTag === null) {
    throw new IconSvgError("No <svg> element found");
  }
  if (rootTag.selfClosing) {
    throw new IconSvgError("SVG contains no drawable elements");
  }

  const viewBox = normalizeViewBox(rootTag.attrs.get("viewbox"));
  const rootChildren: SvgNode[] = [];
  const groupStack: SvgNode[][] = [rootChildren];
  const skipStack: string[] = [];

  let pos = rootTag.nextPos;
  const len = text.length;
  let closedRoot = false;

  while (pos < len) {
    const lt = text.indexOf("<", pos);
    if (lt === -1) break;
    pos = lt;

    if (text.startsWith("<!--", pos)) {
      pos = skipComment(text, pos);
      continue;
    }
    if (text.slice(pos, pos + 9).toLowerCase() === "<![cdata[") {
      pos = skipCdata(text, pos);
      continue;
    }
    if (text.startsWith("<?", pos)) {
      pos = skipProcessingInstruction(text, pos);
      continue;
    }
    if (text.startsWith("<!", pos)) {
      pos = skipDeclaration(text, pos);
      continue;
    }

    if (pos + 1 < len && text.charCodeAt(pos + 1) === 47) {
      if (pos + 2 < len && isAsciiAlpha(text.charCodeAt(pos + 2))) {
        let nameEnd = pos + 2;
        while (nameEnd < len && isTagNameChar(text.charCodeAt(nameEnd))) {
          nameEnd++;
        }
        const closeName = text.slice(pos + 2, nameEnd).toLowerCase();
        const gt = text.indexOf(">", nameEnd);
        if (gt === -1) break;
        pos = gt + 1;

        if (skipStack.length > 0) {
          if (skipStack[skipStack.length - 1] === closeName) {
            skipStack.pop();
          }
        } else if (closeName === "svg") {
          closedRoot = true;
          break;
        } else if (closeName === "g" && groupStack.length > 1) {
          groupStack.pop();
        }
        continue;
      }
      pos += 2;
      continue;
    }

    if (pos + 1 < len && isAsciiAlpha(text.charCodeAt(pos + 1))) {
      const open = parseOpenTag(text, pos);
      if (open === null) break;
      pos = open.nextPos;

      if (open.name === "script" || open.name === "style") {
        if (!open.selfClosing) {
          pos = skipRawTextElement(text, pos, open.name);
        }
        continue;
      }

      if (skipStack.length > 0) {
        if (!open.selfClosing && open.name === skipStack[skipStack.length - 1]) {
          skipStack.push(open.name);
        }
        continue;
      }

      if (open.name === "g") {
        if (open.selfClosing) continue;
        if (groupStack.length - 1 >= MAX_GROUP_DEPTH) {
          skipStack.push("g");
          continue;
        }
        const groupNode: SvgNode = { kind: "g", children: [] };
        const parent = groupStack[groupStack.length - 1];
        if (parent) parent.push(groupNode);
        groupStack.push(groupNode.children);
        continue;
      }

      if (isLeafTag(open.name)) {
        const leaf = buildLeafNode(open.name, open.attrs);
        if (leaf !== null) {
          const parent = groupStack[groupStack.length - 1];
          if (parent) parent.push(leaf);
        }
        if (!open.selfClosing) {
          skipStack.push(open.name);
        }
        continue;
      }

      if (!open.selfClosing) {
        skipStack.push(open.name);
      }
      continue;
    }

    pos += 1;
  }

  if (!closedRoot) {
    throw new IconSvgError("No complete <svg>...</svg> element found");
  }

  const childrenHtml = serializeNodes(rootChildren, { count: 0 });
  if (childrenHtml.length === 0) {
    throw new IconSvgError("SVG contains no drawable elements");
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${escapeAttr(viewBox)}" ` +
    `fill="none" stroke="currentColor" stroke-width="2" ` +
    `stroke-linecap="round" stroke-linejoin="round">${childrenHtml}</svg>`
  );
}
