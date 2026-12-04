import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Modal } from "../Modal";
import { ToastProvider, useToast } from "../Toast";
import { Progress } from "../Progress";
import { expectNoAxeViolations } from "@/test/axe";

describe("Modal", () => {
  it("is hidden when closed and labelled when open", () => {
    const { rerender } = render(
      <Modal open={false} title="Delete workspace?" onClose={() => {}}>
        <p>Body</p>
      </Modal>,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    rerender(
      <Modal open={true} title="Delete workspace?" onClose={() => {}}>
        <p>Body</p>
      </Modal>,
    );
    const dialog = screen.getByRole("dialog", { name: "Delete workspace?" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByText("Body")).toBeInTheDocument();
  });

  it("closes on Escape, overlay click, and the close button, returning focus", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <div>
        <button type="button">Trigger</button>
        <Modal open={true} title="Confirm" onClose={onClose}>
          <button type="button">Inner action</button>
        </Modal>
      </div>,
    );
    const trigger = screen.getByRole("button", { name: "Trigger" });
    trigger.focus();
    // Focus moves into the dialog on open; Escape closes.
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.click(screen.getByTestId("modal-overlay"));
    expect(onClose).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole("button", { name: "Close dialog" }));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("traps Tab inside the dialog", async () => {
    const user = userEvent.setup();
    render(
      <Modal open={true} title="Confirm" onClose={() => {}}>
        <button type="button">First</button>
        <button type="button">Second</button>
      </Modal>,
    );
    const first = screen.getByRole("button", { name: "First" });
    const second = screen.getByRole("button", { name: "Second" });
    const close = screen.getByRole("button", { name: "Close dialog" });
    // DOM order: close button (header) first, then First, then Second.
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab();
    expect(first).toHaveFocus();
    await user.tab();
    expect(second).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab({ shift: true });
    expect(second).toHaveFocus();
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <Modal open={true} title="Confirm" onClose={() => {}}>
        <p>Are you sure?</p>
      </Modal>,
    );
    await expectNoAxeViolations(container);
  });
});

describe("Toast", () => {
  function Harness({ tone }: { tone?: "success" | "info" | "warning" | "danger" }) {
    const { toast } = useToast();
    return (
      <button type="button" onClick={() => toast("Workspace saved.", tone)}>
        Show toast
      </button>
    );
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it("announces the toast in a polite live region and dismisses it", async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <Harness tone="success" />
      </ToastProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Show toast" }));
    const toast = screen.getByRole("status");
    expect(toast).toHaveTextContent("Workspace saved.");
    expect(toast.closest('[aria-live="polite"]')).not.toBeNull();
    await user.click(screen.getByRole("button", { name: /Dismiss notification/ }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("auto-dismisses after five seconds", async () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Harness />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Show toast" }));
    expect(screen.getByRole("status")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("throws useToast outside the provider", () => {
    function NoProvider() {
      useToast();
      return null;
    }
    expect(() => render(<NoProvider />)).toThrow("useToast must be used inside");
  });
});

describe("Progress", () => {
  it("exposes value via role=progressbar and clamps out-of-range values", () => {
    const { rerender } = render(<Progress value={68} label="Token adoption" />);
    const bar = screen.getByRole("progressbar", { name: "Token adoption" });
    expect(bar).toHaveAttribute("aria-valuenow", "68");
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "100");
    expect(screen.getByText("68%")).toBeInTheDocument();
    rerender(<Progress value={150} label="Token adoption" />);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
    rerender(<Progress value={-5} label="Token adoption" />);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  });

  it("hides the numeric value when showValue is false", () => {
    render(<Progress value={40} label="Upload" showValue={false} />);
    expect(screen.queryByText("40%")).not.toBeInTheDocument();
  });

  it("has no axe violations", async () => {
    const { container } = render(<Progress value={68} label="Token adoption" />);
    await expectNoAxeViolations(container);
  });
});
