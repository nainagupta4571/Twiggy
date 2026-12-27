import { CheckCircle2, Clock, FastForward, MapPin, PackageCheck, Truck, UtensilsCrossed, XCircle } from 'lucide-react';
import type { Order, OrderStatus } from '../types';

const STEPS: Array<{ key: OrderStatus; label: string; icon: typeof Clock }> = [
  { key: 'PLACED', label: 'Placed', icon: CheckCircle2 },
  { key: 'ACCEPTED', label: 'Accepted', icon: PackageCheck },
  { key: 'PREPARING', label: 'Preparing', icon: UtensilsCrossed },
  { key: 'OUT_FOR_DELIVERY', label: 'On the way', icon: Truck },
  { key: 'DELIVERED', label: 'Delivered', icon: MapPin },
];

interface OrderTrackerProps {
  order: Order;
  onCancel?: (orderId: string) => void;
  onAdvance?: (orderId: string) => void;
  compact?: boolean;
}

export function OrderTracker({ order, onCancel, onAdvance, compact }: OrderTrackerProps) {
  const isCancelled = order.status === 'CANCELLED';
  const currentIdx = STEPS.findIndex((s) => s.key === order.status);

  return (
    <div
      className={`rounded-2xl border ${
        isCancelled
          ? 'border-red-200 bg-red-50/60'
          : order.status === 'DELIVERED'
            ? 'border-emerald-200 bg-emerald-50/60'
            : 'border-twiggy-200 bg-white'
      } ${compact ? 'p-3' : 'p-4'} shadow-sm`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-xs font-bold text-stone-800">{order.id}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                isCancelled
                  ? 'bg-red-100 text-red-700'
                  : order.status === 'DELIVERED'
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-twiggy-100 text-twiggy-700'
              }`}
            >
              {order.status.replace(/_/g, ' ')}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-stone-600">
            <span className="font-semibold text-stone-800">{order.restaurant_name}</span> · ₹{order.total} · ETA ~{order.eta_minutes}m
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isCancelled && order.status !== 'DELIVERED' && onAdvance && (
            <button
              type="button"
              onClick={() => onAdvance(order.id)}
              title="Advance simulator status"
              className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-100 transition-colors"
            >
              <FastForward className="h-3 w-3" /> Step
            </button>
          )}
          {order.can_cancel && onCancel && (
            <button
              type="button"
              onClick={() => onCancel(order.id)}
              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 transition-colors"
            >
              <XCircle className="h-3 w-3" /> Cancel
            </button>
          )}
        </div>
      </div>

      {!isCancelled && (
        <div className="mt-3 grid grid-cols-5 gap-1">
          {STEPS.map((step, idx) => {
            const Icon = step.icon;
            const done = idx <= currentIdx;
            const active = idx === currentIdx;
            return (
              <div key={step.key} className="flex flex-col items-center gap-1">
                <div
                  className={`flex h-7 w-7 items-center justify-center rounded-full border transition-all ${
                    done
                      ? active && order.status !== 'DELIVERED'
                        ? 'border-twiggy-500 bg-twiggy-500 text-white ring-4 ring-twiggy-100'
                        : 'border-emerald-500 bg-emerald-500 text-white'
                      : 'border-stone-200 bg-stone-50 text-stone-400'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </div>
                <span
                  className={`text-[10px] text-center leading-tight ${
                    done ? 'font-semibold text-stone-800' : 'text-stone-400'
                  }`}
                >
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
