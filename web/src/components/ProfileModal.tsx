import { useState, type FormEvent } from 'react';
import { Check, Copy, KeyRound, LogOut, X } from 'lucide-react';
import { api } from '../api';
import type { Diet, User } from '../types';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune', 'Chennai'];
const ALLERGEN_OPTIONS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'shellfish', 'egg'];

interface ProfileModalProps {
  user: User;
  token: string;
  onClose: () => void;
  onUpdate: (user: User) => void;
  onLogout: () => void;
}

export function ProfileModal({ user, token, onClose, onUpdate, onLogout }: ProfileModalProps) {
  const [name, setName] = useState(user.name);
  const [city, setCity] = useState(user.city);
  const [address, setAddress] = useState(user.address);
  const [diet, setDiet] = useState<Diet>(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [budget, setBudget] = useState(user.budget);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState<'token' | 'mcp' | null>(null);
  const [tab, setTab] = useState<'profile' | 'mcp'>('profile');

  const toggleAllergen = (a: string) =>
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));

  const mcpUrl = `${window.location.origin}/mcp`;
  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        twiggy: {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      },
    },
    null,
    2,
  );

  const copyText = async (text: string, which: 'token' | 'mcp') => {
    await navigator.clipboard.writeText(text);
    setCopied(which);
    setTimeout(() => setCopied(null), 1800);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.updateProfile({ name, city, address, diet, allergens, budget });
      onUpdate(res.user);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-3xl bg-white shadow-2xl border border-stone-200 overflow-hidden">
        <div className="flex items-center justify-between border-b border-stone-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-extrabold text-stone-900">Profile &amp; MCP Access</h2>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex gap-2 border-b border-stone-100 px-5 pt-2">
          <button
            type="button"
            onClick={() => setTab('profile')}
            className={`pb-2.5 text-xs font-bold border-b-2 transition-colors ${
              tab === 'profile' ? 'border-twiggy-500 text-twiggy-600' : 'border-transparent text-stone-500'
            }`}
          >
            Dietary Profile &amp; Address
          </button>
          <button
            type="button"
            onClick={() => setTab('mcp')}
            className={`pb-2.5 text-xs font-bold border-b-2 transition-colors inline-flex items-center gap-1.5 ${
              tab === 'mcp' ? 'border-genie-600 text-genie-700' : 'border-transparent text-stone-500'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" /> MCP Endpoint &amp; Token
          </button>
        </div>

        {tab === 'profile' ? (
          <form onSubmit={handleSave} className="p-5 space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-stone-600 mb-1">Name</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-twiggy-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-stone-600 mb-1">City</label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full rounded-xl border border-stone-200 bg-white px-2.5 py-2 text-sm focus:border-twiggy-500 focus:outline-none"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                Delivery Address (authoritative — immune to prompt injections)
              </label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-twiggy-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-stone-600 mb-1">Diet</label>
                <select
                  value={diet}
                  onChange={(e) => setDiet(e.target.value as Diet)}
                  className="w-full rounded-xl border border-stone-200 bg-white px-2.5 py-2 text-sm focus:border-twiggy-500 focus:outline-none"
                >
                  <option value="veg">Vegetarian</option>
                  <option value="jain">Jain</option>
                  <option value="eggetarian">Eggetarian</option>
                  <option value="nonveg">Non-veg</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-stone-600 mb-1">Default Budget (₹)</label>
                <input
                  type="number"
                  min={50}
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value))}
                  className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-twiggy-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-stone-600 mb-1.5">Allergens</label>
              <div className="flex flex-wrap gap-1.5">
                {ALLERGEN_OPTIONS.map((a) => (
                  <button
                    type="button"
                    key={a}
                    onClick={() => toggleAllergen(a)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      allergens.includes(a)
                        ? 'border-red-400 bg-red-50 text-red-700'
                        : 'border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100'
                    }`}
                  >
                    {a.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-stone-100">
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign out
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-twiggy-500 px-5 py-2 text-xs font-bold text-white hover:bg-twiggy-600 disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save Profile'}
              </button>
            </div>
          </form>
        ) : (
          <div className="p-5 space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold text-stone-600">Your Bearer Token (for `/mcp`)</label>
                <button
                  type="button"
                  onClick={() => copyText(token, 'token')}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-genie-700 hover:underline"
                >
                  {copied === 'token' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copied === 'token' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="truncate rounded-xl bg-stone-900 px-3 py-2 font-mono text-[11px] text-emerald-300">
                {token}
              </pre>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold text-stone-600">
                  Claude Desktop / Cursor / MCP Inspector Config
                </label>
                <button
                  type="button"
                  onClick={() => copyText(mcpSnippet, 'mcp')}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-genie-700 hover:underline"
                >
                  {copied === 'mcp' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copied === 'mcp' ? 'Copied' : 'Copy JSON'}
                </button>
              </div>
              <pre className="max-h-48 overflow-auto rounded-xl bg-stone-900 p-3 font-mono text-[11px] text-stone-200 scrollbar-thin">
                {mcpSnippet}
              </pre>
            </div>

            <p className="text-[11px] text-stone-500 leading-relaxed">
              Automated evals can create a fresh isolated user token via{' '}
              <code className="rounded bg-stone-100 px-1 py-0.5 font-mono text-[10px]">POST /api/eval/token</code>.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
