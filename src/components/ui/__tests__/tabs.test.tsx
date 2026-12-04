import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Tabs } from "../Tabs";
import { expectNoAxeViolations } from "@/test/axe";

const TABS = [
  { id: "tokens", label: "Tokens", content: <p>Token panel</p> },
  { id: "components", label: "Components", content: <p>Component panel</p> },
  { id: "themes", label: "Themes", content: <p>Theme panel</p> },
];

describe("Tabs", () => {
  it("shows the first tab by default and switches on click", async () => {
    const user = userEvent.setup();
    render(<Tabs tabs={TABS} />);
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Token panel");
    expect(screen.getByRole("tab", { name: "Tokens" })).toHaveAttribute("aria-selected", "true");
    await user.click(screen.getByRole("tab", { name: "Themes" }));
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Theme panel");
    expect(screen.getByRole("tab", { name: "Themes" })).toHaveAttribute("aria-selected", "true");
  });

  it("supports arrow-key, Home, and End navigation with roving tabindex", async () => {
    const user = userEvent.setup();
    render(<Tabs tabs={TABS} />);
    const tokensTab = screen.getByRole("tab", { name: "Tokens" });
    const componentsTab = screen.getByRole("tab", { name: "Components" });
    const themesTab = screen.getByRole("tab", { name: "Themes" });
    expect(tokensTab).toHaveAttribute("tabindex", "0");
    expect(componentsTab).toHaveAttribute("tabindex", "-1");

    tokensTab.focus();
    await user.keyboard("{ArrowRight}");
    expect(componentsTab).toHaveFocus();
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Component panel");
    await user.keyboard("{ArrowRight}");
    expect(themesTab).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(tokensTab).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(themesTab).toHaveFocus();
    await user.keyboard("{Home}");
    expect(tokensTab).toHaveFocus();
    await user.keyboard("{End}");
    expect(themesTab).toHaveFocus();
  });

  it("honours defaultTab", () => {
    render(<Tabs tabs={TABS} defaultTab="components" />);
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Component panel");
  });

  it("wires tabs to panels with aria-controls", () => {
    render(<Tabs tabs={TABS} />);
    expect(screen.getByRole("tab", { name: "Tokens" })).toHaveAttribute(
      "aria-controls",
      "panel-tokens",
    );
    expect(screen.getByRole("tabpanel")).toHaveAttribute("id", "panel-tokens");
  });

  it("has no axe violations", async () => {
    const { container } = render(<Tabs tabs={TABS} />);
    await expectNoAxeViolations(container);
  });
});
