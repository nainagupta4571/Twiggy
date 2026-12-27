import { useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, Plus, ShoppingCart, Users } from 'lucide-react';
import { api } from '../api';
import type { Cart, GroupOrder, User } from '../types';

interface GroupOrderViewProps {
  code: string;
  user: User | null;
  onBack: () => void;
  onImported: (cart: Cart) => void;
}

export function GroupOrderView({ code, user, onBack, onImported }: GroupOrderViewProps) {
  const [group, setGroup] = useState<GroupOrder | null>(null);
  const [menu, setMenu] = useState<
    Array<{ id: string; name: string; price: number; veg_type: string; jain_friendly: boolean; spice_level: number; allergens: string[]; rating: number }>
  >([]);
  const [participant, setParticipant] = useState(user?.name || '');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState(false);

  const load = async () => {
    try {
      const res = await api.getGroupOrder(code);
      setGroup(res.group);
      setMenu(res.menu);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Group order not found');
    }
  };

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 5000);
    return () => clearInterval(timer);
  }, [code]);

  const shareUrl = `${window.location.origin}/?group=${code}`;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleAdd = async (dishId: string) => {
    if (!participant.trim()) {
      setError('Enter your name before adding items.');
      return;
    }
    setError('');
    try {
      const res = await api.addGroupOrderItem(code, {
        participant_name: participant.trim(),
        dish_id: dishId,
        quantity: 1,
      });
      setGroup(res.group);
      setNotice('Added to group order!');
      setTimeout(() => setNotice(''), 1800);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add item');
    }
  };

  const handleImport = async () => {
    try {
      const res = await api.importGroupOrder(code);
      onImported(res.cart);
      onBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import group order');
    }
  };

  return (
    <div className="min-h-screen bg-[#faf8f5] p-4 md:p-6">
      <div className="mx-auto max-w-4xl space-y-4">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Genie
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-genie-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-genie-700"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Link copied!' : 'Copy share link'}
          </button>
        </div>

        {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">{error}</div>}
        {notice && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-700">{notice}</div>}

        {group && (
          <div className="grid gap-4 md:grid-cols-12">
            <div className="md:col-span-7 space-y-3">
              <div className="rounded-2xl border border-stone-200 bg-white p-4">
                <div className="flex items-center gap-2">
                  <Users className="h-5 w-5 text-twiggy-500" />
                  <div>
                    <h1 className="text-base font-extrabold text-stone-900">{group.title}</h1>
                    <p className="text-xs text-stone-500">
                      {group.restaurant_name} ({group.cuisine}, {group.city}) · Code:{' '}
                      <code className="font-mono font-bold text-stone-700">{group.code}</code>
                    </p>
                  </div>
                </div>
                <div className="mt-3">
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">Your name</label>
                  <input
                    value={participant}
                    onChange={(e) => setParticipant(e.target.value)}
                    placeholder="e.g. Rohan"
                    className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-twiggy-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-stone-200 bg-white p-4 space-y-2">
                <h2 className="text-sm font-bold text-stone-900">Menu</h2>
                {menu.map((d) => (
                  <div key={d.id} className="flex items-center justify-between gap-2 rounded-xl border border-stone-100 p-2.5">
                    <div>
                      <p className="text-xs font-bold text-stone-900">{d.name}</p>
                      <p className="text-[11px] text-stone-500">
                        ₹{d.price} · {d.veg_type} · spice {d.spice_level}/5
                        {d.allergens.length > 0 ? ` · ${d.allergens.join(', ')}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAdd(d.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-twiggy-500 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-twiggy-600"
                    >
                      <Plus className="h-3 w-3" /> Add
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="md:col-span-5">
              <div className="rounded-2xl border border-stone-200 bg-white p-4 sticky top-4 space-y-3">
                <h2 className="text-sm font-bold text-stone-900">Group Cart ({group.items.length})</h2>
                {group.items.length === 0 ? (
                  <p className="text-xs text-stone-400">No items added yet. Share the link with friends!</p>
                ) : (
                  <div className="space-y-2">
                    {group.items.map((item) => (
                      <div key={item.id} className="flex items-center justify-between text-xs border-b border-stone-100 pb-2">
                        <div>
                          <p className="font-semibold text-stone-800">{item.quantity}× {item.name}</p>
                          <p className="text-[10px] text-stone-500">Added by {item.participant_name}</p>
                        </div>
                        <span className="font-bold text-stone-900">₹{item.line_total}</span>
                      </div>
                    ))}
                    <div className="pt-1 flex justify-between text-sm font-extrabold text-stone-900">
                      <span>Total (incl. fees &amp; GST)</span>
                      <span>₹{group.total.toFixed(2)}</span>
                    </div>
                  </div>
                )}

                {user && user.id === group.host_user_id && group.items.length > 0 && (
                  <button
                    type="button"
                    onClick={handleImport}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-stone-900 py-2.5 text-xs font-bold text-white hover:bg-stone-800"
                  >
                    <ShoppingCart className="h-3.5 w-3.5" /> Import into My Cart (Guarded)
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
