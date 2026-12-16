import { queryOptions } from '@tanstack/react-query';
import { apiFetch } from './client';

// Bakım Deposu (backend /maintenance-stock/): the maintenance department's own
// small stock, apart from the main warehouse. On the phone a technician finds
// an item and records one thing at a time: Ver (to a manufacturing team, a
// subcontractor or own use), Giriş, İade or Say (a count of that item).
// Quantities may go below zero; the answer says which items did.

export type SlipKind = 'in' | 'out' | 'return' | 'count';
export type DestinationType = 'subcontractor' | 'team' | 'own_use';

export interface StockItem {
  id: number;
  name: string;
  group: string;
  unit: string;
  place: string;
  min_quantity: string | null;
  quantity: string;
  is_low: boolean;
  is_active: boolean;
  last_counted_at: string | null;
  /** The main stock card it points to, for reference only. */
  stock_item?: number | null;
  stock_item_code?: string | null;
}

/** A main stock card from the stock-code search. */
export interface StockCardHit {
  id: number;
  code: string;
  name: string;
  /** In maintenance's spelling (m, lt, adet…). */
  unit: string;
  group: string;
  is_active: boolean;
  /** The maintenance item already linked to this card (one item per card). */
  maintenance_item: { id: number; name: string } | null;
}

export interface Destinations {
  subcontractors: { id: number; name: string }[];
  teams: { id: number; name: string }[];
  machines: { id: number; name: string; code: string | null }[];
}

export interface SlipBody {
  kind: SlipKind;
  lines: { item: number; quantity: string }[];
  destination_type?: DestinationType | '';
  subcontractor?: number | null;
  team?: number | null;
  machine?: number | null;
  job_no?: string;
  supplier?: string;
  note?: string;
}

export interface SlipResult {
  id: number;
  lines: { item: number; change: string; balance_after: string }[];
  went_negative: { id: number; name: string; quantity: string; unit: string }[];
}

export interface NewItemBody {
  name: string;
  stock_item?: number | null;
  group?: string;
  unit?: string;
  place?: string;
  initial_quantity?: string | null;
}

const BASE = '/maintenance-stock';

export const stockKeys = {
  all: ['maintenance-stock'] as const,
  items: ['maintenance-stock', 'items'] as const,
  destinations: ['maintenance-stock', 'destinations'] as const,
};

function results<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === 'object' && Array.isArray((data as { results?: unknown }).results)) {
    return (data as { results: T[] }).results;
  }
  return [];
}

/** Every active item; the page filters them as the user types. */
export function stockItemsQueryOptions() {
  return queryOptions({
    queryKey: stockKeys.items,
    queryFn: async ({ signal }) =>
      results<StockItem>(
        await apiFetch<unknown>(`${BASE}/items/`, { params: { page_size: 1000 }, signal }),
      ),
  });
}

export function destinationsQueryOptions() {
  return queryOptions({
    queryKey: stockKeys.destinations,
    queryFn: ({ signal }) => apiFetch<Destinations>(`${BASE}/destinations/`, { signal }),
    staleTime: 5 * 60 * 1000,
  });
}

export function postSlip(body: SlipBody) {
  return apiFetch<SlipResult>(`${BASE}/slips/`, { method: 'POST', body });
}

/**
 * Main stock cards to link a new item to (reference only). Forgiving: Turkish
 * letters, case, spacing ("m10x40" finds "M10 X 40") and word order.
 */
export function searchStockCards(term: string, signal?: AbortSignal) {
  return apiFetch<unknown>(`${BASE}/stock-cards/`, { params: { search: term }, signal }).then(
    (data) => (Array.isArray(data) ? (data as StockCardHit[]) : []),
  );
}

export function createStockItem(body: NewItemBody) {
  return apiFetch<StockItem>(`${BASE}/items/`, { method: 'POST', body });
}

/** '12', '12,5', '-3'. */
export function qty(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '–';
  const n = typeof value === 'number' ? value : Number.parseFloat(value);
  if (!Number.isFinite(n)) return String(value);
  return n.toLocaleString('tr-TR', { maximumFractionDigits: 3 });
}

/** Case- and dot-insensitive Turkish search over name, group, place and stock code. */
export function matchesSearch(item: StockItem, search: string): boolean {
  const words = search.toLocaleLowerCase('tr').split(/\s+/).filter(Boolean);
  const text =
    `${item.name} ${item.group} ${item.place} ${item.stock_item_code ?? ''}`.toLocaleLowerCase(
      'tr',
    );
  return words.every((w) => text.includes(w));
}
