import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/image", () => ({
  default: ({
    src,
    alt,
    width,
    height,
    className,
  }: {
    src: string;
    alt: string;
    width: number;
    height: number;
    className?: string;
  }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} width={width} height={height} className={className} />
  ),
}));

import { ComparisonViewTemplate, ComparisonViewTemplateSkeleton } from "./ComparisonViewTemplate";
import type { ComparisonViewTemplateProps } from "./ComparisonViewTemplate";

const SITUATIONAL_STATS = {
  sigStrikesLanded: 120,
  sigStrikesAttempted: 200,
  takedownsLanded: 15,
  takedownsAttempted: 25,
  controlTimeSeconds: 300,
  knockdowns: 4,
  sampleSize: 18,
};

const PROPS: ComparisonViewTemplateProps = {
  fighterA: {
    name: "Ilia Topuria",
    slug: "ilia-topuria",
    record: "16-0-0",
    rounds: [
      {
        roundNumber: 1,
        sigStrikesLanded: 42,
        sigStrikesAttempted: 68,
        takedownsLanded: 1,
        knockdowns: 1,
      },
    ],
    situationalStats: SITUATIONAL_STATS,
  },
  fighterB: {
    name: "Max Holloway",
    slug: "max-holloway",
    record: "26-7-0",
    rounds: [
      {
        roundNumber: 1,
        sigStrikesLanded: 55,
        sigStrikesAttempted: 80,
        takedownsLanded: 0,
        knockdowns: 0,
      },
    ],
    situationalStats: { ...SITUATIONAL_STATS, sigStrikesLanded: 210 },
  },
  comparisonRows: [
    { label: "Sig. Strikes", leftValue: 120, rightValue: 210, favored: "right" },
    { label: "Takedowns", leftValue: 15, rightValue: 3, favored: "left" },
  ],
  variant: "interactive",
};

describe("ComparisonViewTemplate", () => {
  it("renders inside a <main> landmark", () => {
    render(<ComparisonViewTemplate {...PROPS} />);
    expect(screen.getByRole("main")).toBeInTheDocument();
  });

  it("renders fighter A name", () => {
    render(<ComparisonViewTemplate {...PROPS} />);
    expect(screen.getByRole("main").textContent).toContain("Ilia Topuria");
  });

  it("renders fighter B name", () => {
    render(<ComparisonViewTemplate {...PROPS} />);
    expect(screen.getByRole("main").textContent).toContain("Max Holloway");
  });

  it("has no axe violations", async () => {
    const { container } = render(<ComparisonViewTemplate {...PROPS} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("ComparisonViewTemplateSkeleton", () => {
  it("renders without crashing", () => {
    const { container } = render(<ComparisonViewTemplateSkeleton />);
    expect(container.firstChild).toBeTruthy();
  });

  it("renders inside a <main> landmark", () => {
    render(<ComparisonViewTemplateSkeleton />);
    expect(screen.getByRole("main")).toBeInTheDocument();
  });

  it("has aria-hidden=true on the skeleton content", () => {
    const { container } = render(<ComparisonViewTemplateSkeleton />);
    expect(container.querySelector("[aria-hidden='true']")).toBeInTheDocument();
  });
});
