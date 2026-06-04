import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Tailwind can't be evaluated in jsdom, so we guard the token *source* instead:
// every required token from UX-DR1..DR9 must be declared in globals.css.
const css = readFileSync(path.resolve(process.cwd(), "app/globals.css"), "utf8");

describe("brand theme tokens (globals.css)", () => {
  it("declares the class-based dark variant for next-themes", () => {
    expect(css).toContain("@custom-variant dark");
  });

  it.each([
    "--color-brand-gold:",
    "--color-brand-gold-soft:",
    "--color-brand-gold-deep:",
    "--color-brand-ink:",
    "--color-paper:",
  ])("declares brand token %s", (token) => {
    expect(css).toContain(token);
  });

  it.each(["--color-success:", "--color-warning:", "--color-danger:", "--color-info:"])(
    "declares functional token %s",
    (token) => {
      expect(css).toContain(token);
    }
  );

  it.each(["--bg:", "--surface:", "--surface-2:", "--text:", "--text-muted:", "--border:"])(
    "declares theme-switching surface token %s",
    (token) => {
      expect(css).toContain(token);
    }
  );

  it.each(["--font-display:", "--font-sans:", "--font-mono:"])(
    "declares font token %s",
    (token) => {
      expect(css).toContain(token);
    }
  );

  it.each([
    "--text-display:",
    "--text-h1:",
    "--text-h2:",
    "--text-h3:",
    "--text-body-lg:",
    "--text-body:",
    "--text-body-sm:",
    "--text-stat:",
    "--text-stat-hero:",
    "--text-mono:",
  ])("declares type-scale token %s", (token) => {
    expect(css).toContain(token);
  });

  describe("prediction palette (AC#3 — no red, no green)", () => {
    const predictionTokens = [
      "--color-prediction-favored:",
      "--color-prediction-other:",
      "--color-prediction-confidence:",
      "--color-prediction-uncertain:",
    ];

    it.each(predictionTokens)("declares %s", (token) => {
      expect(css).toContain(token);
    });

    it("uses no red or green in prediction token VALUES", () => {
      // Pull the value of each prediction declaration and assert it is not a
      // red/green hue. Green: dominant G channel. Red: dominant R with low G/B.
      for (const token of predictionTokens) {
        const match = css.match(new RegExp(`${token}\\s*([^;]+);`));
        expect(match, `value for ${token}`).not.toBeNull();
        const value = match![1].toLowerCase();
        expect(value).not.toMatch(/\b(red|green|lime)\b/);

        const hex = value.match(/#([0-9a-f]{6})/);
        if (hex) {
          const r = parseInt(hex[1].slice(0, 2), 16);
          const g = parseInt(hex[1].slice(2, 4), 16);
          const b = parseInt(hex[1].slice(4, 6), 16);
          const isGreen = g > r + 30 && g > b + 30;
          const isRed = r > g + 60 && r > b + 60;
          expect(isGreen, `${token} -> ${hex[0]} looks green`).toBe(false);
          expect(isRed, `${token} -> ${hex[0]} looks red`).toBe(false);
        }
      }
    });
  });
});
