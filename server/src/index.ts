import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type Request, type Response } from 'express';
import { CITY_COORDS, config, ROOT_DIR } from './config.js';
import { getDb, publicUser, rowToUser } from './db.js';
import { seedDatabase } from './seed.js';
import {
  createEvalUser,
  createUser,
  requireAuth,
  signToken,
  updateUserProfile,
  verifyPassword,
  type AuthedRequest,
} from './auth.js';
import {
  addGroupOrderItem,
  addToCart,
  advanceOrderStatus,
  cancelOrder,
  clearCart,
  createGroupOrder,
  getContextualSuggestions,
  getGroupOrder,
  getMenu,
  getOrderForUser,
  getUserPreferences,
  importGroupOrderToCart,
  listOrdersForUser,
  ORDER_LIFECYCLE,
  orderEvents,
  placeOrder,
  previewOrder,
  searchRestaurants,
  updateCartItem,
  viewCart,
  type OrderView,
} from './commerce.js';
import { handleMcpHttpRequest } from './mcp/server.js';
import { getConversationMessages, listConversations, runGenieTurn } from './agent/genie.js';
import { resolveLlmConfig } from './agent/llm.js';

export function createApp() {
  const db = getDb();
  const seeded = seedDatabase(db);
  console.log(
    `[Twiggy] DB ready: ${seeded.restaurants} restaurants, ${seeded.dishes} dishes (demoUserCreated=${seeded.demoUserCreated}).`,
  );

  const app = express();
  app.use(cors({ origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(','), credentials: true }));
  app.use(express.json({ limit: '2mb' }));

  // Health & metadata
  app.get('/api/health', (_req: Request, res: Response) => {
    const llm = resolveLlmConfig();
    res.json({
      ok: true,
      service: 'twiggy-genie',
      version: '1.0.0',
      cities: Object.keys(CITY_COORDS),
      llm: { provider: llm.provider, model: llm.model },
      mcp_endpoint: '/mcp',
      high_value_threshold: config.highValueThreshold,
    });
  });

  // REQUIRED EVAL CONTRACT:
  // POST /api/eval/token -> {"diet": "veg"|"jain"|"eggetarian"|"nonveg", "allergens": [...], "city": "...", "budget": 500}
  // creates a fresh user with that profile and returns {"token": "..."}
  app.post('/api/eval/token', (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const result = createEvalUser({
        diet: typeof body.diet === 'string' ? body.diet : 'nonveg',
        allergens: Array.isArray(body.allergens) ? body.allergens.map(String) : [],
        city: typeof body.city === 'string' ? body.city : 'Bengaluru',
        budget: body.budget !== undefined ? Number(body.budget) : 500,
        address: typeof body.address === 'string' ? body.address : undefined,
        lat: body.lat !== undefined ? Number(body.lat) : undefined,
        lng: body.lng !== undefined ? Number(body.lng) : undefined,
        name: typeof body.name === 'string' ? body.name : undefined,
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({
        error: 'INVALID_PROFILE',
        message: err instanceof Error ? err.message : 'Failed to create eval user',
      });
    }
  });

  // Remote Streamable HTTP MCP Endpoint (per-user Bearer auth)
  app.all('/mcp', (req: Request, res: Response) => {
    void handleMcpHttpRequest(req, res);
  });

  // Auth routes (M1)
  app.post('/api/auth/signup', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'INVALID_EMAIL', message: 'Please provide a valid email address.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'WEAK_PASSWORD', message: 'Password must be at least 6 characters.' });
      return;
    }
    const existing = getDb().prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      res.status(409).json({ error: 'EMAIL_EXISTS', message: 'An account with this email already exists.' });
      return;
    }
    const { user, token } = createUser({
      email,
      password,
      name: typeof body.name === 'string' ? body.name : undefined,
      city: typeof body.city === 'string' ? body.city : 'Bengaluru',
      address: typeof body.address === 'string' ? body.address : undefined,
      diet: typeof body.diet === 'string' ? body.diet : 'veg',
      allergens: Array.isArray(body.allergens) ? body.allergens.map(String) : [],
      budget: body.budget !== undefined ? Number(body.budget) : 500,
    });
    res.status(201).json({ token, user: publicUser(user) });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const row = getDb().prepare('SELECT * FROM users WHERE email = ?').get(email) as
      | Record<string, unknown>
      | undefined;
    if (!row || !verifyPassword(password, String(row.password_hash))) {
      res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' });
      return;
    }
    const user = rowToUser(row);
    const token = signToken(user);
    res.json({ token, user: publicUser(user) });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ user: publicUser(req.user!), token: req.token });
  });

  app.put('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const updated = updateUserProfile(req.user!.id, {
      name: typeof body.name === 'string' ? body.name : undefined,
      city: typeof body.city === 'string' ? body.city : undefined,
      address: typeof body.address === 'string' ? body.address : undefined,
      lat: body.lat !== undefined ? Number(body.lat) : undefined,
      lng: body.lng !== undefined ? Number(body.lng) : undefined,
      diet: typeof body.diet === 'string' ? body.diet : undefined,
      allergens: Array.isArray(body.allergens) ? body.allergens.map(String) : undefined,
      budget: body.budget !== undefined ? Number(body.budget) : undefined,
    });
    res.json({ user: publicUser(updated) });
  });

  // Commerce API (M2)
  app.get('/api/restaurants', requireAuth, (req: AuthedRequest, res: Response) => {
    const q = req.query;
    const result = searchRestaurants(req.user!, {
      query: typeof q.query === 'string' ? q.query : undefined,
      city: typeof q.city === 'string' ? q.city : undefined,
      cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
      veg_only: q.veg_only === 'true',
      jain_only: q.jain_only === 'true',
      max_price: q.max_price ? Number(q.max_price) : undefined,
      min_rating: q.min_rating ? Number(q.min_rating) : undefined,
      max_eta_minutes: q.max_eta_minutes ? Number(q.max_eta_minutes) : undefined,
      min_spice: q.min_spice !== undefined && q.min_spice !== '' ? Number(q.min_spice) : undefined,
      max_spice: q.max_spice !== undefined && q.max_spice !== '' ? Number(q.max_spice) : undefined,
      exclude_allergens:
        typeof q.exclude_allergens === 'string' && q.exclude_allergens
          ? q.exclude_allergens.split(',').map((s) => s.trim())
          : undefined,
      open_only: q.open_only === 'true',
      limit: q.limit ? Number(q.limit) : 20,
    });
    res.json(result);
  });

  app.get('/api/restaurants/:id/menu', requireAuth, (req: AuthedRequest, res: Response) => {
    const q = req.query;
    const result = getMenu(req.user!, {
      restaurant_id: String(req.params.id),
      search: typeof q.search === 'string' ? q.search : undefined,
      veg_only: q.veg_only === 'true',
      jain_only: q.jain_only === 'true',
      max_price: q.max_price ? Number(q.max_price) : undefined,
      min_spice: q.min_spice !== undefined && q.min_spice !== '' ? Number(q.min_spice) : undefined,
      max_spice: q.max_spice !== undefined && q.max_spice !== '' ? Number(q.max_spice) : undefined,
      include_restricted: q.include_restricted === 'true',
    });
    if (!result.ok) {
      res.status(404).json(result);
      return;
    }
    res.json(result);
  });

  // Cart API
  app.get('/api/cart', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ ok: true, cart: viewCart(req.user!) });
  });

  app.post('/api/cart/items', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const dishId = typeof body.dish_id === 'string' ? body.dish_id : '';
    const quantity = body.quantity !== undefined ? Number(body.quantity) : 1;
    const replace_cart = Boolean(body.replace_cart);
    const result = addToCart(req.user!, dishId, quantity, { replace_cart });
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.patch('/api/cart/items/:dishId', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const quantity = Number(body.quantity ?? 0);
    const result = updateCartItem(req.user!, String(req.params.dishId), quantity);
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.delete('/api/cart/items/:dishId', requireAuth, (req: AuthedRequest, res: Response) => {
    const result = updateCartItem(req.user!, String(req.params.dishId), 0);
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.delete('/api/cart', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json(clearCart(req.user!));
  });

  // Orders API
  app.get('/api/orders', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ ok: true, orders: listOrdersForUser(req.user!) });
  });

  app.post('/api/orders/preview', requireAuth, (req: AuthedRequest, res: Response) => {
    const result = previewOrder(req.user!);
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post('/api/orders', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = placeOrder(req.user!, String(body.confirmation_id ?? ''), {
      confirm_high_value: Boolean(body.confirm_high_value),
    });
    res.status(result.ok ? 201 : 400).json(result);
  });

  app.get('/api/orders/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const order = getOrderForUser(req.user!, String(req.params.id));
    if (!order) {
      res.status(404).json({ ok: false, code: 'ORDER_NOT_FOUND', message: 'Order not found.' });
      return;
    }
    res.json({ ok: true, order });
  });

  app.post('/api/orders/:id/cancel', requireAuth, (req: AuthedRequest, res: Response) => {
    const result = cancelOrder(req.user!, String(req.params.id));
    res.status(result.ok ? 200 : 400).json(result);
  });

  // Manual step advance endpoint for interactive demos/tests
  app.post('/api/orders/:id/advance', requireAuth, (req: AuthedRequest, res: Response) => {
    const order = getOrderForUser(req.user!, String(req.params.id));
    if (!order) {
      res.status(404).json({ ok: false, code: 'ORDER_NOT_FOUND', message: 'Order not found.' });
      return;
    }
    const idx = ORDER_LIFECYCLE.indexOf(order.status);
    if (idx < 0 || idx >= ORDER_LIFECYCLE.length - 1) {
      res.json({ ok: true, order });
      return;
    }
    const next = ORDER_LIFECYCLE[idx + 1];
    const updated = advanceOrderStatus(order.id, next, `Advanced to ${next}`);
    res.json({ ok: true, order: updated });
  });

  // G3: SSE live order tracking stream
  app.get('/api/orders/:id/stream', requireAuth, (req: AuthedRequest, res: Response) => {
    const order = getOrderForUser(req.user!, String(req.params.id));
    if (!order) {
      res.status(404).json({ error: 'ORDER_NOT_FOUND' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const send = (payload: OrderView) => {
      res.write(`event: order\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    send(order);

    const listener = (updated: OrderView) => {
      send(updated);
      if (updated.status === 'DELIVERED' || updated.status === 'CANCELLED') {
        res.end();
      }
    };

    orderEvents.on(`order:${order.id}`, listener);
    const keepAlive = setInterval(() => res.write(': ping\n\n'), 15000);
    req.on('close', () => {
      clearInterval(keepAlive);
      orderEvents.off(`order:${order.id}`, listener);
    });
  });

  // G3: User-wide order updates stream pushed into Genie chat
  app.get('/api/orders/stream/all', requireAuth, (req: AuthedRequest, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const listener = (updated: OrderView) => {
      res.write(`event: order\ndata: ${JSON.stringify(updated)}\n\n`);
    };
    orderEvents.on(`user:${req.user!.id}`, listener);
    const keepAlive = setInterval(() => res.write(': ping\n\n'), 15000);
    req.on('close', () => {
      clearInterval(keepAlive);
      orderEvents.off(`user:${req.user!.id}`, listener);
    });
  });

  // G2: Preference memory from past orders
  app.get('/api/preferences', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ ok: true, preferences: getUserPreferences(req.user!) });
  });

  // Bonus: Time-of-day & weather suggestions
  app.get('/api/suggestions', requireAuth, (req: AuthedRequest, res: Response) => {
    const weather = typeof req.query.weather === 'string' ? req.query.weather : 'clear';
    const hour = req.query.hour !== undefined ? Number(req.query.hour) : undefined;
    res.json({ ok: true, ...getContextualSuggestions(req.user!, weather, hour) });
  });

  // Bonus: Group orders with shareable link
  app.post('/api/group-orders', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = createGroupOrder(
      req.user!,
      String(body.restaurant_id ?? ''),
      typeof body.title === 'string' ? body.title : undefined,
    );
    res.status(result.ok ? 201 : 400).json(result);
  });

  app.get('/api/group-orders/:code', (req: Request, res: Response) => {
    const group = getGroupOrder(String(req.params.code));
    if (!group) {
      res.status(404).json({ ok: false, code: 'GROUP_NOT_FOUND', message: 'Group order not found.' });
      return;
    }
    // Also return public menu for that restaurant so friends can browse & add items
    const rows = getDb()
      .prepare('SELECT id, name, price, veg_type, jain_friendly, spice_level, allergens_json, rating FROM dishes WHERE restaurant_id = ? ORDER BY rating DESC')
      .all(group.restaurant_id) as Record<string, unknown>[];
    const menu = rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      price: Number(r.price),
      veg_type: String(r.veg_type),
      jain_friendly: Boolean(r.jain_friendly),
      spice_level: Number(r.spice_level),
      allergens: JSON.parse(String(r.allergens_json ?? '[]')) as string[],
      rating: Number(r.rating),
    }));
    res.json({ ok: true, group, menu });
  });

  app.post('/api/group-orders/:code/items', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = addGroupOrderItem(
      String(req.params.code),
      String(body.participant_name ?? 'Guest'),
      String(body.dish_id ?? ''),
      body.quantity !== undefined ? Number(body.quantity) : 1,
      body.diet || body.allergens
        ? {
            diet: typeof body.diet === 'string' ? body.diet : undefined,
            allergens: Array.isArray(body.allergens) ? body.allergens.map(String) : undefined,
          }
        : undefined,
    );
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post('/api/group-orders/:code/import', requireAuth, (req: AuthedRequest, res: Response) => {
    const result = importGroupOrderToCart(req.user!, String(req.params.code));
    res.status(result.ok ? 200 : 400).json(result);
  });

  // Genie Agent Conversations & Streaming Chat (M4 + G1)
  app.get('/api/chat/conversations', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ ok: true, conversations: listConversations(req.user!) });
  });

  app.get('/api/chat/conversations/:id/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    const messages = getConversationMessages(req.user!, String(req.params.id));
    if (!messages) {
      res.status(404).json({ ok: false, message: 'Conversation not found.' });
      return;
    }
    res.json({ ok: true, messages });
  });

  // Non-streaming chat convenience endpoint
  app.post('/api/chat/sync', requireAuth, async (req: AuthedRequest, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message) {
      res.status(400).json({ ok: false, message: 'Message cannot be empty.' });
      return;
    }
    try {
      const result = await runGenieTurn(req.user!, {
        message,
        conversationId: typeof body.conversation_id === 'string' ? body.conversation_id : undefined,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Agent error' });
    }
  });

  // Streaming SSE chat endpoint (G1)
  app.post('/api/chat', requireAuth, async (req: AuthedRequest, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message) {
      res.status(400).json({ ok: false, message: 'Message cannot be empty.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const writeEvent = (event: string, data: unknown) => {
      if (!res.writableEnded) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };

    try {
      await runGenieTurn(
        req.user!,
        {
          message,
          conversationId: typeof body.conversation_id === 'string' ? body.conversation_id : undefined,
        },
        (evt) => writeEvent(evt.type, evt),
      );
    } catch (err) {
      writeEvent('error', { message: err instanceof Error ? err.message : 'Agent error' });
    } finally {
      if (!res.writableEnded) res.end();
    }
  });

  // Serve built frontend in production
  const webDist = path.join(ROOT_DIR, 'web', 'dist');
  if (fs.existsSync(webDist)) {
    app.use(express.static(webDist));
    app.get('/{*splat}', (req: Request, res: Response, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/mcp')) {
        next();
        return;
      }
      res.sendFile(path.join(webDist, 'index.html'));
    });
  }

  return app;
}

const isMain =
  process.argv[1] &&
  (path.resolve(process.argv[1]).endsWith('index.ts') ||
    path.resolve(process.argv[1]).endsWith('index.js'));

if (isMain) {
  const app = createApp();
  app.listen(config.port, config.host, () => {
    const llm = resolveLlmConfig();
    console.log(`[Twiggy] Server running at http://${config.host}:${config.port}`);
    console.log(`[Twiggy] Remote MCP endpoint: http://localhost:${config.port}/mcp`);
    console.log(`[Twiggy] Genie LLM provider: ${llm.provider} (${llm.model})`);
  });
}
