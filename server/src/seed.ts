import fs from 'node:fs';
import path from 'node:path';
import { CITY_COORDS, config } from './config.js';
import type { DatabaseSync } from 'node:sqlite';
import { getDb } from './db.js';
import { hashPassword } from './auth.js';

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export function seedDatabase(db: DatabaseSync = getDb(), options?: { force?: boolean }): {
  restaurants: number;
  dishes: number;
  demoUserCreated: boolean;
} {
  const existing = db.prepare('SELECT COUNT(*) as c FROM restaurants').get() as { c: number };
  if (Number(existing.c) > 0 && !options?.force) {
    const dCount = db.prepare('SELECT COUNT(*) as c FROM dishes').get() as { c: number };
    return {
      restaurants: Number(existing.c),
      dishes: Number(dCount.c),
      demoUserCreated: false,
    };
  }

  const restaurantsPath = path.join(config.datasetDir, 'restaurants.json');
  const dishesPath = path.join(config.datasetDir, 'dishes.json');

  const restaurants = JSON.parse(fs.readFileSync(restaurantsPath, 'utf-8')) as RawRestaurant[];
  const dishes = JSON.parse(fs.readFileSync(dishesPath, 'utf-8')) as RawDish[];

  db.exec('BEGIN');
  try {
    if (options?.force) {
      db.exec('DELETE FROM dishes');
      db.exec('DELETE FROM restaurants');
    }

    const insertRestaurant = db.prepare(`
      INSERT OR REPLACE INTO restaurants
        (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const r of restaurants) {
      insertRestaurant.run(
        r.id,
        r.name,
        r.city,
        r.cuisine,
        r.description,
        r.lat,
        r.lng,
        r.rating,
        r.open_hours,
        r.is_open ? 1 : 0,
        r.price_band,
      );
    }

    const insertDish = db.prepare(`
      INSERT OR REPLACE INTO dishes
        (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens_json, price, prep_minutes, rating)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const d of dishes) {
      insertDish.run(
        d.id,
        d.restaurant_id,
        d.name,
        d.veg_type,
        d.jain_friendly ? 1 : 0,
        d.spice_level,
        JSON.stringify(d.allergens ?? []),
        d.price,
        d.prep_minutes,
        d.rating,
      );
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  // Create a friendly demo user with 2 past orders so G2 ("your usual?") works immediately
  const existingDemo = db.prepare('SELECT id FROM users WHERE email = ?').get('demo@twiggy.ai');
  let demoUserCreated = false;
  if (!existingDemo) {
    const blr = CITY_COORDS.Bengaluru;
    const now = new Date().toISOString();
    const demoId = 'U_DEMO_BLR';
    db.prepare(`
      INSERT INTO users (id, email, password_hash, name, city, address, lat, lng, diet, allergens_json, budget, is_eval, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(
      demoId,
      'demo@twiggy.ai',
      hashPassword('twiggy123'),
      'Aarav Sharma',
      'Bengaluru',
      blr.defaultAddress,
      blr.lat,
      blr.lng,
      'veg',
      JSON.stringify(['peanut']),
      500,
      now,
    );

    // Seed two past delivered orders from R001 for preference memory demo
    const pastDish = db.prepare('SELECT * FROM dishes WHERE id = ?').get('D0001') as Record<string, unknown> | undefined;
    const pastRest = db.prepare('SELECT * FROM restaurants WHERE id = ?').get('R001') as Record<string, unknown> | undefined;
    if (pastDish && pastRest) {
      for (let i = 1; i <= 2; i++) {
        const pastTime = new Date(Date.now() - i * 86400 * 1000 * 2).toISOString();
        const price = Number(pastDish.price);
        const deliveryFee = 29;
        const tax = Math.round(price * 0.05 * 100) / 100;
        const total = Math.round((price + deliveryFee + tax) * 100) / 100;
        db.prepare(`
          INSERT OR IGNORE INTO orders
            (id, user_id, restaurant_id, restaurant_name, items_json, delivery_address, subtotal, delivery_fee, tax, total, eta_minutes, status, status_history_json, confirmation_id, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DELIVERED', ?, ?, ?, ?)
        `).run(
          `ORD_DEMO_${i}`,
          demoId,
          String(pastRest.id),
          String(pastRest.name),
          JSON.stringify([
            {
              dish_id: String(pastDish.id),
              name: String(pastDish.name),
              price,
              quantity: 1,
              line_total: price,
              veg_type: String(pastDish.veg_type),
              jain_friendly: Boolean(pastDish.jain_friendly),
              spice_level: Number(pastDish.spice_level),
              allergens: JSON.parse(String(pastDish.allergens_json ?? '[]')),
            },
          ]),
          blr.defaultAddress,
          price,
          deliveryFee,
          tax,
          total,
          24,
          JSON.stringify([
            { status: 'PLACED', timestamp: pastTime },
            { status: 'ACCEPTED', timestamp: pastTime },
            { status: 'PREPARING', timestamp: pastTime },
            { status: 'OUT_FOR_DELIVERY', timestamp: pastTime },
            { status: 'DELIVERED', timestamp: pastTime },
          ]),
          `CONF_DEMO_${i}`,
          pastTime,
          pastTime,
        );
      }
    }
    demoUserCreated = true;
  }

  return { restaurants: restaurants.length, dishes: dishes.length, demoUserCreated };
}

// Allow running directly via `npm run seed`
const isMain = process.argv[1] && path.resolve(process.argv[1]).endsWith('seed.ts') || (process.argv[1] && path.resolve(process.argv[1]).endsWith('seed.js'));
if (isMain) {
  const result = seedDatabase(getDb(), { force: process.argv.includes('--force') });
  console.log(`Seeded ${result.restaurants} restaurants and ${result.dishes} dishes (demoUserCreated=${result.demoUserCreated}).`);
}
