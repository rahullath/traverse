import React from "react";
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { NetworkBanner } from "@/components/tv/NetworkBanner";

describe("the iPhone home screen hint", () => {
  it("shows both icons to look for, and still reads properly without them", () => {
    const { container } = render(<NetworkBanner variant="ios-install" onDismiss={() => {}} />);
    const icons = container.querySelectorAll("svg");
    expect(icons).toHaveLength(2);
    icons.forEach((i) => expect(i.getAttribute("aria-hidden")).toBe("true"));
    expect(container.textContent!.replace(/\s+/g, " ")).toContain("Tap Share, then Add to Home Screen.");
  });
});
