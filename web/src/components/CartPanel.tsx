import { AlertTriangle, Clock, MapPin, Minus, Plus, ShieldCheck, ShoppingBag, Trash2, Users } from 'lucide-react';
import type { Cart } from '../types';

interface CartPanelProps {
  cart: Cart | null;
  budget: number;
  pendingConfirmationId: string | null;
  pendingHighValue: boolean;
  onUpdateQty: (dishId: string, qty: number) => void;
  onClear: () => void;
  onPreview: () => void;
  onPlaceOrder: (confirmHighValue: boolean) => void;
  onCreateGroup: () => void;
  loading: boolean;
}

export function CartPanel({
  cart,
  budget,
  pendingConfirmationId,
  pendingHighValue,
  onUpdateQty,
  onClear,
  onPreview,
  onPlaceOrder,
  onCreateGroup,
  loading,
}: CartPanelProps) {
  const isEmpty = !cart || cart.items.length === 0;
  const overBudget = Boolean(cart && cart.total > budget);

  return (
    <aside className="flex h-full flex-col rounded-2xl border border-stone-200/80 bg-white shadow-sm overflow-hidden">
      <div className="flex items-center justify-between border-b border-stone-100 px-4 py-3.5">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-twiggy-50 text-twiggy-600">
            <ShoppingBag className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-stone-900">Live Cart</h2>
            <p className="text-[11px] text-stone-500">
              {isEmpty ? 'Empty' : `${cart.item_count} item${cart.item_count === 1 ? '' : 's'} · synced with MCP`}
            </p>
          </div>
        </div>
        {!isEmpty && (
          <button
            type="button"
            onClick={onClear}
            className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600 transition-colors"
            title="Clear cart"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>

      {isEmpty ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-stone-100 text-stone-400">
            <ShoppingBag className="h-6 w-6" />
          </div>
          <p className="text-sm font-semibold text-stone-700">Your cart is empty</p>
          <p className="mt-1 text-xs text-stone-500">
            Ask Genie for something tasty, or browse restaurants to add safe dishes.
          </p>
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 scrollbar-thin">
            <div className="rounded-xl bg-stone-50 p-3 border border-stone-100">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-stone-900 truncate">{cart.restaurant_name}</p>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    cart.restaurant_is_open ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'
                  }`}
                >
                  {cart.restaurant_is_open ? 'OPEN' : 'CLOSED'}
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-3 text-[11px] text-stone-500">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" /> ~{cart.eta_minutes} mins
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3" /> {cart.distance_km} km
                </span>
              </div>
            </div>

            <div className="space-y-2.5">
              {cart.items.map((item) => (
                <div key={item.dish_id} className="rounded-xl border border-stone-100 bg-white p-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`inline-block h-2.5 w-2.5 rounded-sm border ${
                            item.veg_type === 'veg'
                              ? 'border-emerald-600 bg-emerald-500'
                              : item.veg_type === 'egg'
                                ? 'border-amber-600 bg-amber-400'
                                : 'border-red-600 bg-red-500'
                          }`}
                          title={item.veg_type}
                        />
                        <p className="text-xs font-semibold text-stone-900 truncate">{item.name}</p>
                      </div>
                      <p className="mt-0.5 text-[10px] text-stone-500">
                        ₹{item.price} · spice {item.spice_level}/5
                        {item.jain_friendly ? ' · Jain' : ''}
                      </p>
                    </div>
                    <p className="text-xs font-bold text-stone-900 shrink-0">₹{item.line_total}</p>
                  </div>

                  <div className="mt-2 flex items-center justify-between">
                    <code className="font-mono text-[10px] text-stone-400">{item.dish_id}</code>
                    <div className="inline-flex items-center rounded-lg border border-stone-200 bg-stone-50">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.dish_id, item.quantity - 1)}
                        className="p-1 text-stone-600 hover:bg-stone-200 rounded-l-lg transition-colors"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="px-2.5 text-xs font-bold text-stone-800">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.dish_id, item.quantity + 1)}
                        className="p-1 text-stone-600 hover:bg-stone-200 rounded-r-lg transition-colors"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {cart.requires_high_value_confirm && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                <div>
                  <span className="font-bold">High-value guardrail (&gt; ₹2,000):</span> requires an explicit second confirmation before placing.
                </div>
              </div>
            )}

            {overBudget && !cart.requires_high_value_confirm && (
              <div className="flex items-start gap-2 rounded-xl border border-orange-200 bg-orange-50 p-2.5 text-[11px] text-orange-800">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>Total exceeds your default budget of ₹{budget}.</span>
              </div>
            )}

            <button
              type="button"
              onClick={onCreateGroup}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-stone-300 py-2 text-xs font-semibold text-stone-600 hover:border-twiggy-400 hover:text-twiggy-600 transition-colors"
            >
              <Users className="h-3.5 w-3.5" /> Start Group Order Link
            </button>
          </div>

          <div className="border-t border-stone-100 bg-stone-50/70 px-4 py-3 space-y-2.5">
            <div className="space-y-1 text-xs text-stone-600">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>₹{cart.subtotal.toFixed(0)}</span>
              </div>
              <div className="flex justify-between">
                <span>Delivery</span>
                <span>{cart.delivery_fee === 0 ? 'FREE' : `₹${cart.delivery_fee}`}</span>
              </div>
              <div className="flex justify-between">
                <span>GST (5%)</span>
                <span>₹{cart.tax.toFixed(2)}</span>
              </div>
              <div className="flex justify-between border-t border-stone-200 pt-1.5 text-sm font-extrabold text-stone-900">
                <span>Total</span>
                <span>₹{cart.total.toFixed(2)}</span>
              </div>
            </div>

            {pendingConfirmationId ? (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[10px] font-medium text-emerald-800 border border-emerald-200">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    Preview ID: <code className="font-mono font-bold">{pendingConfirmationId}</code>
                  </span>
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => onPlaceOrder(pendingHighValue)}
                  className="w-full rounded-xl bg-twiggy-500 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-twiggy-600 disabled:opacity-50 transition-colors"
                >
                  {pendingHighValue
                    ? `Confirm & Place (₹${cart.total.toFixed(0)} > ₹2,000)`
                    : `Place Order · ₹${cart.total.toFixed(0)}`}
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={loading || !cart.restaurant_is_open}
                onClick={onPreview}
                className="w-full rounded-xl bg-stone-900 py-2.5 text-xs font-bold text-white hover:bg-stone-800 disabled:opacity-50 transition-colors"
              >
                Preview Order &amp; Get Confirmation ID
              </button>
            )}
          </div>
        </>
      )}
    </aside>
  );
}
