"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Progress } from "@/components/ui/Progress";
import { Select } from "@/components/ui/Select";
import { Table } from "@/components/ui/Table";
import { Tabs } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/Toast";

type CartItem = {
  id: string;
  name: string;
  price: number;
  quantity: number;
};

const INITIAL_CART: CartItem[] = [
  { id: "pro", name: "Prism Pro licence (1 year)", price: 49, quantity: 1 },
  { id: "poster", name: "Token wall poster", price: 24, quantity: 2 },
  { id: "audit", name: "Accessibility audit (one page)", price: 99, quantity: 1 },
];

const FREE_SHIPPING_OVER = 100;
const SHIPPING_FLAT = 9;

const STEP_LABELS = ["Cart", "Shipping", "Review"] as const;

function money(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

/**
 * Prism Shop checkout — three steps (cart, shipping, review) with a
 * progress bar, a cart table, a validated shipping form, payment
 * tabs, a confirmation modal, and a toast on order. Every control
 * is a system component; totals are computed from the cart state.
 */
export function CheckoutFlow() {
  const { toast } = useToast();
  const [cart, setCart] = useState<CartItem[]>(INITIAL_CART);
  const [step, setStep] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [orderId, setOrderId] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [country, setCountry] = useState("");
  const [method, setMethod] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const shipping = subtotal >= FREE_SHIPPING_OVER || subtotal === 0 ? 0 : SHIPPING_FLAT;
  const total = subtotal + shipping;

  function changeQuantity(id: string, delta: number): void {
    setCart((current) =>
      current
        .map((item) =>
          item.id === id
            ? { ...item, quantity: Math.max(0, item.quantity + delta) }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
  }

  function validateShipping(): boolean {
    const next: Record<string, string> = {};
    if (!fullName.trim()) next.fullName = "Full name is required.";
    if (!email.trim()) next.email = "Email is required.";
    else if (!email.includes("@")) next.email = "Enter a valid email address.";
    if (!address.trim()) next.address = "Street address is required.";
    if (!country) next.country = "Choose a country.";
    if (!method) next.method = "Choose a shipping method.";
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  function placeOrder(): void {
    const id = `PR-${String(Date.now()).slice(-6)}`;
    setOrderId(id);
    setConfirmOpen(false);
    toast(`Order ${id} placed. Thank you for shopping with Prism Shop.`, "success");
  }

  if (orderId) {
    return (
      <Card>
        <div className="flex flex-col gap-3">
          <p>
            <Badge tone="success">Order confirmed</Badge>
          </p>
          <h2 className="text-xl font-semibold">Thank you, {fullName || "shopper"}!</h2>
          <p className="text-ink-muted">
            Order {orderId} is on its way to {address}
            {country ? `, ${country}` : ""}. A receipt was sent to {email}.
            Total charged: {money(total)}.
          </p>
          <div>
            <Button
              variant="secondary"
              onClick={() => {
                setCart(INITIAL_CART);
                setStep(0);
                setOrderId(null);
              }}
            >
              Start a new order
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <p>
          <Badge tone="brand">
            Step {step + 1} of {STEP_LABELS.length}: {STEP_LABELS[step]}
          </Badge>
        </p>
        <Progress
          value={((step + 1) / STEP_LABELS.length) * 100}
          label="Checkout progress"
        />
      </div>

      {step === 0 && (
        <section aria-labelledby="cart-heading" className="flex flex-col gap-4">
          <h2 id="cart-heading" className="text-xl font-semibold">
            Your cart
          </h2>
          {cart.length === 0 ? (
            <Card>
              <p className="text-ink-muted">
                Your cart is empty. Add items to continue to checkout.
              </p>
            </Card>
          ) : (
            <Card>
              <Table
                caption="Shopping cart"
                columns={[
                  { key: "name", header: "Item", sortable: true },
                  {
                    key: "price",
                    header: "Price",
                    sortable: true,
                    render: (row) => money(Number(row.price)),
                  },
                  {
                    key: "quantity",
                    header: "Quantity",
                    render: (row) => (
                      <span className="inline-flex items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-label={`Decrease quantity of ${row.name}`}
                          onClick={() => changeQuantity(String(row.id), -1)}
                        >
                          −
                        </Button>
                        <span aria-label={`Quantity of ${row.name}`}>
                          {String(row.quantity)}
                        </span>
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-label={`Increase quantity of ${row.name}`}
                          onClick={() => changeQuantity(String(row.id), 1)}
                        >
                          +
                        </Button>
                      </span>
                    ),
                  },
                  {
                    key: "lineTotal",
                    header: "Total",
                    render: (row) =>
                      money(Number(row.price) * Number(row.quantity)),
                  },
                ]}
                rows={cart}
                rowKey="name"
                getRowId={(row) => String(row.id)}
              />
              <dl className="mt-4 flex flex-col gap-1 text-sm">
                <div className="flex justify-between">
                  <dt className="text-ink-muted">Subtotal</dt>
                  <dd>{money(subtotal)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink-muted">
                    Shipping {shipping === 0 ? "(free over $100)" : ""}
                  </dt>
                  <dd>{shipping === 0 ? "Free" : money(shipping)}</dd>
                </div>
                <div className="flex justify-between border-t border-line pt-2 text-base font-semibold">
                  <dt>Total</dt>
                  <dd>{money(total)}</dd>
                </div>
              </dl>
            </Card>
          )}
          <div>
            <Button disabled={cart.length === 0} onClick={() => setStep(1)}>
              Continue to shipping
            </Button>
          </div>
        </section>
      )}

      {step === 1 && (
        <section aria-labelledby="shipping-heading" className="flex flex-col gap-4">
          <h2 id="shipping-heading" className="text-xl font-semibold">
            Shipping details
          </h2>
          <Card>
            <div className="flex max-w-md flex-col gap-4">
              <Input
                label="Full name"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                error={errors.fullName}
                autoComplete="name"
              />
              <Input
                label="Email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                error={errors.email}
                hint="Your receipt goes here."
                autoComplete="email"
              />
              <Input
                label="Street address"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                error={errors.address}
                autoComplete="street-address"
              />
              <Select
                label="Country"
                value={country}
                onChange={(event) => setCountry(event.target.value)}
                error={errors.country}
                placeholder="Choose a country"
                options={[
                  { value: "algeria", label: "Algeria" },
                  { value: "turkey", label: "Turkey" },
                  { value: "united-states", label: "United States" },
                  { value: "france", label: "France" },
                ]}
              />
              <Select
                label="Shipping method"
                value={method}
                onChange={(event) => setMethod(event.target.value)}
                error={errors.method}
                placeholder="Choose a shipping method"
                options={[
                  { value: "standard", label: "Standard (5–7 days)" },
                  { value: "express", label: "Express (2–3 days)" },
                ]}
              />
            </div>
          </Card>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setStep(0)}>
              Back to cart
            </Button>
            <Button
              onClick={() => {
                if (validateShipping()) setStep(2);
              }}
            >
              Continue to review
            </Button>
          </div>
        </section>
      )}

      {step === 2 && (
        <section aria-labelledby="review-heading" className="flex flex-col gap-4">
          <h2 id="review-heading" className="text-xl font-semibold">
            Review and pay
          </h2>
          <Card>
            <dl className="flex flex-col gap-1 text-sm">
              <div className="flex justify-between">
                <dt className="text-ink-muted">Ship to</dt>
                <dd>
                  {fullName} — {address}, {country}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-muted">Items</dt>
                <dd>
                  {cart.reduce((sum, item) => sum + item.quantity, 0)} item(s)
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-muted">Shipping</dt>
                <dd>{shipping === 0 ? "Free" : money(shipping)}</dd>
              </div>
              <div className="flex justify-between border-t border-line pt-2 text-base font-semibold">
                <dt>Total</dt>
                <dd>{money(total)}</dd>
              </div>
            </dl>
          </Card>
          <Card>
            <Tabs
              tabs={[
                {
                  id: "card",
                  label: "Pay by card",
                  content: (
                    <div className="flex max-w-md flex-col gap-4">
                      <Input
                        label="Card number"
                        inputMode="numeric"
                        placeholder="4242 4242 4242 4242"
                        autoComplete="cc-number"
                      />
                      <Input
                        label="Name on card"
                        autoComplete="cc-name"
                        placeholder={fullName || "Full name"}
                      />
                      <p className="text-sm text-ink-muted">
                        Demo only — no card is charged and nothing is sent
                        anywhere.
                      </p>
                    </div>
                  ),
                },
                {
                  id: "cod",
                  label: "Cash on delivery",
                  content: (
                    <p className="text-sm text-ink-muted">
                      Pay in cash when your order arrives. No card details
                      needed.
                    </p>
                  ),
                },
              ]}
            />
          </Card>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setStep(1)}>
              Back to shipping
            </Button>
            <Button onClick={() => setConfirmOpen(true)}>
              Place order — {money(total)}
            </Button>
          </div>
          <Modal
            open={confirmOpen}
            title="Confirm your order?"
            onClose={() => setConfirmOpen(false)}
          >
            <p>
              {cart.reduce((sum, item) => sum + item.quantity, 0)} item(s),
              total {money(total)}, shipping to {address}, {country}.
            </p>
            <div className="mt-4 flex gap-2">
              <Button onClick={placeOrder}>Confirm order</Button>
              <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
                Cancel
              </Button>
            </div>
          </Modal>
        </section>
      )}
    </div>
  );
}
