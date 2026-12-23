"use client";

import { useEffect, useState } from "react";
import {
  ShoppingBag,
  Clock,
  Trash2,
  Plus,
  Minus,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Bike,
} from "lucide-react";
import { DietMark } from "./DietMark";

export interface CartState {
  empty: boolean;
  restaurant: {
    id: string;
    name: string;
    city: string;
    isOpen: boolean;
  } | null;
  items: Array<{
    dishId: string;
    dishName: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
    vegType: string;
    jainFriendly: boolean;
  }>;
  subtotal: number;
  estimatedEtaMinutes: number | null;
  userBudget: number;
  exceedsUserBudget: boolean;
  exceedsHighValueThreshold: boolean;
}

export interface OrderSummary {
  orderId: string;
  restaurantName: string;
  deliveryAddress: string;
  items: Array<{ dishName: string; quantity: number; lineTotal: number }>;
  totalAmount: number;
  etaMinutes: number;
  status:
    | "PLACED"
    | "ACCEPTED"
    | "PREPARING"
    | "OUT_FOR_DELIVERY"
    | "DELIVERED"
    | "CANCELLED";
  placedAt: string;
}

const ORDER_STEPS: Array<{
  key: Exclude<OrderSummary["status"], "CANCELLED">;
  label: string;
  headline: string;
}> = [
  { key: "PLACED", label: "Placed", headline: "Order placed" },
  { key: "ACCEPTED", label: "Accepted", headline: "Restaurant accepted" },
  { key: "PREPARING", label: "Preparing", headline: "Preparing your food" },
  {
    key: "OUT_FOR_DELIVERY",
    label: "On the way",
    headline: "Out for delivery",
  },
  { key: "DELIVERED", label: "Delivered", headline: "Delivered" },
];

function getRemainingMinutes(placedAtIso: string, etaMinutes: number, nowMs: number) {
  const placedMs = new Date(placedAtIso).getTime();
  if (!Number.isFinite(placedMs)) return etaMinutes;
  const elapsedMin = Math.max(0, (nowMs - placedMs) / 60_000);
  return Math.max(0, Math.ceil(etaMinutes - elapsedMin));
}

export function CartAndOrdersPanel({
  cart,
  orders,
  onRefresh,
}: {
  cart: CartState | null;
  orders: OrderSummary[];
  onRefresh: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [previewConf, setPreviewConf] = useState<{
    confirmationId: string;
    totalAmount: number;
    estimatedEtaMinutes: number | null;
    requiresHighValueConfirmation: boolean;
    warnings: string[];
  } | null>(null);

  // Tick every 15s so the ETA countdown updates smoothly from etaMinutes down to 0 min
  useEffect(() => {
    const hasActive = orders.some(
      (o) => o.status !== "DELIVERED" && o.status !== "CANCELLED"
    );
    if (!hasActive) return;
    const timer = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, [orders]);

  async function updateQty(dishId: string, quantity: number) {
    setBusy(true);
    setError(null);
    setPreviewConf(null);
    try {
      const res = await fetch("/api/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dishId, quantity, mode: "set" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update cart");
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cart update error");
    } finally {
      setBusy(false);
    }
  }

  async function handleClearCart() {
    setBusy(true);
    setError(null);
    setPreviewConf(null);
    try {
      await fetch("/api/cart", { method: "DELETE" });
      onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handlePreviewOrder() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/orders/preview", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to preview order");
      setPreviewConf({
        confirmationId: data.confirmationId,
        totalAmount: data.totalAmount,
        estimatedEtaMinutes: data.estimatedEtaMinutes ?? null,
        requiresHighValueConfirmation: data.requiresHighValueConfirmation,
        warnings: data.warnings ?? [],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Preview failed");
    } finally {
      setBusy(false);
    }
  }

  async function handlePlaceOrder(confirmHighValue = false) {
    if (!previewConf) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmationId: previewConf.confirmationId,
          confirmHighValue,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to place order");
      setPreviewConf(null);
      setNowMs(Date.now());
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Order failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleCancelOrder(orderId: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${orderId}/cancel`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Cannot cancel order");
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cancel failed");
    } finally {
      setBusy(false);
    }
  }

  const itemCount =
    cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;

  return (
    <div className="flex flex-col gap-4 h-full overflow-y-auto clean-scroll pr-0.5">
      {/* Your Bag / Checkout Card */}
      <div className="bg-white rounded-xl border border-[#e6e1d8] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#e6e1d8] flex items-center justify-between">
          <h2 className="font-semibold text-[#1c1917] flex items-center gap-2 text-sm">
            <ShoppingBag className="w-4 h-4 text-[#0f5132]" />
            Your Cart
            {itemCount > 0 && (
              <span className="text-[11px] font-medium bg-[#eaf3ee] text-[#0f5132] px-1.5 py-0.5 rounded tabular-nums">
                {itemCount}
              </span>
            )}
          </h2>
          {cart && !cart.empty && (
            <button
              disabled={busy}
              onClick={handleClearCart}
              className="text-xs text-[#665e54] hover:text-[#b42318] flex items-center gap-1 cursor-pointer transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          )}
        </div>

        <div className="p-4">
          {error && (
            <div className="mb-3 px-3 py-2 rounded-lg bg-[#fef3f2] border border-[#fecdca] text-[#b42318] text-xs font-medium">
              {error}
            </div>
          )}

          {!cart || cart.empty ? (
            <div className="py-7 text-center">
              <p className="text-sm font-medium text-[#44403c]">
                Your cart is empty
              </p>
              <p className="text-xs text-[#78716c] mt-1">
                Ask Genie for dishes in your city to get started.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs pb-2.5 border-b border-dashed border-[#e6e1d8]">
                <div className="min-w-0">
                  <p className="font-semibold text-[#1c1917] truncate">
                    {cart.restaurant?.name}
                  </p>
                  <p className="text-[11px] text-[#665e54]">
                    {cart.restaurant?.city}
                  </p>
                </div>
                {cart.estimatedEtaMinutes !== null && (
                  <span className="inline-flex items-center gap-1 text-[#0f5132] bg-[#eaf3ee] px-2 py-1 rounded-md text-[11px] font-medium tabular-nums shrink-0">
                    <Clock className="w-3 h-3" />
                    {cart.estimatedEtaMinutes} min
                  </span>
                )}
              </div>

              <div className="divide-y divide-[#f3f0ea]">
                {cart.items.map((item) => (
                  <div
                    key={item.dishId}
                    className="py-2.5 flex items-center justify-between gap-2.5 text-xs"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <div className="mt-0.5">
                        <DietMark
                          type={item.vegType}
                          jainFriendly={item.jainFriendly}
                          size="xs"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-[#1c1917] leading-snug">
                          {item.dishName}
                        </p>
                        <p className="text-[#78716c] tabular-nums mt-0.5">
                          ₹{item.unitPrice}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <div className="inline-flex items-center border border-[#bfd8ca] bg-[#eaf3ee]/50 rounded-md overflow-hidden">
                        <button
                          disabled={busy}
                          onClick={() => updateQty(item.dishId, item.quantity - 1)}
                          aria-label={`Decrease quantity of ${item.dishName}`}
                          className="p-1.5 text-[#0f5132] hover:bg-[#eaf3ee] cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="px-2 text-xs font-semibold text-[#0f5132] tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          disabled={busy}
                          onClick={() => updateQty(item.dishId, item.quantity + 1)}
                          aria-label={`Increase quantity of ${item.dishName}`}
                          className="p-1.5 text-[#0f5132] hover:bg-[#eaf3ee] cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      <span className="font-semibold text-[#1c1917] w-12 text-right tabular-nums">
                        ₹{item.lineTotal}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {(cart.exceedsUserBudget || cart.exceedsHighValueThreshold) && (
                <div className="p-2.5 rounded-lg bg-[#fef6e7] border border-[#f5d59c] text-[#92400e] text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    {cart.exceedsHighValueThreshold
                      ? `Order total ₹${cart.subtotal} is above ₹2,000 and will require an extra confirmation.`
                      : `Total ₹${cart.subtotal} is above your ₹${cart.userBudget} budget.`}
                  </div>
                </div>
              )}

              <div className="pt-2.5 border-t border-[#e6e1d8] space-y-1 text-xs">
                <div className="flex items-center justify-between text-[#665e54]">
                  <span>Item total</span>
                  <span className="tabular-nums">₹{cart.subtotal}</span>
                </div>
                <div className="flex items-center justify-between text-sm font-bold text-[#1c1917] pt-1">
                  <span>To pay</span>
                  <span className="tabular-nums">₹{cart.subtotal}</span>
                </div>
              </div>

              {!previewConf ? (
                <button
                  disabled={busy}
                  onClick={handlePreviewOrder}
                  className="w-full bg-[#0f5132] hover:bg-[#0b3d26] disabled:opacity-60 text-white py-2.5 rounded-lg text-xs font-semibold transition cursor-pointer"
                >
                  Review &amp; Place Order
                </button>
              ) : (
                <div className="p-3 rounded-lg bg-[#faf8f5] border border-[#bfd8ca] space-y-2.5">
                  <div className="text-xs text-[#1c1917]">
                    <p className="font-semibold">
                      Ready to place your order —{" "}
                      <span className="tabular-nums">
                        ₹{previewConf.totalAmount}
                      </span>
                    </p>
                    {previewConf.estimatedEtaMinutes !== null && (
                      <p className="text-[#665e54] mt-0.5 tabular-nums">
                        Estimated arrival in {previewConf.estimatedEtaMinutes} min
                      </p>
                    )}
                    {previewConf.warnings.map((w, i) => (
                      <p
                        key={i}
                        className="text-[#92400e] mt-1.5 text-[11px] leading-snug"
                      >
                        • {w}
                      </p>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <button
                      disabled={busy}
                      onClick={() =>
                        handlePlaceOrder(
                          previewConf.requiresHighValueConfirmation
                        )
                      }
                      className="flex-1 bg-[#0f5132] hover:bg-[#0b3d26] text-white py-2 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      {previewConf.requiresHighValueConfirmation
                        ? "Confirm > ₹2,000 & Order"
                        : "Confirm Order"}
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => setPreviewConf(null)}
                      className="px-3 py-2 rounded-lg border border-[#d4cdc0] bg-white text-[#44403c] text-xs font-medium hover:bg-[#f3f0ea] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Live Orders Card */}
      <div className="bg-white rounded-xl border border-[#e6e1d8] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#e6e1d8]">
          <h2 className="font-semibold text-[#1c1917] flex items-center gap-2 text-sm">
            <Bike className="w-4 h-4 text-[#0f5132]" />
            Orders
          </h2>
        </div>

        <div className="p-4">
          {orders.length === 0 ? (
            <p className="text-xs text-[#78716c] py-5 text-center">
              Your placed orders will appear here.
            </p>
          ) : (
            <div className="space-y-3">
              {orders.slice(0, 4).map((ord) => {
                const stepIdx = ORDER_STEPS.findIndex(
                  (s) => s.key === ord.status
                );
                const canCancel =
                  ord.status === "PLACED" ||
                  ord.status === "ACCEPTED" ||
                  ord.status === "PREPARING";
                const remainingMin = getRemainingMinutes(
                  ord.placedAt,
                  ord.etaMinutes,
                  nowMs
                );
                const isActive =
                  ord.status !== "DELIVERED" && ord.status !== "CANCELLED";

                return (
                  <div
                    key={ord.orderId}
                    className="p-3.5 rounded-lg border border-[#e6e1d8] bg-[#faf8f5] space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-[#1c1917] truncate">
                          {ord.restaurantName}
                        </p>
                        <p className="text-[11px] text-[#665e54] tabular-nums mt-0.5">
                          ₹{ord.totalAmount}
                          {isActive ? (
                            <>
                              {" "}
                              ·{" "}
                              <span className="text-[#0f5132] font-medium">
                                {remainingMin} min left
                              </span>
                            </>
                          ) : ord.status === "DELIVERED" ? (
                            <> · 0 min left</>
                          ) : null}
                        </p>
                      </div>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-md whitespace-nowrap ${
                          ord.status === "DELIVERED"
                            ? "bg-[#eaf3ee] text-[#0f5132]"
                            : ord.status === "CANCELLED"
                              ? "bg-[#fef3f2] text-[#b42318]"
                              : "bg-[#fef6e7] text-[#b45309]"
                        }`}
                      >
                        {ord.status === "CANCELLED"
                          ? "Cancelled"
                          : ORDER_STEPS[stepIdx]?.label ?? ord.status}
                      </span>
                    </div>

                    <p className="text-[11px] text-[#57534e] leading-snug">
                      {ord.items
                        .map((i) => `${i.quantity}× ${i.dishName}`)
                        .join(", ")}
                    </p>

                    {ord.status !== "CANCELLED" && (
                      <div className="space-y-1.5 pt-1">
                        <div className="grid grid-cols-5 gap-1">
                          {ORDER_STEPS.map((st, idx) => (
                            <div
                              key={st.key}
                              className={`h-1.5 rounded-full transition-colors ${
                                idx <= stepIdx ? "bg-[#0f5132]" : "bg-[#e6e1d8]"
                              }`}
                            />
                          ))}
                        </div>
                        <div className="grid grid-cols-5 gap-1">
                          {ORDER_STEPS.map((st, idx) => (
                            <p
                              key={st.key}
                              className={`text-[9px] leading-tight text-center ${
                                idx <= stepIdx
                                  ? "text-[#1c1917] font-medium"
                                  : "text-[#8c8479]"
                              }`}
                            >
                              {st.label}
                            </p>
                          ))}
                        </div>
                      </div>
                    )}

                    {ord.status === "DELIVERED" && (
                      <div className="flex items-center gap-1.5 text-[11px] text-[#0f5132] font-medium pt-0.5">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          Delivered to {ord.deliveryAddress}
                        </span>
                      </div>
                    )}

                    {canCancel && (
                      <button
                        disabled={busy}
                        onClick={() => handleCancelOrder(ord.orderId)}
                        className="text-[11px] text-[#b42318] hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3 h-3" />
                        Cancel order
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
