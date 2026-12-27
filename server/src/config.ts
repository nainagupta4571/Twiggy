import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..', '..');

dotenv.config({ path: path.join(ROOT_DIR, '.env') });

export const CITY_COORDS: Record<string, { lat: number; lng: number; defaultAddress: string }> = {
  Bengaluru: { lat: 12.96801, lng: 77.5871, defaultAddress: '100 Feet Road, Indiranagar, Bengaluru' },
  Mumbai: { lat: 19.05897, lng: 72.87822, defaultAddress: 'Linking Road, Bandra West, Mumbai' },
  Delhi: { lat: 28.62248, lng: 77.21457, defaultAddress: 'Connaught Place, Block B, New Delhi' },
  Hyderabad: { lat: 17.38923, lng: 78.48036, defaultAddress: 'Road No. 12, Banjara Hills, Hyderabad' },
  Pune: { lat: 18.51159, lng: 73.87447, defaultAddress: 'FC Road, Shivajinagar, Pune' },
  Chennai: { lat: 13.06893, lng: 80.27467, defaultAddress: 'Nungambakkam High Road, Chennai' },
};

export function normalizeCity(city?: string | null): string {
  if (!city) return 'Bengaluru';
  const c = city.trim().toLowerCase();
  if (c === 'bangalore' || c === 'bengaluru' || c === 'blr') return 'Bengaluru';
  if (c === 'bombay' || c === 'mumbai' || c === 'bom') return 'Mumbai';
  if (c === 'new delhi' || c === 'delhi' || c === 'del' || c === 'ncr') return 'Delhi';
  if (c === 'hyderabad' || c === 'hyd') return 'Hyderabad';
  if (c === 'pune' || c === 'pnq') return 'Pune';
  if (c === 'madras' || c === 'chennai' || c === 'maa') return 'Chennai';
  const match = Object.keys(CITY_COORDS).find((k) => k.toLowerCase() === c);
  return match ?? 'Bengaluru';
}

export const config = {
  port: Number(process.env.PORT ?? 3001),
  host: process.env.HOST ?? '0.0.0.0',
  tokenSecret: process.env.TOKEN_SECRET ?? 'twiggy-genie-dev-secret-change-in-production',
  dbPath: process.env.DB_PATH
    ? path.resolve(ROOT_DIR, process.env.DB_PATH)
    : path.join(ROOT_DIR, 'data', 'twiggy.sqlite'),
  datasetDir: path.join(ROOT_DIR, 'data', 'dataset', 'twiggy_genie_v1'),
  orderSimIntervalMs: Number(process.env.ORDER_SIM_INTERVAL_MS ?? 4000),
  confirmationTtlMs: Number(process.env.CONFIRMATION_TTL_MS ?? 5 * 60 * 1000),
  highValueThreshold: Number(process.env.HIGH_VALUE_THRESHOLD ?? 2000),
  deliveryFeeFlat: 29,
  freeDeliveryAbove: 499,
  taxRate: 0.05,
  corsOrigin: process.env.CORS_ORIGIN ?? '*',
  llm: {
    provider: (process.env.LLM_PROVIDER ?? '').trim().toLowerCase(),
    model: (process.env.LLM_MODEL ?? '').trim(),
    baseUrl: (process.env.LLM_BASE_URL ?? '').trim(),
    geminiApiKey: (process.env.GEMINI_API_KEY ?? '').trim(),
    openaiApiKey: (process.env.OPENAI_API_KEY ?? '').trim(),
    groqApiKey: (process.env.GROQ_API_KEY ?? '').trim(),
    openrouterApiKey: (process.env.OPENROUTER_API_KEY ?? '').trim(),
  },
};
