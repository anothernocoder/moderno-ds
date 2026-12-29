import { Alert, Button, Card, Divider, Skeleton } from "@moderno-ui/react";

export interface OrderItemImage {
  src: string;
  alt: string;
}

export interface OrderItem {
  id: string;
  name: string;
  price: string;
  quantity: number;
  options?: string;
  href?: string;
  image?: OrderItemImage;
}

export interface OrderTotal {
  label: string;
  amount: string;
}

const sampleItems: OrderItem[] = [
  {
    id: "stoneware-mug",
    name: "Stoneware mug",
    price: "€56",
    quantity: 2,
    options: "Sage · 350 ml",
    href: "#",
  },
  {
    id: "serving-bowl",
    name: "Serving bowl",
    price: "€46",
    quantity: 1,
    options: "Oat · Large",
    href: "#",
  },
  { id: "bud-vase", name: "Bud vase", price: "€32", quantity: 1, options: "Charcoal", href: "#" },
];

const sampleTotals: OrderTotal[] = [
  { label: "Subtotal", amount: "€134" },
  { label: "Shipping", amount: "€6" },
  { label: "Taxes", amount: "€28" },
];

const sampleTotal = "€168";

export interface OrderSummaryProps {
  heading?: string;
  items?: OrderItem[];
  totals?: OrderTotal[];
  total?: string;
  error?: string;
  loading?: boolean;
  disabled?: boolean;
  onRetry?: () => void;
}

export function OrderSummary({
  heading = "Order summary",
  items,
  totals,
  total,
  error,
  loading = false,
  disabled = false,
  onRetry,
}: OrderSummaryProps) {
  const shownItems = items ?? sampleItems;
  const shownTotals = totals ?? (items === undefined ? sampleTotals : []);
  const shownTotal = total ?? (items === undefined ? sampleTotal : undefined);

  return (
    <section className="@container moderno-block-order-summary text-foreground">
      <div className="grid gap-8 px-[var(--section-gutter,--spacing(4))] py-[var(--section-space,--spacing(12))] @lg:py-[var(--section-space,--spacing(16))]">
        <h2 className="font-serif text-heading-sm text-balance @md:text-heading">{heading}</h2>

        {error ? (
          <Alert.Root variant="error">
            <Alert.Content>
              <Alert.Title>{error}</Alert.Title>
              <Alert.Description>
                Your order has not changed. Try again in a moment.
              </Alert.Description>
              <Alert.Action>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled}
                  onClick={onRetry}
                >
                  Try again
                </Button>
              </Alert.Action>
            </Alert.Content>
          </Alert.Root>
        ) : loading ? (
          <div
            role="status"
            aria-busy="true"
            className="relative grid divide-y divide-border border-y border-border"
          >
            <span className="sr-only">Loading your order…</span>
            {[0, 1, 2].map((key) => (
              <div key={key} aria-hidden="true" className="flex gap-4 py-5 @sm:gap-6">
                <Skeleton
                  shape="rect"
                  className="size-16 shrink-0 rounded-lg @sm:size-20 @md:size-24"
                />
                <div className="grid flex-1 content-start gap-3">
                  <Skeleton shape="text" className="w-1/2" />
                  <Skeleton shape="text" className="w-1/3" />
                </div>
              </div>
            ))}
          </div>
        ) : shownItems.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-ui-md text-muted-foreground">
            Your order is empty.
          </p>
        ) : (
          <div className="grid gap-8 @lg:grid-cols-3 @lg:items-start @lg:gap-10">
            <ul className="divide-y divide-border border-y border-border @lg:col-span-2">
              {shownItems.map((item) => (
                <li
                  key={item.id}
                  className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1 py-5 @sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] @sm:gap-x-6"
                >
                  <div className="relative row-span-2 size-16 overflow-hidden rounded-lg bg-muted @sm:row-span-1 @sm:size-20 @md:size-24">
                    {item.image ? (
                      <img
                        src={item.image.src}
                        alt={item.image.alt}
                        className="absolute inset-0 size-full object-cover"
                      />
                    ) : null}
                  </div>
                  <div className="col-start-2 row-start-1 grid min-w-0 content-start gap-1 self-baseline">
                    <h3 className="text-body font-medium text-balance">
                      {item.href ? (
                        <a
                          className="rounded-sm text-foreground underline-offset-4 transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-disabled:cursor-not-allowed aria-disabled:text-muted-foreground aria-disabled:no-underline"
                          href={disabled ? undefined : item.href}
                          role={disabled ? "link" : undefined}
                          aria-disabled={disabled || undefined}
                        >
                          {item.name}
                        </a>
                      ) : (
                        item.name
                      )}
                    </h3>
                    {item.options ? (
                      <p className="text-ui-md text-muted-foreground">{item.options}</p>
                    ) : null}
                  </div>
                  <p className="col-start-2 row-start-2 self-baseline text-ui-md text-muted-foreground tabular-nums @sm:col-start-3 @sm:row-start-1">
                    Qty {item.quantity}
                  </p>
                  <p className="col-start-3 row-start-1 self-baseline text-end text-body font-medium tabular-nums @sm:col-start-4">
                    {item.price}
                  </p>
                </li>
              ))}
            </ul>

            {shownTotals.length > 0 || shownTotal ? (
              <Card.Root variant="muted">
                <Card.Content className="grid gap-4">
                  {shownTotals.length > 0 ? (
                    <dl className="grid gap-3">
                      {shownTotals.map((row) => (
                        <div key={row.label} className="flex items-baseline justify-between gap-4">
                          <dt className="text-ui-md text-muted-foreground">{row.label}</dt>
                          <dd className="text-ui-md tabular-nums">{row.amount}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : null}
                  {shownTotals.length > 0 && shownTotal ? <Divider /> : null}
                  {shownTotal ? (
                    <dl className="flex items-baseline justify-between gap-4">
                      <dt className="text-body font-semibold">Total</dt>
                      <dd className="text-body-lg font-semibold tabular-nums">{shownTotal}</dd>
                    </dl>
                  ) : null}
                </Card.Content>
              </Card.Root>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}
