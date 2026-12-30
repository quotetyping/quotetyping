import type { Result } from '../engine/session';
import { type Settings, cleanSettings } from './settings';

export interface ResultRecord extends Result {
  id?: number;
  at: number;
  lang: string;
  layout: string;
  input: string;
  mode: string;
  length: number;
  ref?: string;
}

export interface Store {
  settings(): Settings;
  saveSettings(patch: Partial<Settings>): Settings;
  onSettings(listener: (s: Settings) => void): () => void;

  addResult(r: ResultRecord): Promise<number>;
  addResults(list: readonly ResultRecord[]): Promise<void>;
  results(since?: number): Promise<ResultRecord[]>;
  clearResults(): Promise<void>;

  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;

  clearAll(): Promise<void>;
}

const SETTINGS_KEY = 'qt.settings';
const DB_NAME = 'quotetyping';
const DB_VERSION = 1;

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

export class BrowserStore implements Store {
  private current: Settings;
  private readonly listeners = new Set<(s: Settings) => void>();
  private db: Promise<IDBDatabase> | undefined;

  constructor() {
    let raw: unknown;
    try {
      raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null');
    } catch {
      raw = null; // storage blocked or broken JSON: defaults
    }
    this.current = cleanSettings(raw);
    // Another tab changed the settings.
    addEventListener('storage', (e) => {
      if (e.key !== SETTINGS_KEY) return;
      try {
        this.current = cleanSettings(JSON.parse(e.newValue ?? 'null'));
      } catch {
        return; // broken JSON: keep what this page has
      }
      for (const l of this.listeners) l(this.current);
    });
  }

  settings(): Settings {
    return this.current;
  }

  saveSettings(patch: Partial<Settings>): Settings {
    this.current = cleanSettings({ ...this.current, ...patch });
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.current));
      localStorage.setItem('qt-theme', this.current.theme); // read before first paint
    } catch {
      // Storage blocked (private mode): settings last for this page only.
    }
    for (const l of this.listeners) l(this.current);
    return this.current;
  }

  onSettings(listener: (s: Settings) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private open(): Promise<IDBDatabase> {
    this.db ??= new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        const results = db.createObjectStore('results', { keyPath: 'id', autoIncrement: true });
        results.createIndex('at', 'at');
        db.createObjectStore('kv');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB unavailable'));
    });
    return this.db;
  }

  private async tx(name: 'results' | 'kv', mode: IDBTransactionMode): Promise<IDBObjectStore> {
    return (await this.open()).transaction(name, mode).objectStore(name);
  }

  async addResult(r: ResultRecord): Promise<number> {
    const rest: Omit<ResultRecord, 'id'> & { id?: number } = { ...r };
    delete rest.id; // assigned by the database
    return Number(await request((await this.tx('results', 'readwrite')).add(rest)));
  }

  async addResults(list: readonly ResultRecord[]): Promise<void> {
    const results = await this.tx('results', 'readwrite');
    await new Promise<void>((resolve, reject) => {
      const tx = results.transaction;
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write failed'));
      for (const r of list) {
        const rest: Omit<ResultRecord, 'id'> & { id?: number } = { ...r };
        delete rest.id;
        results.add(rest);
      }
    });
  }

  async results(since = 0): Promise<ResultRecord[]> {
    const index = (await this.tx('results', 'readonly')).index('at');
    const all = await request(index.getAll(IDBKeyRange.lowerBound(since)));
    return (all as ResultRecord[]).reverse();
  }

  async clearResults(): Promise<void> {
    await request((await this.tx('results', 'readwrite')).clear());
  }

  async get<T>(key: string): Promise<T | undefined> {
    return (await request((await this.tx('kv', 'readonly')).get(key))) as T | undefined;
  }

  async set(key: string, value: unknown): Promise<void> {
    await request((await this.tx('kv', 'readwrite')).put(value, key));
  }

  async clearAll(): Promise<void> {
    try {
      localStorage.removeItem(SETTINGS_KEY);
      localStorage.removeItem('qt-theme');
    } catch {
      // Storage blocked: nothing was saved there.
    }
    this.current = cleanSettings(null);
    await this.clearResults();
    await request((await this.tx('kv', 'readwrite')).clear());
    for (const l of this.listeners) l(this.current);
  }
}

let store: Store | undefined;
export const getStore = (): Store => (store ??= new BrowserStore());
