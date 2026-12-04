import { ToastProvider } from "@/components/ui/Toast";
import { CheckoutFlow } from "./CheckoutFlow";

/**
 * Second demo product — "Prism Shop checkout", a checkout flow built
 * ONLY from system components and token utilities. It proves the
 * system composes beyond Pulseboard: same components, a different
 * product, no custom styles, no hardcoded colours.
 */
export default function CheckoutPage() {
  return (
    <div className="flex max-w-4xl flex-col gap-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold">Prism Shop — checkout</h1>
        <p className="text-lg text-ink-muted">
          A second demo product on the same system: cart, shipping,
          payment, and review — Table, Input, Select, Tabs, Modal,
          Toast, Progress, Badge, Card, and Button only. Switch the
          theme and the shop re-skins with the rest of the app.
        </p>
      </header>
      <ToastProvider>
        <CheckoutFlow />
      </ToastProvider>
    </div>
  );
}
