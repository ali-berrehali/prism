import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Button } from "../Button";
import { Badge } from "../Badge";
import { Card } from "../Card";
import { Input } from "../Input";
import { Select } from "../Select";
import { expectNoAxeViolations } from "@/test/axe";

describe("Button", () => {
  it("renders all variants and sizes", () => {
    const { container } = render(
      <div>
        <Button variant="primary">Primary</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="danger" size="lg">
          Danger
        </Button>
        <Button size="sm">Small</Button>
      </div>,
    );
    expect(screen.getByRole("button", { name: "Primary" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Danger" })).toHaveClass("h-12");
    expect(screen.getByRole("button", { name: "Small" })).toHaveClass("h-8");
    expect(container.querySelectorAll("button")).toHaveLength(5);
  });

  it("fires onClick, honours disabled, and is keyboard-activatable", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <div>
        <Button onClick={onClick}>Click me</Button>
        <Button disabled onClick={onClick}>
          Off
        </Button>
      </div>,
    );
    const button = screen.getByRole("button", { name: "Click me" });
    button.focus();
    await user.keyboard("{Enter}");
    expect(onClick).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Off" }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Off" })).toBeDisabled();
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <div>
        <Button>Save</Button>
        <Button variant="danger">Delete</Button>
      </div>,
    );
    await expectNoAxeViolations(container);
  });
});

describe("Badge", () => {
  it("renders every tone", () => {
    render(
      <div>
        <Badge tone="neutral">Neutral</Badge>
        <Badge tone="brand">Brand</Badge>
        <Badge tone="success">Done</Badge>
        <Badge tone="warning">Soon</Badge>
        <Badge tone="danger">Fail</Badge>
        <Badge tone="info">Note</Badge>
      </div>,
    );
    for (const label of ["Neutral", "Brand", "Done", "Soon", "Fail", "Note"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <div>
        <Badge tone="success">Done</Badge>
        <Badge tone="danger">Fail</Badge>
      </div>,
    );
    await expectNoAxeViolations(container);
  });
});

describe("Card", () => {
  it("renders children in a section", () => {
    render(
      <Card>
        <p>Grouped content</p>
      </Card>,
    );
    expect(screen.getByText("Grouped content")).toBeInTheDocument();
  });
});

describe("Input", () => {
  it("associates label, hint, and error with the field", async () => {
    const user = userEvent.setup();
    render(
      <Input
        label="Workspace name"
        hint="Shown to every member."
        placeholder="Acme"
      />,
    );
    const field = screen.getByLabelText("Workspace name");
    expect(field).toHaveAttribute("aria-describedby");
    expect(screen.getByText("Shown to every member.")).toBeInTheDocument();
    await user.type(field, "Acme");
    expect(field).toHaveValue("Acme");
  });

  it("announces errors with aria-invalid and role=alert", () => {
    render(<Input label="Email" error="Enter a valid email address." />);
    const field = screen.getByLabelText("Email");
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid email address.");
  });

  it("has no axe violations, including the error state", async () => {
    const { container } = render(
      <div>
        <Input label="Name" hint="Your full name." />
        <Input label="Email" error="Enter a valid email address." />
      </div>,
    );
    await expectNoAxeViolations(container);
  });
});

describe("Select", () => {
  const options = [
    { value: "light", label: "Light" },
    { value: "dark", label: "Dark" },
    { value: "sunset", label: "Sunset", disabled: true },
  ];

  it("selects an option by keyboard and honours disabled options", async () => {
    const user = userEvent.setup();
    render(
      <Select
        label="Theme"
        placeholder="Choose a theme"
        options={options}
        defaultValue=""
      />,
    );
    const select = screen.getByLabelText("Theme");
    await user.selectOptions(select, "dark");
    expect(select).toHaveValue("dark");
    expect(screen.getByRole("option", { name: "Sunset" })).toBeDisabled();
  });

  it("announces errors", () => {
    render(<Select label="Theme" options={options} error="Pick a theme first." />);
    expect(screen.getByLabelText("Theme")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("Pick a theme first.");
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <Select label="Theme" placeholder="Choose a theme" options={options} defaultValue="" />,
    );
    await expectNoAxeViolations(container);
  });
});
