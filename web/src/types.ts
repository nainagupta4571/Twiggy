export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface User {
  id: string;
  email: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: Diet;
  allergens: string[];
  budget: number;
  created_at: string;
}

export interface CartItem {
  dish_id: string;
  restaurant_id: string;
  restaurant_name: string;
  name: string;
  price: number;
  quantity: number;
  line_total: number;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
  rating: number;
}

export interface Cart {
  user_id: string;
  restaurant_id: string | null;
  restaurant_name: string | null;
  restaurant_is_open: boolean;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  distance_km: number | null;
  eta_minutes: number | null;
  delivery_address: string;
  cart_hash: string;
  warnings: string[];
  requires_high_value_confirm: boolean;
}

export interface Order {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  items: Array<{
    dish_id: string;
    name: string;
    price: number;
    quantity: number;
    line_total: number;
    veg_type: string;
    jain_friendly: boolean;
    spice_level: number;
    allergens: string[];
  }>;
  delivery_address: string;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  eta_minutes: number;
  status: OrderStatus;
  status_history: Array<{ status: OrderStatus; timestamp: string; note?: string }>;
  confirmation_id: string;
  created_at: string;
  updated_at: string;
  can_cancel: boolean;
}

export interface ToolTraceEntry {
  id: string;
  name: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
  ok: boolean;
  duration_ms: number;
  guardrail_blocked?: boolean;
  guardrail_code?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'status';
  content: string;
  tool_calls?: ToolTraceEntry[];
  preview?: Record<string, unknown> | null;
  order?: Order | null;
  created_at: string;
  streaming?: boolean;
}

export interface RestaurantResult {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  injection_detected: boolean;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  travel_minutes: number;
  min_eta_minutes: number;
  avg_price: number;
  matching_dish_count: number;
}

export interface MenuDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
  safe_for_user: boolean;
  blocked_reason: string | null;
}

export interface Preferences {
  order_count: number;
  usual_order: {
    dish_id: string;
    name: string;
    restaurant_id: string;
    restaurant_name: string;
    price: number;
    count: number;
  } | null;
  favorite_restaurant: { id: string; name: string; count: number } | null;
  avg_spend: number | null;
  preferred_spice_level: number | null;
}

export interface SuggestionData {
  meal_slot: string;
  weather: string;
  label: string;
  suggestions: Array<{
    dish_id: string;
    name: string;
    restaurant_id: string;
    restaurant_name: string;
    cuisine: string;
    price: number;
    spice_level: number;
    eta_minutes: number;
    rating: number;
    prompt: string;
  }>;
}

export interface GroupOrder {
  code: string;
  title: string;
  status: string;
  host_user_id: string;
  host_name: string;
  restaurant_id: string;
  restaurant_name: string;
  cuisine: string;
  city: string;
  is_open: boolean;
  rating: number;
  items: Array<{
    id: string;
    participant_name: string;
    dish_id: string;
    name: string;
    price: number;
    quantity: number;
    line_total: number;
    veg_type: string;
    jain_friendly: boolean;
    spice_level: number;
    allergens: string[];
    added_at: string;
  }>;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
}
