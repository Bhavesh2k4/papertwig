import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { contrastRatio, relativeLuminance } from "./contrast.ts";
import { checkQrSave, effectiveQrStyle, QrStyle, SaveQrStyleInput } from "./qr.ts";
import {
  colourOfLogo,
  colourProblem,
  isLogoData,
  PLAIN_QR,
  QR_CELLS,
  QR_CORNERS,
  QR_DOTS,
  QR_ERRORS,
  QR_LOGO_SHARE,
  QR_PRESETS,
  renderQrSvg,
} from "./qr-rules.ts";

const create = vi.hoisted(() => ({ spy: vi.fn() }));
vi.mock("qrcode/lib/core/qrcode.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("qrcode/lib/core/qrcode.js")>();
  return {
    ...real,
    create: (...args: Parameters<typeof real.create>) => {
      create.spy(args[1]);
      return real.create(...args);
    },
  };
});

const URL_ = "https://acme.papertwig.link/early-access";
const PNG = "data:image/png;base64,iVBORw0KGgo=";
const LOGO_ID = "0193b0a0-0000-7000-8000-000000000001";

const issues = (input: unknown) => {
  const r = QrStyle.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
};

describe("QrStyle", () => {
  it("accepts the plain code and every preset", () => {
    expect(issues(PLAIN_QR)).toEqual([]);
    for (const p of QR_PRESETS) expect(issues(p.style), p.name).toEqual([]);
  });

  it("refuses light dots on a dark background, even at high contrast", () => {
    expect(issues({ ...PLAIN_QR, dotColor: "#ffffff", background: "#000000" })).toEqual([
      `dotColor: ${QR_ERRORS.inverted}`,
      `cornerColor: ${QR_ERRORS.inverted}`,
    ]);
  });

  it("refuses dots or corners under 7:1", () => {
    // #5a5a5a on white is 6.9:1, #595959 is 7.0:1; #767676 passes AA (4.5:1) but not this.
    expect(issues({ ...PLAIN_QR, cornerColor: "#5a5a5a" })).toEqual([
      `cornerColor: ${QR_ERRORS.contrast}`,
    ]);
    expect(issues({ ...PLAIN_QR, dotColor: "#767676" })).toEqual([
      `dotColor: ${QR_ERRORS.contrast}`,
    ]);
    expect(issues({ ...PLAIN_QR, dotColor: "#595959", cornerColor: "#595959" })).toEqual([]);
  });

  it("lowercases colours and refuses anything but #rrggbb", () => {
    const r = QrStyle.parse({ ...PLAIN_QR, dotColor: "#1E29AA" });
    expect(r.dotColor).toBe("#1e29aa");
    for (const bad of ["#fff", "1e29aa", "#1e29aaff", "red", "rgb(0,0,0)", "#gggggg"]) {
      expect(QrStyle.safeParse({ ...PLAIN_QR, dotColor: bad }).success, bad).toBe(false);
    }
  });

  it("refuses unknown shapes and extra keys keep out", () => {
    expect(QrStyle.safeParse({ ...PLAIN_QR, dots: "hearts" }).success).toBe(false);
    expect(QrStyle.safeParse({ ...PLAIN_QR, corners: "star" }).success).toBe(false);
    expect(QrStyle.parse({ ...PLAIN_QR, url: "https://evil.example" })).not.toHaveProperty("url");
  });

  it("trims the caption and keeps it to 24 characters on one line", () => {
    expect(QrStyle.parse({ ...PLAIN_QR, caption: "  Scan me  " }).caption).toBe("Scan me");
    expect(QrStyle.safeParse({ ...PLAIN_QR, caption: "x".repeat(24) }).success).toBe(true);
    expect(QrStyle.safeParse({ ...PLAIN_QR, caption: "x".repeat(25) }).success).toBe(false);
    expect(QrStyle.safeParse({ ...PLAIN_QR, caption: "a\nb" }).success).toBe(false);
  });

  it("reads a design saved before a logo could fill the code", () => {
    const { logoFill: _, ...old } = PLAIN_QR;
    expect(QrStyle.parse(old)).toEqual(PLAIN_QR);
  });

  it("takes a picture id or null for the logo", () => {
    expect(QrStyle.safeParse({ ...PLAIN_QR, logoId: LOGO_ID }).success).toBe(true);
    expect(QrStyle.safeParse({ ...PLAIN_QR, logoId: "../x" }).success).toBe(false);
  });

  it("never passes a pair that would not scan (any colours)", () => {
    const hex = fc
      .integer({ min: 0, max: 0xffffff })
      .map((n) => `#${n.toString(16).padStart(6, "0")}`);
    fc.assert(
      fc.property(hex, hex, (dot, bg) => {
        const ok = QrStyle.safeParse({
          ...PLAIN_QR,
          dotColor: dot,
          cornerColor: dot,
          background: bg,
        }).success;
        const scans = relativeLuminance(dot) < relativeLuminance(bg) && contrastRatio(dot, bg) >= 7;
        expect(ok).toBe(scans);
        expect(colourProblem(dot, bg) === null).toBe(scans);
      }),
    );
  });

  it("SaveQrStyleInput takes a form id and a style or null", () => {
    expect(SaveQrStyleInput.safeParse({ id: LOGO_ID, style: null }).success).toBe(true);
    expect(SaveQrStyleInput.safeParse({ id: "x", style: null }).success).toBe(false);
  });
});

describe("checkQrSave", () => {
  const ink = QR_PRESETS[1]?.style;

  it("saves a style, and null goes back to the plain code", () => {
    expect(checkQrSave({ id: LOGO_ID, style: ink })).toEqual({
      ok: true,
      id: LOGO_ID,
      style: ink,
    });
    expect(checkQrSave({ id: LOGO_ID, style: null })).toEqual({
      ok: true,
      id: LOGO_ID,
      style: null,
    });
  });

  it("refuses bad input with the first problem's message", () => {
    expect(checkQrSave(null).ok).toBe(false);
    expect(checkQrSave({ id: "not-a-uuid", style: null }).ok).toBe(false);
    expect(checkQrSave({ id: LOGO_ID, style: { ...PLAIN_QR, dotColor: "#ffffff" } })).toEqual({
      ok: false,
      message: QR_ERRORS.inverted,
    });
  });
});

describe("effectiveQrStyle", () => {
  const ink = QR_PRESETS[1]?.style;

  it("gives the saved style", () => {
    expect(effectiveQrStyle(ink)).toEqual(ink);
  });

  it("falls back to the plain code when nothing or something invalid is saved", () => {
    expect(effectiveQrStyle(null)).toEqual(PLAIN_QR);
    expect(effectiveQrStyle(undefined)).toEqual(PLAIN_QR);
    expect(effectiveQrStyle({ ...PLAIN_QR, dotColor: "#ffffff" })).toEqual(PLAIN_QR);
    expect(effectiveQrStyle("nonsense")).toEqual(PLAIN_QR);
  });
});

describe("isLogoData", () => {
  it("takes PNG, JPEG and WebP data URLs only", () => {
    expect(isLogoData(PNG)).toBe(true);
    expect(isLogoData("data:image/jpeg;base64,/9j/4AAQ")).toBe(true);
    expect(isLogoData("data:image/webp;base64,UklGRg==")).toBe(true);
    for (const bad of [
      "data:image/svg+xml;base64,PHN2Zz4=",
      "data:text/html;base64,PGgxPg==",
      "https://acme.papertwig.link/files/x",
      'data:image/png;base64,AA"/><script>',
      "javascript:alert(1)",
    ]) {
      expect(isLogoData(bad), bad).toBe(false);
    }
  });
});

describe("renderQrSvg", () => {
  it("draws a standalone SVG that holds only the form's link", () => {
    const { svg, width, height } = renderQrSvg(URL_, PLAIN_QR);
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg.endsWith("</svg>")).toBe(true);
    expect([width, height]).toEqual([1024, 1024]);
    const urls = svg.match(/https?:\/\/[^\s"<]+/g) ?? [];
    expect(new Set(urls)).toEqual(new Set(["http://www.w3.org/2000/svg", URL_]));
    expect(svg).toContain(`<title>QR code for ${URL_}</title>`);
    expect(svg).not.toContain("<image");
    expect(svg).not.toContain("<text");
  });

  it("keeps a four-module quiet zone", () => {
    const { svg } = renderQrSvg(URL_, PLAIN_QR);
    const [, side] = svg.match(/viewBox="0 0 (\d+) \d+"/) ?? [];
    const d = svg.match(/<path d="([^"]+)"/)?.[1] ?? "";
    const xs = [...d.matchAll(/M(\d+) (\d+)h1v1h-1z/g)].map((m) => Number(m[1]));
    const ys = [...d.matchAll(/M(\d+) (\d+)h1v1h-1z/g)].map((m) => Number(m[2]));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(4);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(4);
    expect(Math.max(...xs)).toBeLessThanOrEqual(Number(side) - 5);
    expect(Math.max(...ys)).toBeLessThanOrEqual(Number(side) - 5);
  });

  it("uses error correction M without a logo and H with one", () => {
    create.spy.mockClear();
    renderQrSvg(URL_, PLAIN_QR);
    expect(create.spy).toHaveBeenLastCalledWith({ errorCorrectionLevel: "M" });
    renderQrSvg(URL_, PLAIN_QR, { logo: PNG });
    expect(create.spy).toHaveBeenLastCalledWith({ errorCorrectionLevel: "H" });
  });

  it("keeps the logo within 22% of the code's width and clears the dots under it", () => {
    const plain = renderQrSvg(URL_, PLAIN_QR, {}).svg;
    const { svg } = renderQrSvg(URL_, PLAIN_QR, { logo: PNG });
    const [, side] = svg.match(/viewBox="0 0 (\d+) /) ?? [];
    const size = Number(side) - 8;
    const w = Number(svg.match(/<image [^>]*width="([\d.]+)"/)?.[1]);
    expect(w).toBeGreaterThan(0);
    expect(w).toBeLessThanOrEqual(size * QR_LOGO_SHARE);
    expect(svg).toContain(`href="${PNG}"`);
    const centre = size / 2 + 4 - 0.5;
    const at = `M${centre} ${centre}h1v1h-1z`;
    expect(svg).not.toContain(at);
    expect(plain.length).toBeGreaterThan(0);
  });

  it("draws no logo from anything but an image data URL", () => {
    create.spy.mockClear();
    for (const logo of ["data:image/svg+xml;base64,PHN2Zz4=", "https://x.test/a.png", null]) {
      expect(renderQrSvg(URL_, PLAIN_QR, { logo }).svg).not.toContain("<image");
    }
    expect(create.spy).not.toHaveBeenCalledWith({ errorCorrectionLevel: "H" });
  });

  it("escapes the caption and grows the picture to fit it", () => {
    const style = QrStyle.parse({ ...PLAIN_QR, caption: `<script>"&'</script>` });
    const { svg, width, height } = renderQrSvg(URL_, style);
    expect(svg).toContain("&lt;script&gt;&quot;&amp;&apos;&lt;/script&gt;");
    expect(svg).not.toContain("<script");
    expect(width).toBe(1024);
    expect(height).toBeGreaterThan(1024);
  });

  it("draws the caption in the background colour on a band of the dot colour", () => {
    const framed = QR_PRESETS.find((p) => p.name === "Framed")?.style ?? PLAIN_QR;
    const { svg } = renderQrSvg(URL_, framed);
    expect(svg).toMatch(new RegExp(`<text [^>]*fill="${framed.background}"[^>]*>Scan me</text>`));
    expect(svg).toContain(`fill="${framed.dotColor}"/><text`);
  });

  it("sets the picture's pixel width", () => {
    const { svg, width } = renderQrSvg(URL_, PLAIN_QR, { pixels: 2048 });
    expect(width).toBe(2048);
    expect(svg).toContain('width="2048" height="2048"');
  });

  it.each(QR_DOTS.flatMap((dots) => QR_CORNERS.map((corners) => [dots, corners] as const)))(
    "draws %s dots with %s corners in their colours",
    (dots, corners) => {
      const style = { ...PLAIN_QR, dots, corners, dotColor: "#111679", cornerColor: "#2c3cde" };
      const { svg } = renderQrSvg(URL_, style);
      expect(svg).toMatch(/<path d="M[^"]+" fill="#111679"/);
      expect(svg.match(/#2c3cde/g)?.length).toBe(6);
      expect(svg).not.toMatch(/NaN|undefined/);
    },
  );

  it("grows the grid for a longer link", () => {
    const short = renderQrSvg("https://a.papertwig.link/x", PLAIN_QR).svg;
    const long = renderQrSvg(`https://acme.papertwig.link/${"a".repeat(200)}`, PLAIN_QR).svg;
    const side = (s: string) => Number(s.match(/viewBox="0 0 (\d+) /)?.[1]);
    expect(side(long)).toBeGreaterThan(side(short));
  });
});

/** A logo's cells: `inside` is the colour of a centred square, see-through around it. */
function logoCells(inside: readonly [number, number, number], share = 0.8) {
  const cells = new Uint8ClampedArray(QR_CELLS * QR_CELLS * 4);
  const edge = (QR_CELLS * (1 - share)) / 2;
  const within = (v: number) => v >= edge && v < QR_CELLS - edge;
  for (let y = 0; y < QR_CELLS; y++) {
    for (let x = 0; x < QR_CELLS; x++) {
      if (within(x) && within(y)) cells.set([...inside, 255], (y * QR_CELLS + x) * 4);
    }
  }
  return cells;
}

describe("a logo as the whole code", () => {
  const style = { ...PLAIN_QR, logoFill: true, dotColor: "#123456", cornerColor: "#654321" };
  const draw = (cells = logoCells([240, 120, 20]), patch = {}) =>
    renderQrSvg(URL_, { ...style, ...patch }, { logo: PNG, cells }).svg;
  const fills = (svg: string) =>
    [...svg.matchAll(/<path d="[^"]+" fill="(#[0-9a-f]{6})"/g)].map((m) => m[1] ?? "");

  it("draws the picture once, under dots dark enough to scan or as light as the background", () => {
    const svg = draw();
    expect(svg.match(/<image /g)?.length).toBe(1);
    expect(svg.indexOf("<image ")).toBeLessThan(svg.indexOf('<path d="'));
    expect(svg).not.toMatch(/NaN|undefined/);
    const used = fills(svg);
    // The logo's own orange, darkened; the dot colour where the logo is see-through.
    expect(used).toContain("#ffffff");
    expect(used).toContain("#123456");
    expect(used.length).toBeGreaterThan(2);
    for (const fill of used.filter((f) => f !== "#ffffff")) {
      expect(contrastRatio(fill, "#ffffff"), fill).toBeGreaterThanOrEqual(7);
    }
  });

  it("scans for any logo colour: every dark dot is 7:1 on the background", () => {
    const byte = fc.integer({ min: 0, max: 255 });
    fc.assert(
      fc.property(byte, byte, byte, (r, g, b) =>
        fills(draw(logoCells([r, g, b], 1))).every(
          (f) => f === "#ffffff" || contrastRatio(f, "#ffffff") >= 7,
        ),
      ),
      { numRuns: 40 },
    );
  });

  it("draws round dots when the dots are round", () => {
    expect(draw()).not.toMatch(/<path d="M[^"]*a0\.4 0\.4/);
    expect(draw(undefined, { dots: "dots" })).toMatch(/<path d="M[^"]*a0\.4 0\.4/);
  });

  it("is the usual code until the logo has loaded, and without one", () => {
    const plain = renderQrSvg(URL_, { ...style, logoFill: false }).svg;
    expect(renderQrSvg(URL_, style).svg).toBe(plain);
    expect(renderQrSvg(URL_, style, { cells: logoCells([0, 0, 0]) }).svg).toBe(plain);
  });
});

describe("colourOfLogo", () => {
  it("gives the largest colour, dark enough for the background", () => {
    const colour = colourOfLogo(logoCells([29, 95, 208]), "#ffffff");
    expect(colour).not.toBeNull();
    expect(colourProblem(colour ?? "", "#ffffff")).toBeNull();
    const blue = Number.parseInt((colour ?? "").slice(5, 7), 16);
    const red = Number.parseInt((colour ?? "").slice(1, 3), 16);
    expect(blue).toBeGreaterThan(red);
  });

  it("gives black for a black logo, and nothing for grey, white or a speck", () => {
    expect(colourOfLogo(logoCells([10, 10, 10]), "#ffffff")).toBe("#0a0a0a");
    expect(colourOfLogo(logoCells([128, 128, 128]), "#ffffff")).toBeNull();
    expect(colourOfLogo(logoCells([255, 255, 255]), "#ffffff")).toBeNull();
    expect(colourOfLogo(logoCells([255, 0, 0], 0.1), "#ffffff")).toBeNull();
  });
});
