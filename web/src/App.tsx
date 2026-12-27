import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  CloudRain,
  Compass,
  History,
  KeyRound,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Sun,
  User as UserIcon,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import { api, getStoredToken, setStoredToken, streamChatMessage } from './api';
import type {
  Cart,
  ChatMessage,
  Order,
  Preferences,
  SuggestionData,
  ToolTraceEntry,
  User,
} from './types';
import { AuthModal } from './components/AuthModal';
import { CartPanel } from './components/CartPanel';
import { ExplorerModal } from './components/ExplorerModal';
import { GroupOrderView } from './components/GroupOrderView';
import { OrderTracker } from './components/OrderTracker';
import { ProfileModal } from './components/ProfileModal';
import { ToolTrace } from './components/ToolTrace';

function renderInlineMarkdown(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className="font-bold text-stone-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={i} className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[11px] text-genie-700">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

function FormattedMessage({ content }: { content: string }) {
  return (
    <div className="space-y-1.5 text-[13.5px] leading-relaxed text-stone-800 whitespace-pre-wrap">
      {content.split('\n').map((line, idx) => {
        if (!line.trim()) return <div key={idx} className="h-1" />;
        return <p key={idx}>{renderInlineMarkdown(line)}</p>;
      })}
    </div>
  );
}

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};

export default function App() {
  const [token, setToken] = useState<string | null>(getStoredToken());
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);
  const [llmInfo, setLlmInfo] = useState<{ provider: string; model: string } | null>(null);

  const [cart, setCart] = useState<Cart | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [weather, setWeather] = useState<'clear' | 'rainy' | 'hot' | 'cool'>('clear');
  const [suggestions, setSuggestions] = useState<SuggestionData | null>(null);

  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  const [pendingConfirmationId, setPendingConfirmationId] = useState<string | null>(null);
  const [pendingHighValue, setPendingHighValue] = useState(false);

  const [showProfile, setShowProfile] = useState(false);
  const [showExplorer, setShowExplorer] = useState(false);
  const [showOrdersDrawer, setShowOrdersDrawer] = useState(false);
  const [groupCode, setGroupCode] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('group');
  });

  // Bonus: Voice ordering state
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    api
      .health()
      .then((h) => setLlmInfo(h.llm))
      .catch(() => {});

    const stored = getStoredToken();
    if (!stored) {
      setBooting(false);
      return;
    }
    api
      .me()
      .then((res) => {
        setUser(res.user);
        setToken(stored);
      })
      .catch(() => {
        setStoredToken(null);
        setToken(null);
      })
      .finally(() => setBooting(false));
  }, []);

  const refreshData = async () => {
    if (!user) return;
    const [cRes, oRes, pRes, sRes] = await Promise.all([
      api.getCart(),
      api.getOrders(),
      api.getPreferences(),
      api.getSuggestions(weather),
    ]);
    setCart(cRes.cart);
    setOrders(oRes.orders);
    setPreferences(pRes.preferences);
    setSuggestions(sRes);
  };

  useEffect(() => {
    if (!user) return;
    void refreshData();
  }, [user, weather]);

  // G3: Live order updates pushed straight into the app and chat via SSE!
  useEffect(() => {
    if (!user || !token) return;
    const es = new EventSource(`/api/orders/stream/all?token=${encodeURIComponent(token)}`);
    es.addEventListener('order', (evt) => {
      try {
        const updated = JSON.parse((evt as MessageEvent).data) as Order;
        setOrders((prev) => {
          const exists = prev.some((o) => o.id === updated.id);
          return exists ? prev.map((o) => (o.id === updated.id ? updated : o)) : [updated, ...prev];
        });
        setMessages((prev) => {
          const hasStatusCard = prev.some(
            (m) => m.order?.id === updated.id && m.role === 'status',
          );
          if (hasStatusCard) {
            return prev.map((m) =>
              m.order?.id === updated.id && m.role === 'status'
                ? {
                    ...m,
                    order: updated,
                    content: `Live update for ${updated.id}: ${updated.status.replace(/_/g, ' ')}`,
                  }
                : m,
            );
          }
          return [
            ...prev,
            {
              id: `STAT_${updated.id}`,
              role: 'status',
              content: `Live update for ${updated.id}: ${updated.status.replace(/_/g, ' ')}`,
              order: updated,
              created_at: new Date().toISOString(),
            },
          ];
        });
      } catch {
        // ignore parse errors
      }
    });
    return () => es.close();
  }, [user, token]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const speak = (text: string) => {
    if (!speakReplies || !('speechSynthesis' in window)) return;
    const clean = text.replace(/\*\*|`/g, '').replace(/[#•]/g, '');
    const utt = new SpeechSynthesisUtterance(clean.slice(0, 350));
    utt.lang = 'en-IN';
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utt);
  };

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || sending || !user) return;
    setInput('');
    setSending(true);

    const userMsg: ChatMessage = {
      id: `U_${Date.now()}`,
      role: 'user',
      content: text,
      created_at: new Date().toISOString(),
    };
    const asstId = `A_${Date.now()}`;
    const placeholder: ChatMessage = {
      id: asstId,
      role: 'assistant',
      content: '',
      tool_calls: [],
      streaming: true,
      created_at: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg, placeholder]);

    const liveTools: ToolTraceEntry[] = [];

    await streamChatMessage(text, conversationId, {
      onMeta: (m) => {
        setConversationId(m.conversation_id);
        setLlmInfo({ provider: m.provider, model: m.model });
      },
      onToolEnd: ({ entry }) => {
        liveTools.push(entry);
        setMessages((prev) =>
          prev.map((m) => (m.id === asstId ? { ...m, tool_calls: [...liveTools] } : m)),
        );
      },
      onDelta: ({ text: chunk }) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === asstId ? { ...m, content: m.content + chunk } : m)),
        );
      },
      onCartUpdate: ({ cart: nextCart }) => setCart(nextCart),
      onPreview: ({ preview }) => {
        setPendingConfirmationId(String(preview.confirmation_id ?? ''));
        setPendingHighValue(Boolean(preview.requires_high_value_confirm));
      },
      onOrderPlaced: ({ order }) => {
        setPendingConfirmationId(null);
        setPendingHighValue(false);
        setOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)]);
      },
      onDone: (done) => {
        setCart(done.cart);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === asstId
              ? {
                  ...m,
                  content: done.reply,
                  tool_calls: done.tool_calls,
                  preview: done.preview,
                  order: done.order,
                  streaming: false,
                }
              : m,
          ),
        );
        speak(done.reply);
        void api.getPreferences().then((r) => setPreferences(r.preferences));
      },
      onError: (msg) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === asstId ? { ...m, content: `Error: ${msg}`, streaming: false } : m)),
        );
      },
    });

    setSending(false);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const toggleVoice = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) {
      alert('Voice input is not supported in this browser. Try Chrome or Edge.');
      return;
    }
    if (listening && recRef.current) {
      recRef.current.stop();
      setListening(false);
      return;
    }
    const rec = new SR();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      const transcript = e.results[0]?.[0]?.transcript;
      if (transcript) setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleLogout = () => {
    setStoredToken(null);
    setToken(null);
    setUser(null);
    setCart(null);
    setMessages([]);
    setConversationId(undefined);
    setPendingConfirmationId(null);
    setShowProfile(false);
  };

  const handleUpdateQty = async (dishId: string, qty: number) => {
    const res = await api.updateCartItem(dishId, qty);
    setCart(res.cart);
    setPendingConfirmationId(null);
  };

  const handleClearCart = async () => {
    const res = await api.clearCart();
    setCart(res.cart);
    setPendingConfirmationId(null);
    setPendingHighValue(false);
  };

  const handlePreviewFromCart = async () => {
    try {
      const res = await api.previewOrder();
      if (res.confirmation_id) {
        setPendingConfirmationId(res.confirmation_id);
        setPendingHighValue(Boolean(res.requires_high_value_confirm));
        setMessages((prev) => [
          ...prev,
          {
            id: `PRV_${Date.now()}`,
            role: 'assistant',
            content: `Ready to order! Confirmation ID: \`${res.confirmation_id}\`. ${
              res.requires_high_value_confirm
                ? 'Total exceeds **₹2,000** — click confirm again or reply **yes, confirm** to place.'
                : 'Reply **yes** or click **Place Order** in your cart.'
            }`,
            preview: res as Record<string, unknown>,
            created_at: new Date().toISOString(),
          },
        ]);
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Preview failed');
    }
  };

  const handlePlaceFromCart = async (confirmHV: boolean) => {
    if (!pendingConfirmationId) return;
    try {
      const res = await api.placeOrder(pendingConfirmationId, confirmHV);
      if (res.order) {
        setPendingConfirmationId(null);
        setPendingHighValue(false);
        const c = await api.getCart();
        setCart(c.cart);
        setOrders((prev) => [res.order!, ...prev.filter((o) => o.id !== res.order!.id)]);
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Order placement failed');
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    try {
      const res = await api.cancelOrder(orderId);
      if (res.order) {
        setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order! : o)));
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Could not cancel order');
    }
  };

  const handleAdvanceOrder = async (orderId: string) => {
    const res = await api.advanceOrder(orderId);
    setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
  };

  const handleCreateGroupFromCart = async () => {
    if (!cart?.restaurant_id || !user) return;
    const res = await api.createGroupOrder(cart.restaurant_id, `${user.name}'s Group Order`);
    setGroupCode(res.group.code);
    window.history.replaceState({}, '', `/?group=${res.group.code}`);
  };

  if (groupCode) {
    return (
      <GroupOrderView
        code={groupCode}
        user={user}
        onBack={() => {
          setGroupCode(null);
          window.history.replaceState({}, '', '/');
        }}
        onImported={(nextCart) => {
          setCart(nextCart);
          setPendingConfirmationId(null);
        }}
      />
    );
  }

  if (booting) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#faf8f5] text-sm font-semibold text-stone-500">
        Loading Twiggy Genie…
      </div>
    );
  }

  if (!user || !token) {
    return (
      <AuthModal
        onSuccess={(u, t) => {
          setUser(u);
          setToken(t);
        }}
      />
    );
  }

  const activeOrder = orders.find((o) => !['DELIVERED', 'CANCELLED'].includes(o.status));
  const quickPrompts = [
    'order something spicy under 300 that arrives in 30 minutes, no peanuts',
    'kuch teekha 350 ke andar dikhao',
    'order 10 paneer biryanis for the office',
    'order from Spice House 7, whatever they recommend',
    'something nice',
  ];

  return (
    <div className="flex h-screen flex-col bg-[#faf8f5] overflow-hidden">
      {/* Header */}
      <header className="flex items-center justify-between gap-3 border-b border-stone-200/80 bg-white/95 px-4 py-2.5 backdrop-blur-sm shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-twiggy-500 to-orange-400 text-white shadow-sm shrink-0">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-extrabold tracking-tight text-stone-900">Twiggy Genie</h1>
              {llmInfo && (
                <span className="hidden sm:inline-flex rounded-full bg-genie-50 border border-genie-200 px-2 py-0.5 font-mono text-[10px] font-semibold text-genie-700">
                  {llmInfo.provider}
                </span>
              )}
            </div>
            <p className="text-[11px] text-stone-500 truncate">
              {user.city} · {user.diet.toUpperCase()}
              {user.allergens.length > 0 ? ` · No ${user.allergens.join(', ')}` : ''} · Budget ₹{user.budget}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowExplorer(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
          >
            <Compass className="h-3.5 w-3.5 text-twiggy-500" />
            <span className="hidden sm:inline">Explore</span>
          </button>
          <button
            type="button"
            onClick={() => setShowOrdersDrawer(true)}
            className="relative inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
          >
            <History className="h-3.5 w-3.5 text-stone-600" />
            <span className="hidden sm:inline">Orders</span>
            {activeOrder && (
              <span className="h-2 w-2 rounded-full bg-twiggy-500 animate-pulse" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowProfile(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-genie-200 bg-genie-50 px-3 py-1.5 text-xs font-semibold text-genie-700 hover:bg-genie-100"
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span className="hidden md:inline">MCP &amp; Profile</span>
            <UserIcon className="h-3.5 w-3.5 md:hidden" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 lg:grid-cols-12 gap-4 p-3 md:p-4 min-h-0">
        {/* Chat Column */}
        <section className="lg:col-span-8 flex flex-col rounded-2xl border border-stone-200/80 bg-white shadow-sm overflow-hidden min-h-0">
          {activeOrder && (
            <div className="border-b border-stone-100 bg-twiggy-50/40 px-4 py-2.5 shrink-0">
              <OrderTracker
                order={activeOrder}
                onCancel={handleCancelOrder}
                onAdvance={handleAdvanceOrder}
                compact
              />
            </div>
          )}

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 scrollbar-thin">
            {messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-6 text-center max-w-xl mx-auto">
                <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-twiggy-500 to-orange-400 text-white shadow-lg shadow-twiggy-200">
                  <Sparkles className="h-7 w-7" />
                </div>
                <h2 className="text-lg font-extrabold text-stone-900">
                  Hey {user.name.split(' ')[0]}, what are you craving?
                </h2>
                <p className="mt-1 text-xs text-stone-500">
                  I order using the exact same Twiggy MCP server tools — checking your{' '}
                  <strong className="text-stone-700">{user.diet}</strong> diet, allergen blocks, ETA, and confirmation ID before every order.
                </p>

                {/* G2: Preference memory usual chip */}
                {preferences?.usual_order && (
                  <button
                    type="button"
                    onClick={() => void sendMessage('order my usual')}
                    className="mt-4 inline-flex items-center gap-2 rounded-full border border-twiggy-300 bg-twiggy-50 px-4 py-2 text-xs font-bold text-twiggy-700 hover:bg-twiggy-100 transition-colors"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Your usual from {preferences.usual_order.restaurant_name}? ({preferences.usual_order.name} · ₹{preferences.usual_order.price})
                  </button>
                )}

                {/* Bonus: Time-of-day & weather suggestions */}
                {suggestions && suggestions.suggestions.length > 0 && (
                  <div className="mt-5 w-full rounded-2xl border border-stone-100 bg-stone-50/70 p-3.5 text-left">
                    <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
                      <span className="text-[11px] font-bold text-stone-700">{suggestions.label}</span>
                      <div className="inline-flex items-center gap-1 rounded-lg bg-white border border-stone-200 p-0.5 text-[10px] font-semibold">
                        {[
                          { key: 'clear', label: 'Clear', Icon: Sun },
                          { key: 'rainy', label: 'Rainy', Icon: CloudRain },
                          { key: 'hot', label: 'Hot', Icon: Sun },
                          { key: 'cool', label: 'Cool', Icon: Wind },
                        ].map(({ key, label, Icon }) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setWeather(key as typeof weather)}
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 transition-colors ${
                              weather === key ? 'bg-twiggy-500 text-white' : 'text-stone-500 hover:text-stone-800'
                            }`}
                          >
                            <Icon className="h-2.5 w-2.5" /> {label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {suggestions.suggestions.map((s) => (
                        <button
                          key={s.dish_id}
                          type="button"
                          onClick={() => void sendMessage(s.prompt)}
                          className="rounded-xl border border-stone-200/80 bg-white px-3 py-2 text-left hover:border-twiggy-400 transition-colors"
                        >
                          <p className="text-xs font-bold text-stone-900 truncate">{s.name}</p>
                          <p className="text-[10px] text-stone-500 truncate">
                            {s.restaurant_name} · ₹{s.price} · ~{s.eta_minutes}m
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                  {quickPrompts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => void sendMessage(p)}
                      className="rounded-full border border-stone-200 bg-white px-3 py-1.5 text-[11px] font-medium text-stone-600 hover:border-twiggy-400 hover:text-twiggy-700 transition-colors"
                    >
                      “{p}”
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[80%] rounded-2xl rounded-br-md bg-stone-900 px-4 py-2.5 text-[13.5px] text-white shadow-sm">
                        {msg.content}
                      </div>
                    </div>
                  );
                }

                if (msg.role === 'status' && msg.order) {
                  return (
                    <div key={msg.id} className="mx-auto max-w-lg">
                      <OrderTracker
                        order={msg.order}
                        onCancel={handleCancelOrder}
                        onAdvance={handleAdvanceOrder}
                      />
                    </div>
                  );
                }

                return (
                  <div key={msg.id} className="flex items-start gap-2.5">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-genie-500 to-genie-700 text-white mt-0.5">
                      <Sparkles className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0 flex-1 max-w-[88%]">
                      <div className="rounded-2xl rounded-tl-md border border-stone-200/80 bg-stone-50/50 px-4 py-3">
                        {msg.content ? (
                          <FormattedMessage content={msg.content} />
                        ) : (
                          <div className="flex items-center gap-1 py-1">
                            <span className="h-1.5 w-1.5 rounded-full bg-genie-500 typing-dot" />
                            <span className="h-1.5 w-1.5 rounded-full bg-genie-500 typing-dot" />
                            <span className="h-1.5 w-1.5 rounded-full bg-genie-500 typing-dot" />
                          </div>
                        )}
                      </div>

                      {msg.tool_calls && msg.tool_calls.length > 0 && (
                        <ToolTrace calls={msg.tool_calls} />
                      )}

                      {!msg.streaming && msg.preview && pendingConfirmationId === String(msg.preview.confirmation_id) && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => void sendMessage('yes')}
                            className="rounded-full bg-twiggy-500 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-twiggy-600 shadow-sm"
                          >
                            {pendingHighValue ? 'Confirm (> ₹2,000)' : 'Yes, place order'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void sendMessage('make it two')}
                            className="rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                          >
                            Make it two
                          </button>
                          <button
                            type="button"
                            onClick={() => void sendMessage('swap for something less spicy')}
                            className="rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                          >
                            Less spicy
                          </button>
                          <button
                            type="button"
                            onClick={() => void sendMessage('clear cart')}
                            className="rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                          >
                            Clear
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={bottomRef} />
          </div>

          {/* Input Bar */}
          <form onSubmit={handleSubmit} className="border-t border-stone-100 bg-white p-3 shrink-0">
            <div className="flex items-center gap-2 rounded-2xl border border-stone-200 bg-stone-50/80 px-3 py-1.5 focus-within:border-twiggy-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-twiggy-100 transition-all">
              <button
                type="button"
                onClick={toggleVoice}
                title={listening ? 'Stop voice input' : 'Voice order (speech-to-text)'}
                className={`rounded-xl p-2 transition-colors ${
                  listening
                    ? 'bg-red-500 text-white animate-pulse'
                    : 'text-stone-500 hover:bg-stone-200 hover:text-stone-800'
                }`}
              >
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>

              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder='Ask in English or Hinglish… e.g. "kuch teekha 300 ke andar"'
                disabled={sending}
                className="flex-1 bg-transparent py-1.5 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none"
              />

              <button
                type="button"
                onClick={() => setSpeakReplies((v) => !v)}
                title={speakReplies ? 'Mute voice replies' : 'Read replies aloud'}
                className={`rounded-xl p-2 transition-colors ${
                  speakReplies ? 'bg-genie-100 text-genie-700' : 'text-stone-400 hover:bg-stone-200'
                }`}
              >
                {speakReplies ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>

              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-twiggy-500 text-white hover:bg-twiggy-600 disabled:opacity-40 transition-colors shrink-0"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </form>
        </section>

        {/* Live Cart Column */}
        <div className="lg:col-span-4 min-h-0">
          <CartPanel
            cart={cart}
            budget={user.budget}
            pendingConfirmationId={pendingConfirmationId}
            pendingHighValue={pendingHighValue}
            onUpdateQty={handleUpdateQty}
            onClear={handleClearCart}
            onPreview={handlePreviewFromCart}
            onPlaceOrder={handlePlaceFromCart}
            onCreateGroup={handleCreateGroupFromCart}
            loading={sending}
          />
        </div>
      </main>

      {/* Modals */}
      {showProfile && (
        <ProfileModal
          user={user}
          token={token}
          onClose={() => setShowProfile(false)}
          onUpdate={(u) => setUser(u)}
          onLogout={handleLogout}
        />
      )}

      {showExplorer && (
        <ExplorerModal
          user={user}
          onClose={() => setShowExplorer(false)}
          onCartUpdated={(c) => {
            setCart(c);
            setPendingConfirmationId(null);
          }}
          onGroupCreated={(code) => {
            setGroupCode(code);
            window.history.replaceState({}, '', `/?group=${code}`);
          }}
        />
      )}

      {showOrdersDrawer && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-sm">
          <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-100 px-5 py-4">
              <h2 className="text-base font-extrabold text-stone-900">Your Orders ({orders.length})</h2>
              <button type="button" onClick={() => setShowOrdersDrawer(false)} className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3 scrollbar-thin">
              {orders.length === 0 ? (
                <p className="text-xs text-stone-400 text-center py-8">No orders placed yet.</p>
              ) : (
                orders.map((o) => (
                  <OrderTracker
                    key={o.id}
                    order={o}
                    onCancel={handleCancelOrder}
                    onAdvance={handleAdvanceOrder}
                  />
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
