import { describe, expect, it } from "vitest";
import { IconSvgError, sanitizeIconSvg } from "./iconSvg";

const EXPECTED_PREFIX =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">';

describe("sanitizeIconSvg", () => {
  it("normalizes a lucide-like icon and drops presentation attributes on children", () => {
    const input = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="red" stroke="#000" stroke-width="1.5" class="icon" id="wallet">
      <path d="M3 7h18v10H3z" fill="blue" stroke="green" stroke-width="3" class="p" id="p1" transform="rotate(10)"/>
      <circle cx="16" cy="12" r="1.5" fill="currentColor" stroke="none"/>
    </svg>`;

    const result = sanitizeIconSvg(input);

    expect(result).toBe(
      `${EXPECTED_PREFIX}<path d="M3 7h18v10H3z"/><circle cx="16" cy="12" r="1.5"/></svg>`,
    );
  });

  it("extracts an SVG wrapped in markdown svg fences with prose before and after", () => {
    const input = [
      "Sure! Here is a clean line icon for your category:",
      "",
      "```svg",
      '<svg viewBox="0 0 24 24">',
      '  <path d="M4 12h16" />',
      "</svg>",
      "```",
      "",
      "Let me know if you want a different stroke.",
    ].join("\n");

    expect(sanitizeIconSvg(input)).toBe(`${EXPECTED_PREFIX}<path d="M4 12h16"/></svg>`);
  });

  it("extracts only the first svg when multiple svgs are present", () => {
    const input =
      '<svg><circle cx="12" cy="12" r="5"/></svg><svg><rect x="2" y="2" width="20" height="20"/></svg>';

    expect(sanitizeIconSvg(input)).toBe(`${EXPECTED_PREFIX}<circle cx="12" cy="12" r="5"/></svg>`);
  });

  it("serializes all allowed leaf elements with attributes in the canonical order", () => {
    const input = `<svg viewBox="0 0 24 24">
      <path d="M1 1L2 2"/>
      <circle r="4" cy="10" cx="8"/>
      <ellipse ry="3" rx="6" cy="12" cx="12"/>
      <line y2="20" x2="18" y1="4" x1="2"/>
      <polyline points="0,0 10,10 20,0"/>
      <polygon points="12,2 22,22 2,22"/>
      <rect ry="2" rx="1" height="10" width="14" y="6" x="5"/>
    </svg>`;

    expect(sanitizeIconSvg(input)).toBe(
      `${EXPECTED_PREFIX}` +
        `<path d="M1 1L2 2"/>` +
        `<circle cx="8" cy="10" r="4"/>` +
        `<ellipse cx="12" cy="12" rx="6" ry="3"/>` +
        `<line x1="2" y1="4" x2="18" y2="20"/>` +
        `<polyline points="0,0 10,10 20,0"/>` +
        `<polygon points="12,2 22,22 2,22"/>` +
        `<rect x="5" y="6" width="14" height="10" rx="1" ry="2"/>` +
        `</svg>`,
    );
  });

  it("allows line with no attributes since all line coordinates default to 0", () => {
    expect(sanitizeIconSvg("<svg><line/></svg>")).toBe(`${EXPECTED_PREFIX}<line/></svg>`);
  });

  it("removes script, event handlers, style, href, xlink:href, dangerous elements, comments, and CDATA", () => {
    const input = `<svg viewBox="0 0 24 24" onload="alert(1)" style="background:url(x)" href="https://evil.example" xlink:href="javascript:alert(1)">
      <!-- <path d="M0 0"/> secret comment -->
      <![CDATA[<path d="M1 1"/>]]>
      <?xml-stylesheet type="text/css" href="evil.css"?>
      <!DOCTYPE svg [<!ENTITY xxe "evil">]>
      <script>alert(1); const fake = '<path d="M9 9"/>';</script>
      <style>path { fill: red; }</style>
      <foreignObject width="24" height="24"><div><path d="M2 2"/></div></foreignObject>
      <image href="https://evil.example/a.png" width="24" height="24"/>
      <use xlink:href="#evil"/>
      <a href="javascript:alert(1)"><path d="M3 3"/></a>
      <text x="0" y="12">hello</text>
      <defs><path d="M4 4"/></defs>
      <animate attributeName="x" from="0" to="10"/>
      <animateTransform attributeName="transform" type="rotate"/>
      <set attributeName="fill" to="red"/>
      <title>Evil Title</title>
      <desc>Evil Desc</desc>
      <metadata><custom/></metadata>
      <polygon points="12,2 22,22 2,22" onclick="alert(2)" onload="alert(3)" style="color:red" href="x" xlink:href="y"/>
    </svg>`;

    const result = sanitizeIconSvg(input);

    expect(result).toBe(`${EXPECTED_PREFIX}<polygon points="12,2 22,22 2,22"/></svg>`);
    expect(result.toLowerCase()).not.toContain("script");
    expect(result.toLowerCase()).not.toMatch(/\bon[a-z]+\s*=/);
    expect(result.toLowerCase()).not.toContain("href");
    expect(result.toLowerCase()).not.toContain("style");
    expect(result).not.toContain("<!--");
    expect(result.toLowerCase()).not.toContain("cdata");
    expect(result.toLowerCase()).not.toContain("foreignobject");
  });

  it("drops path when d contains javascript: or other disallowed characters", () => {
    const input = `<svg>
      <path d="javascript:alert(1)"/>
      <path d="M0 0; alert(1)"/>
      <path d="M1 2L3 4"/>
    </svg>`;

    expect(sanitizeIconSvg(input)).toBe(`${EXPECTED_PREFIX}<path d="M1 2L3 4"/></svg>`);
  });

  it("drops path when d exceeds 4000 characters and keeps path at 4000 characters", () => {
    const exact = "M" + "1".repeat(3999);
    const tooLong = "M" + "1".repeat(4000);
    const input = `<svg><path d="${tooLong}"/><path d="${exact}"/></svg>`;

    expect(sanitizeIconSvg(input)).toBe(`${EXPECTED_PREFIX}<path d="${exact}"/></svg>`);
  });

  it("drops polyline and polygon when points contain disallowed characters", () => {
    const input = `<svg>
      <polyline points="0,0 url(evil)"/>
      <polygon points="javascript:1"/>
      <polygon points="1 2 3 4"/>
    </svg>`;

    expect(sanitizeIconSvg(input)).toBe(`${EXPECTED_PREFIX}<polygon points="1 2 3 4"/></svg>`);
  });

  it("keeps nested g elements up to depth 4 and drops g deeper than depth 4", () => {
    const input = `<svg>
      <g id="g1" transform="translate(1,1)">
        <g>
          <g>
            <g>
              <path d="M1 1"/>
              <g><path d="M9 9"/></g>
            </g>
          </g>
        </g>
      </g>
    </svg>`;

    expect(sanitizeIconSvg(input)).toBe(
      `${EXPECTED_PREFIX}<g><g><g><g><path d="M1 1"/></g></g></g></g></svg>`,
    );
  });

  it("drops empty g elements including groups that become empty after filtering", () => {
    const input = `<svg>
      <g></g>
      <g><g><script>alert(1)</script><path d="bad!"/></g></g>
      <g><circle r="5"/></g>
    </svg>`;

    expect(sanitizeIconSvg(input)).toBe(`${EXPECTED_PREFIX}<g><circle r="5"/></g></svg>`);
  });

  it("drops invalid numeric attributes while preserving valid trimmed and negative numbers", () => {
    const input = `<svg>
      <rect x=" -2.5 " y="10px" width="16" height=" 12.25 " rx="abc" ry="1e2"/>
      <circle cx="bad" cy="12" r="5"/>
    </svg>`;

    expect(sanitizeIconSvg(input)).toBe(
      `${EXPECTED_PREFIX}<rect x="-2.5" width="16" height="12.25"/><circle cy="12" r="5"/></svg>`,
    );
  });

  it("drops elements missing any required attribute", () => {
    const input = `<svg>
      <path/>
      <path d="   "/>
      <circle cx="12" cy="12"/>
      <circle cx="12" cy="12" r="5px"/>
      <ellipse cx="12" cy="12" rx="4"/>
      <ellipse cx="12" cy="12" ry="4"/>
      <polyline/>
      <polygon points="   "/>
      <rect x="0" y="0" width="10"/>
      <rect x="0" y="0" height="10"/>
      <rect width="8" height="6"/>
    </svg>`;

    expect(sanitizeIconSvg(input)).toBe(`${EXPECTED_PREFIX}<rect width="8" height="6"/></svg>`);
  });

  it("keeps a valid non-24 viewBox and formats numbers to at most 3 decimal places", () => {
    const input = '<svg viewBox=" -4.000, 0.5000, 32.1236, 16.0 "><path d="M0 0L10 10"/></svg>';

    expect(sanitizeIconSvg(input)).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 0.5 32.124 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M0 0L10 10"/></svg>',
    );
  });

  it("falls back to default 0 0 24 24 viewBox when viewBox is invalid", () => {
    const invalidViewBoxes = [
      "0 0 24",
      "0 0 24 24 0",
      "0 0 24px 24px",
      "0 0 -24 24",
      "0 0 0 24",
      "0,,24,24",
      "javascript:alert(1)",
      "",
    ];

    for (const vb of invalidViewBoxes) {
      const result = sanitizeIconSvg(`<svg viewBox="${vb}"><path d="M0 0"/></svg>`);
      expect(result, `viewBox="${vb}"`).toBe(`${EXPECTED_PREFIX}<path d="M0 0"/></svg>`);
    }
  });

  it("throws IconSvgError when nothing drawable remains", () => {
    expect(() => sanitizeIconSvg("<svg></svg>")).toThrow(IconSvgError);
    expect(() => sanitizeIconSvg("<svg viewBox='0 0 24 24'/>")).toThrow(IconSvgError);
    expect(() => sanitizeIconSvg("<svg><script>alert(1)</script><g></g></svg>")).toThrow(
      IconSvgError,
    );
    expect(() => sanitizeIconSvg('<svg><path d="javascript:void(0)"/></svg>')).toThrow(
      IconSvgError,
    );
  });

  it("throws IconSvgError when no svg element is found", () => {
    expect(() => sanitizeIconSvg("")).toThrow(IconSvgError);
    expect(() => sanitizeIconSvg("Just some plain text without icons.")).toThrow(IconSvgError);
    expect(() => sanitizeIconSvg("<svgicon><path d='M0 0'/></svgicon>")).toThrow(IconSvgError);
    expect(() => sanitizeIconSvg("<svg><path d='M0 0'/>")).toThrow(IconSvgError);
  });

  it("throws IconSvgError when input exceeds 20000 characters and allows exactly 20000", () => {
    const base = '<svg><path d="M0 0"/></svg>';
    const exactInput = " ".repeat(20_000 - base.length) + base;
    expect(exactInput.length).toBe(20_000);
    expect(sanitizeIconSvg(exactInput)).toBe(`${EXPECTED_PREFIX}<path d="M0 0"/></svg>`);

    const overInput = " " + exactInput;
    expect(overInput.length).toBe(20_001);
    expect(() => sanitizeIconSvg(overInput)).toThrow(IconSvgError);
  });

  it("caps output at 64 elements when 70 paths are provided", () => {
    const paths = Array.from({ length: 70 }, (_, i) => `<path d="M${i} 0"/>`).join("");
    const result = sanitizeIconSvg(`<svg>${paths}</svg>`);

    const matches = result.match(/<path d="M\d+ 0"\/>/g) ?? [];
    expect(matches).toHaveLength(64);
    expect(matches[0]).toBe('<path d="M0 0"/>');
    expect(matches[63]).toBe('<path d="M63 0"/>');
  });

  it("does not emit an empty trailing g when the 64-element cap is reached", () => {
    const paths = Array.from({ length: 63 }, (_, i) => `<path d="M${i} 0"/>`).join("");
    const result = sanitizeIconSvg(`<svg>${paths}<g><path d="M99 0"/></g></svg>`);

    expect(result).not.toContain("<g>");
    expect(result).not.toContain("M99 0");
    expect(result.match(/<path /g)).toHaveLength(63);
  });

  it("tolerates uppercase tags, single quotes, unquoted values, whitespace, explicit closing tags, and namespaced root attrs", () => {
    const input = `<SVG
      xmlns="http://www.w3.org/2000/svg"
      xmlns:xlink="http://www.w3.org/1999/xlink"
      VIEWBOX='0 0 32 32'
    >
      <PATH D='M1 2 L3 4'></PATH>
      <CIRCLE CX=16 CY=16 R=8 />
      <G>
        <LINE x1=0 y1=0 x2=32 y2=32></LINE>
      </G>
    </SVG>`;

    expect(sanitizeIconSvg(input)).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M1 2 L3 4"/>' +
        '<circle cx="16" cy="16" r="8"/>' +
        '<g><line x1="0" y1="0" x2="32" y2="32"/></g>' +
        "</svg>",
    );
  });

  it("drops nested svg elements and their content without prematurely closing the root svg", () => {
    const input = `<svg viewBox="0 0 24 24">
      <svg><script>alert(1)</script><path d="M9 9"/></svg>
      <path d="M2 2"/>
    </svg>`;

    expect(sanitizeIconSvg(input)).toBe(`${EXPECTED_PREFIX}<path d="M2 2"/></svg>`);
  });

  it("drops disallowed children inside explicit leaf tags while keeping the valid leaf", () => {
    const input =
      '<svg><path d="M0 0L24 24"><script>alert(1)</script><animate attributeName="d"/></path></svg>';

    expect(sanitizeIconSvg(input)).toBe(`${EXPECTED_PREFIX}<path d="M0 0L24 24"/></svg>`);
  });

  it("rejects entity-encoded injection attempts in attribute values", () => {
    const input =
      '<svg><path d="M0 0&#34; onload=&#34;alert(1)"/><circle cx="12" cy="12" r="5"/></svg>';

    expect(sanitizeIconSvg(input)).toBe(`${EXPECTED_PREFIX}<circle cx="12" cy="12" r="5"/></svg>`);
  });

  it("handles deeply nested disallowed tags without leaking inner drawables", () => {
    const input =
      '<svg><defs><defs><path d="M1 1"/></defs><path d="M2 2"/></defs><circle r="3"/></svg>';

    expect(sanitizeIconSvg(input)).toBe(`${EXPECTED_PREFIX}<circle r="3"/></svg>`);
  });

  it("handles script/style stripping accurately when Unicode chars like Turkish İ precede the SVG", () => {
    const input =
      'İşte simgeniz:\n<svg><script>alert(1)</script><style>path{fill:red}</style><path d="M2 2L22 22"/></svg>';

    expect(sanitizeIconSvg(input)).toBe(`${EXPECTED_PREFIX}<path d="M2 2L22 22"/></svg>`);
  });
});
