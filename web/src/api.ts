import type {
  Cart,
  GroupOrder,
  MenuDish,
  Order,
  Preferences,
  RestaurantResult,
  SuggestionData,
  ToolTraceEntry,
  User,
} from './types';

const TOKEN_KEY = 'twiggy_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const res = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const data = (await res.json()) as T & { message?: string; error?: string };
  if (!res.ok) {
    throw new Error(data.message || data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  health: () => request<{ ok: boolean; llm: { provider: string; model: string }; cities: string[] }>('/api/health'),

  signup: (payload: {
    email: string;
    password: string;
    name?: string;
    city?: string;
    address?: string;
    diet?: string;
    allergens?: string[];
    budget?: number;
  }) => request<{ token: string; user: User }>('/api/auth/signup', { method: 'POST', body: JSON.stringify(payload) }),

  login: (email: string, password: string) =>
    request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  me: () => request<{ user: User; token: string }>('/api/auth/me'),

  updateProfile: (updates: Partial<Pick<User, 'name' | 'city' | 'address' | 'diet' | 'allergens' | 'budget'>>) =>
    request<{ user: User }>('/api/auth/me', { method: 'PUT', body: JSON.stringify(updates) }),

  createEvalToken: (profile: { diet: string; allergens: string[]; city: string; budget: number }) =>
    request<{ token: string; user: User }>('/api/eval/token', { method: 'POST', body: JSON.stringify(profile) }),

  searchRestaurants: (params: Record<string, string | number | boolean | undefined>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '' && v !== false) qs.set(k, String(v));
    }
    return request<{ results: RestaurantResult[]; total_matches: number }>(`/api/restaurants?${qs.toString()}`);
  },

  getMenu: (restaurantId: string, includeRestricted = true) =>
    request<{ restaurant: RestaurantResult; items: MenuDish[]; total_dishes: number }>(
      `/api/restaurants/${restaurantId}/menu?include_restricted=${includeRestricted}`,
    ),

  getCart: () => request<{ ok: boolean; cart: Cart }>('/api/cart'),

  addToCart: (dish_id: string, quantity = 1, replace_cart = false) =>
    request<{ ok: boolean; cart?: Cart; message?: string; code?: string }>('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({ dish_id, quantity, replace_cart }),
    }),

  updateCartItem: (dishId: string, quantity: number) =>
    request<{ ok: boolean; cart: Cart }>(`/api/cart/items/${dishId}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    }),

  clearCart: () => request<{ ok: boolean; cart: Cart }>('/api/cart', { method: 'DELETE' }),

  previewOrder: () =>
    request<{
      ok: boolean;
      confirmation_id?: string;
      requires_high_value_confirm?: boolean;
      summary?: Record<string, unknown>;
      message?: string;
    }>('/api/orders/preview', { method: 'POST' }),

  placeOrder: (confirmation_id: string, confirm_high_value = false) =>
    request<{ ok: boolean; order?: Order; message?: string; code?: string }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ confirmation_id, confirm_high_value }),
    }),

  getOrders: () => request<{ ok: boolean; orders: Order[] }>('/api/orders'),

  cancelOrder: (orderId: string) =>
    request<{ ok: boolean; order?: Order; message?: string }>(`/api/orders/${orderId}/cancel`, { method: 'POST' }),

  advanceOrder: (orderId: string) =>
    request<{ ok: boolean; order: Order }>(`/api/orders/${orderId}/advance`, { method: 'POST' }),

  getPreferences: () => request<{ ok: boolean; preferences: Preferences }>('/api/preferences'),

  getSuggestions: (weather = 'clear') =>
    request<{ ok: boolean } & SuggestionData>(`/api/suggestions?weather=${encodeURIComponent(weather)}`),

  createGroupOrder: (restaurant_id: string, title?: string) =>
    request<{ ok: boolean; group: GroupOrder }>('/api/group-orders', {
      method: 'POST',
      body: JSON.stringify({ restaurant_id, title }),
    }),

  getGroupOrder: (code: string) =>
    request<{ ok: boolean; group: GroupOrder; menu: Array<{ id: string; name: string; price: number; veg_type: string; jain_friendly: boolean; spice_level: number; allergens: string[]; rating: number }> }>(
      `/api/group-orders/${code}`,
    ),

  addGroupOrderItem: (code: string, payload: { participant_name: string; dish_id: string; quantity: number; diet?: string; allergens?: string[] }) =>
    request<{ ok: boolean; group: GroupOrder }>(`/api/group-orders/${code}/items`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  importGroupOrder: (code: string) =>
    request<{ ok: boolean; cart: Cart; skipped: Array<{ participant_name: string; name: string; reason: string }> }>(
      `/api/group-orders/${code}/import`,
      { method: 'POST' },
    ),
};

export interface StreamHandlers {
  onMeta?: (data: { conversation_id: string; provider: string; model: string }) => void;
  onToolStart?: (data: { id: string; name: string; args: Record<string, unknown> }) => void;
  onToolEnd?: (data: { entry: ToolTraceEntry }) => void;
  onDelta?: (data: { text: string }) => void;
  onCartUpdate?: (data: { cart: Cart }) => void;
  onPreview?: (data: { preview: Record<string, unknown> }) => void;
  onOrderPlaced?: (data: { order: Order }) => void;
  onDone?: (data: {
    conversation_id: string;
    reply: string;
    tool_calls: ToolTraceEntry[];
    cart: Cart;
    preview: Record<string, unknown> | null;
    order: Order | null;
    latency_ms: number;
  }) => void;
  onError?: (message: string) => void;
}

export async function streamChatMessage(
  message: string,
  conversation_id: string | undefined,
  handlers: StreamHandlers,
): Promise<void> {
  const token = getStoredToken();
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ message, conversation_id }),
  });

  if (!res.ok || !res.body) {
    handlers.onError?.(`Chat request failed (${res.status})`);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() ?? '';

    for (const chunk of chunks) {
      let event = 'message';
      let dataStr = '';
      for (const line of chunk.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;
      try {
        const parsed = JSON.parse(dataStr);
        if (event === 'meta') handlers.onMeta?.(parsed);
        else if (event === 'tool_start') handlers.onToolStart?.(parsed);
        else if (event === 'tool_end') handlers.onToolEnd?.(parsed);
        else if (event === 'delta') handlers.onDelta?.(parsed);
        else if (event === 'cart_update') handlers.onCartUpdate?.(parsed);
        else if (event === 'preview') handlers.onPreview?.(parsed);
        else if (event === 'order_placed') handlers.onOrderPlaced?.(parsed);
        else if (event === 'done') handlers.onDone?.(parsed);
        else if (event === 'error') handlers.onError?.(parsed.message || 'Stream error');
      } catch {
        // ignore partial JSON
      }
    }
  }
}
