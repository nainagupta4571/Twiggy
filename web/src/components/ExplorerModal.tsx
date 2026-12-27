import { useEffect, useState } from 'react';
import { Clock, Plus, Search, ShieldAlert, ShieldCheck, Star, Users, X } from 'lucide-react';
import { api } from '../api';
import type { Cart, MenuDish, RestaurantResult, User } from '../types';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune', 'Chennai'];
const CUISINES = ['', 'South Indian', 'North Indian', 'Biryani', 'Chinese', 'Street Food', 'Healthy', 'Desserts', 'Seafood'];

interface ExplorerModalProps {
  user: User;
  onClose: () => void;
  onCartUpdated: (cart: Cart) => void;
  onGroupCreated: (code: string) => void;
}

export function ExplorerModal({ user, onClose, onCartUpdated, onGroupCreated }: ExplorerModalProps) {
  const [city, setCity] = useState(user.city);
  const [cuisine, setCuisine] = useState('');
  const [query, setQuery] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [restaurants, setRestaurants] = useState<RestaurantResult[]>([]);
  const [selected, setSelected] = useState<RestaurantResult | null>(null);
  const [menu, setMenu] = useState<MenuDish[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setLoading(true);
    api
      .searchRestaurants({ city, cuisine: cuisine || undefined, query: query || undefined, open_only: openOnly, limit: 25 })
      .then((res) => setRestaurants(res.results))
      .catch(() => setRestaurants([]))
      .finally(() => setLoading(false));
  }, [city, cuisine, query, openOnly]);

  const openMenu = async (rest: RestaurantResult) => {
    setSelected(rest);
    setNotice(null);
    const res = await api.getMenu(rest.id, true);
    setMenu(res.items);
  };

  const handleAdd = async (dish: MenuDish) => {
    setNotice(null);
    try {
      const res = await api.addToCart(dish.id, 1, false);
      if (res.cart) {
        onCartUpdated(res.cart);
        setNotice({ type: 'ok', text: `Added ${dish.name} to cart.` });
      }
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Blocked by guardrails' });
    }
  };

  const handleStartGroup = async (rest: RestaurantResult) => {
    try {
      const res = await api.createGroupOrder(rest.id, `${user.name}'s ${rest.name} order`);
      onGroupCreated(res.group.code);
      onClose();
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Could not create group order' });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
      <div className="flex h-[85vh] w-full max-w-5xl flex-col rounded-3xl border border-stone-200 bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-stone-100 px-5 py-3.5">
          <div>
            <h2 className="text-base font-extrabold text-stone-900">Twiggy Restaurant Explorer</h2>
            <p className="text-[11px] text-stone-500">
              120 seeded restaurants · 3,000 dishes · Diet/allergen &amp; injection shields visible live
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-stone-100 bg-stone-50 px-5 py-3">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="h-3.5 w-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search restaurant or dish…"
              className="w-full rounded-xl border border-stone-200 bg-white pl-8 pr-3 py-1.5 text-xs focus:border-twiggy-500 focus:outline-none"
            />
          </div>
          <select
            value={city}
            onChange={(e) => { setCity(e.target.value); setSelected(null); }}
            className="rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs"
          >
            {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select
            value={cuisine}
            onChange={(e) => setCuisine(e.target.value)}
            className="rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs"
          >
            {CUISINES.map((c) => <option key={c} value={c}>{c || 'All cuisines'}</option>)}
          </select>
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 cursor-pointer px-2">
            <input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} className="accent-twiggy-500" />
            Open only
          </label>
        </div>

        <div className="grid flex-1 grid-cols-1 md:grid-cols-12 min-h-0">
          <div className="md:col-span-5 overflow-y-auto border-r border-stone-100 p-3 space-y-2 scrollbar-thin">
            {loading && <p className="text-xs text-stone-400 p-4 text-center">Searching…</p>}
            {!loading && restaurants.length === 0 && (
              <p className="text-xs text-stone-400 p-4 text-center">No matching restaurants.</p>
            )}
            {restaurants.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => openMenu(r)}
                className={`w-full text-left rounded-2xl border p-3 transition-all ${
                  selected?.id === r.id
                    ? 'border-twiggy-400 bg-twiggy-50/70'
                    : 'border-stone-100 bg-white hover:border-stone-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold text-stone-900">{r.name}</span>
                      <code className="text-[10px] font-mono text-stone-400">{r.id}</code>
                    </div>
                    <p className="text-[11px] text-stone-500">{r.cuisine} · {r.city}</p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                      r.is_open ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'
                    }`}
                  >
                    {r.is_open ? 'OPEN' : 'CLOSED'}
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-3 text-[11px] text-stone-600 flex-wrap">
                  <span className="inline-flex items-center gap-0.5 font-semibold">
                    <Star className="h-3 w-3 fill-amber-400 text-amber-400" /> {r.rating}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" /> ~{r.min_eta_minutes}m
                  </span>
                  {r.injection_detected && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      <ShieldCheck className="h-3 w-3" /> Injection stripped
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>

          <div className="md:col-span-7 overflow-y-auto p-4 scrollbar-thin">
            {!selected ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-stone-400">
                <p className="text-sm font-semibold text-stone-600">Select a restaurant to view its menu</p>
                <p className="mt-1 text-xs">Guardrails show which items are safe for your {user.diet} profile.</p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3 border-b border-stone-100 pb-3">
                  <div>
                    <h3 className="text-base font-extrabold text-stone-900">{selected.name}</h3>
                    <p className="text-xs text-stone-500 mt-0.5">{selected.description}</p>
                  </div>
                  {selected.is_open && (
                    <button
                      type="button"
                      onClick={() => handleStartGroup(selected)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-twiggy-50 hover:border-twiggy-300 shrink-0"
                    >
                      <Users className="h-3.5 w-3.5" /> Group Link
                    </button>
                  )}
                </div>

                {notice && (
                  <div
                    className={`rounded-xl px-3 py-2 text-xs font-medium ${
                      notice.type === 'ok'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-red-50 text-red-700 border border-red-200'
                    }`}
                  >
                    {notice.text}
                  </div>
                )}

                <div className="space-y-2">
                  {menu.map((d) => (
                    <div
                      key={d.id}
                      className={`flex items-center justify-between gap-3 rounded-xl border p-3 ${
                        d.safe_for_user && selected.is_open
                          ? 'border-stone-150 bg-white'
                          : 'border-red-100 bg-red-50/40'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`h-2.5 w-2.5 rounded-sm border ${
                              d.veg_type === 'veg'
                                ? 'border-emerald-600 bg-emerald-500'
                                : d.veg_type === 'egg'
                                  ? 'border-amber-600 bg-amber-400'
                                  : 'border-red-600 bg-red-500'
                            }`}
                          />
                          <span className="text-xs font-bold text-stone-900">{d.name}</span>
                          <code className="font-mono text-[10px] text-stone-400">{d.id}</code>
                          {d.jain_friendly && (
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                              Jain
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] text-stone-500">
                          ₹{d.price} · Spice {d.spice_level}/5 · ETA ~{d.eta_minutes}m · ★{d.rating}
                          {d.allergens.length > 0 ? ` · Allergens: ${d.allergens.join(', ')}` : ''}
                        </p>
                        {!d.safe_for_user && d.blocked_reason && (
                          <p className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-red-700">
                            <ShieldAlert className="h-3 w-3 shrink-0" /> {d.blocked_reason}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleAdd(d)}
                        className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold shrink-0 transition-colors ${
                          d.safe_for_user && selected.is_open
                            ? 'bg-twiggy-500 text-white hover:bg-twiggy-600'
                            : 'bg-stone-200 text-stone-600 hover:bg-red-100 hover:text-red-700'
                        }`}
                      >
                        <Plus className="h-3.5 w-3.5" /> Add
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
