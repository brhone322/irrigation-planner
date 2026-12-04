// The data model. Plain JSON-friendly objects so they can be stored
// on-device now and synced to Google Drive later without conversion.

import type { PartGroup, PartTypeId } from './catalog';
import type { Estimate } from './estimate';
import type { LatLng } from './geo';
import type { InstallChoices, LineItem } from './pricing';
import type { RepairQuote } from './repairs';
import type { EstimatingRules, HeadType, PricingMode, Settings } from './settings';

export const SCHEMA_VERSION = 5;

export type PinKind = 'controller' | 'valve' | 'backflow' | 'rainSensor' | 'waterSource' | 'problem' | 'other';

export const PIN_KINDS: { kind: PinKind; label: string; color: string; letter: string }[] = [
  { kind: 'controller', label: 'Controller', color: '#2563eb', letter: 'C' },
  { kind: 'valve', label: 'Valve box', color: '#16a34a', letter: 'V' },
  { kind: 'backflow', label: 'Backflow', color: '#9333ea', letter: 'B' },
  { kind: 'rainSensor', label: 'Rain sensor', color: '#0891b2', letter: 'R' },
  { kind: 'waterSource', label: 'Water source / meter', color: '#0369a1', letter: 'W' },
  { kind: 'problem', label: 'Problem spot', color: '#dc2626', letter: '!' },
  { kind: 'other', label: 'Other', color: '#525252', letter: '•' },
];

export const HEAD_COLORS: Record<HeadType, string> = {
  spray: '#3b82f6',
  rotor: '#22c55e',
  drip: '#f59e0b',
};

export const HEAD_LABELS: Record<HeadType, string> = { spray: 'Spray', rotor: 'Rotor', drip: 'Drip' };

export function pinKindInfo(kind: PinKind) {
  return PIN_KINDS.find((k) => k.kind === kind) ?? PIN_KINDS[PIN_KINDS.length - 1];
}

export interface Pin {
  id: string;
  kind: PinKind;
  position: LatLng;
  note: string;
  /** Repair work needed here. Only offered on problem spots. */
  tasks?: RepairTask[];
}

/** A repair task template (from Settings) and how many of it. */
export interface RepairTask {
  templateId: string;
  qty: number;
}

export type Surface = 'turf' | 'bed';

export interface Area {
  id: string;
  ring: LatLng[];
  surface: Surface;
  headType: HeadType;
  /** Zone number he assigns; optional until the design is settled. */
  zone?: number;
  note: string;
}

export type VisitType = 'install' | 'repair' | 'inspection' | 'timer' | 'other';

export const VISIT_TYPES: { type: VisitType; label: string }[] = [
  { type: 'install', label: 'Install' },
  { type: 'repair', label: 'Repair' },
  { type: 'inspection', label: 'Inspection' },
  { type: 'timer', label: 'Timer' },
  { type: 'other', label: 'Other' },
];

export interface Visit {
  id: string;
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  type: VisitType;
  notes: string;
  /** The saved quote this visit carried out, if any. */
  quoteId?: string;
}

/** A part he adds by hand; marked up with its group like any other part. */
export interface CustomLine {
  id: string;
  label: string;
  qty: number;
  unitCost: number; // cents
  group: PartGroup;
}

/** The quote form. The optional fields are only used by cost-plus pricing. */
export interface QuoteDraft extends InstallChoices {
  /** Quantities he typed; every other line keeps following the map. */
  qtyOverrides?: Partial<Record<PartTypeId, number>>;
  /** Catalog options picked for this quote instead of the default. */
  optionOverrides?: Partial<Record<PartTypeId, string>>;
  customLines?: CustomLine[];
}

/** The repair form. The task list itself follows the problem pins. */
export interface RepairDraft {
  /** Per template id: how many he added (or took off) on top of the pins' tasks. */
  adjustments?: Record<string, number>;
  /** Catalog options picked for this quote instead of the default. */
  optionOverrides?: Partial<Record<PartTypeId, string>>;
}

export type QuoteKind = 'install' | 'repair';

export const QUOTE_KIND_LABELS: Record<QuoteKind, string> = { install: 'Install', repair: 'Repair' };

export interface Property {
  schemaVersion: number;
  id: string;
  customerName: string;
  phone: string;
  address: string;
  center: LatLng;
  zoom: number;
  /** Measured or estimated water supply at the source, if known. */
  availableGpm?: number;
  notes: string;
  pins: Pin[];
  areas: Area[];
  /** The quote form as he left it, so it survives switching tabs or apps. */
  quoteDraft?: QuoteDraft;
  repairDraft?: RepairDraft;
  quotes: SavedQuote[];
  /** In the order they were logged; sort with visitsNewestFirst. */
  visits: Visit[];
  createdAt: string;
  updatedAt: string;
}

/** How much of the design the customer sees on the quote image. */
export type QuoteDetail = 'zones' | 'full';

/** Pins shown on a zones-only quote; everything else is his private record. */
export const ZONES_ONLY_PIN_KINDS: readonly PinKind[] = ['controller', 'backflow', 'rainSensor'];

/**
 * A quote as sent. Prices are frozen at creation so later rate changes in
 * Settings never alter a quote the customer already has.
 */
export interface SavedQuote {
  id: string;
  number: string;
  createdAt: string;
  kind: QuoteKind;
  /** Install quotes only. */
  choices?: InstallChoices;
  /** Install quotes only. */
  pricingMode?: PricingMode;
  /** Cost-plus only: the parts, rules and group prices behind the line items. */
  costPlus?: { estimate: Estimate; rules: EstimatingRules; labor: Settings['labor'] };
  /** Repair quotes only: the tasks, parts and rates behind the line items. */
  repair?: { quote: RepairQuote; rules: EstimatingRules; labor: Settings['labor'] };
  /** What the customer sees: priced items or tasks, or group totals for cost-plus. */
  lineItems: LineItem[];
  total: number; // cents
  laborHours: number;
  workdays: number;
  detail: QuoteDetail;
  note: string;
  /** The design as it was when quoted, so later map edits don't change it. */
  design: { areas: Area[]; pins: Pin[] };
}

export function newId(): string {
  return crypto.randomUUID();
}

export function newProperty(center: LatLng, address = ''): Property {
  const now = new Date().toISOString();
  return {
    schemaVersion: SCHEMA_VERSION,
    id: newId(),
    customerName: '',
    phone: '',
    address,
    center,
    zoom: 19,
    notes: '',
    pins: [],
    areas: [],
    quotes: [],
    visits: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function propertyTitle(p: Property): string {
  return p.customerName || p.address || 'Untitled property';
}

/** Bring a stored property up to the current schema. */
export function migrateProperty(raw: Property): Property {
  const p = { ...raw };
  if ((p.schemaVersion ?? 1) < 2) {
    p.quotes = p.quotes ?? [];
  }
  if ((p.schemaVersion ?? 1) < 3) {
    p.visits = p.visits ?? [];
  }
  if ((p.schemaVersion ?? 1) < 4) {
    // Every quote saved before cost-plus pricing was flat per zone.
    p.quotes = (p.quotes ?? []).map((q) => ({ ...q, pricingMode: q.pricingMode ?? 'perZone' }));
  }
  if ((p.schemaVersion ?? 1) < 5) {
    // Only install quotes existed before. Pins simply have no tasks yet.
    p.quotes = (p.quotes ?? []).map((q) => ({ ...q, kind: q.kind ?? 'install' }));
  }
  p.schemaVersion = SCHEMA_VERSION;
  return p;
}

/** e.g. "2026-1204-2" for the second quote on a property made Dec 4, 2026. */
export function quoteNumber(p: Property, now = new Date()): string {
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${mm}${dd}-${p.quotes.length + 1}`;
}
