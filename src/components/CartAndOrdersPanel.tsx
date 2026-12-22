"use client";

import { useState } from "react";
import {
  ShoppingBag,
  Clock,
  Trash2,
  Plus,
  Minus,
  AlertTriangle,
  CheckCircle2,
  Package,
  XCircle,
} from "lucide-react";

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

const ORDER_STEPS = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;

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
  const [previewConf, setPreviewConf] = useState<{
    confirmationId: string;
    totalAmount: number;
    requiresHighValueConfirmation: boolean;
    warnings: string[];
  } | null>(null);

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

  return (
    <div className="flex flex-col gap-4 h-full overflow-y-auto">
      {/* Live Cart Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
            <ShoppingBag className="w-4 h-4 text-orange-500" />
            Live Cart
          </h2>
          {cart && !cart.empty && (
            <button
              disabled={busy}
              onClick={handleClearCart}
              className="text-xs text-slate-500 hover:text-red-600 flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          )}
        </div>

        {error && (
          <div className="mb-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
            {error}
          </div>
        )}

        {!cart || cart.empty ? (
          <div className="py-6 text-center text-xs text-slate-500">
            Your cart is empty. Ask Genie to search dishes or add something!
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs bg-orange-50 text-orange-900 px-3 py-2 rounded-lg">
              <span className="font-semibold">{cart.restaurant?.name}</span>
              {cart.estimatedEtaMinutes !== null && (
                <span className="inline-flex items-center gap-1 text-orange-700 font-medium">
                  <Clock className="w-3.5 h-3.5" />
                  {cart.estimatedEtaMinutes} min ETA
                </span>
              )}
            </div>

            <div className="divide-y divide-slate-100">
              {cart.items.map((item) => (
                <div
                  key={item.dishId}
                  className="py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 truncate">
                      {item.dishName}
                    </p>
                    <p className="text-slate-500">
                      ₹{item.unitPrice} ·{" "}
                      <span className="uppercase text-[10px]">
                        {item.jainFriendly ? "jain" : item.vegType}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="flex items-center border border-slate-200 rounded-md">
                      <button
                        disabled={busy}
                        onClick={() => updateQty(item.dishId, item.quantity - 1)}
                        className="p-1 hover:bg-slate-100 cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="px-2 font-semibold">{item.quantity}</span>
                      <button
                        disabled={busy}
                        onClick={() => updateQty(item.dishId, item.quantity + 1)}
                        className="p-1 hover:bg-slate-100 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                    <span className="font-semibold text-slate-900 w-12 text-right">
                      ₹{item.lineTotal}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {(cart.exceedsUserBudget || cart.exceedsHighValueThreshold) && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  {cart.exceedsHighValueThreshold
                    ? `Total ₹${cart.subtotal} exceeds ₹2,000 high-value threshold (requires extra confirmation).`
                    : `Total ₹${cart.subtotal} exceeds your default budget of ₹${cart.userBudget}.`}
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-sm font-bold text-slate-900">
              <span>Total</span>
              <span>₹{cart.subtotal}</span>
            </div>

            {!previewConf ? (
              <button
                disabled={busy}
                onClick={handlePreviewOrder}
                className="w-full bg-slate-900 hover:bg-slate-800 text-white py-2 rounded-lg text-xs font-semibold transition cursor-pointer"
              >
                Preview Order (Get Confirmation ID)
              </button>
            ) : (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
                <div className="text-xs text-emerald-900">
                  <p className="font-semibold">
                    Confirmation ID: <code>{previewConf.confirmationId}</code>
                  </p>
                  {previewConf.warnings.map((w, i) => (
                    <p key={i} className="text-amber-700 mt-1">
                      ⚠ {w}
                    </p>
                  ))}
                </div>
                <div className="flex gap-2">
                  <button
                    disabled={busy}
                    onClick={() =>
                      handlePlaceOrder(previewConf.requiresHighValueConfirmation)
                    }
                    className="flex-1 bg-orange-500 hover:bg-orange-600 text-white py-2 rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    {previewConf.requiresHighValueConfirmation
                      ? `Confirm >₹2,000 & Place Order`
                      : "Confirm & Place Order"}
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => setPreviewConf(null)}
                    className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Live Order Tracker Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
        <h2 className="font-bold text-slate-900 flex items-center gap-2 text-sm mb-3">
          <Package className="w-4 h-4 text-orange-500" />
          Live Order Tracker
        </h2>

        {orders.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            No orders placed yet.
          </p>
        ) : (
          <div className="space-y-3">
            {orders.slice(0, 4).map((ord) => {
              const stepIdx = ORDER_STEPS.indexOf(
                ord.status as (typeof ORDER_STEPS)[number]
              );
              const canCancel =
                ord.status === "PLACED" ||
                ord.status === "ACCEPTED" ||
                ord.status === "PREPARING";

              return (
                <div
                  key={ord.orderId}
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-slate-900">
                        {ord.restaurantName}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {ord.orderId} · ₹{ord.totalAmount} · {ord.etaMinutes}m ETA
                      </p>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        ord.status === "DELIVERED"
                          ? "bg-emerald-100 text-emerald-700"
                          : ord.status === "CANCELLED"
                            ? "bg-red-100 text-red-700"
                            : "bg-orange-100 text-orange-700"
                      }`}
                    >
                      {ord.status.replace(/_/g, " ")}
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-600">
                    {ord.items
                      .map((i) => `${i.quantity}x ${i.dishName}`)
                      .join(", ")}
                  </p>

                  {ord.status !== "CANCELLED" && (
                    <div className="grid grid-cols-5 gap-1 pt-1">
                      {ORDER_STEPS.map((st, idx) => (
                        <div key={st} className="space-y-1">
                          <div
                            className={`h-1.5 rounded-full transition-colors ${
                              idx <= stepIdx
                                ? "bg-orange-500"
                                : "bg-slate-200"
                            }`}
                          />
                          <p className="text-[9px] text-slate-500 truncate text-center">
                            {st === "OUT_FOR_DELIVERY"
                              ? "OUT"
                              : st.slice(0, 6)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {ord.status === "DELIVERED" && (
                    <div className="flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Delivered to {ord.deliveryAddress}
                    </div>
                  )}

                  {canCancel && (
                    <button
                      disabled={busy}
                      onClick={() => handleCancelOrder(ord.orderId)}
                      className="text-[11px] text-red-600 hover:text-red-700 font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <XCircle className="w-3 h-3" />
                      Cancel Order
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
