/**
 * What the connector keeps: the latest snapshot from the BOVI app, when it arrived, and the queue of
 * items Claude added that the app hasn't picked up yet. Backed by Durable Object storage in production
 * and by a Map in tests.
 */

export type Snapshot = Record<string, unknown>;

export type InboxItem = { id: string; kind: 'task' | 'assignment' | 'exam' | 'idea' | 'project' | 'complete' | 'update' | 'delete' | 'attendance' | 'mark' | 'ipcc'; createdAt: number } & Record<string, unknown>;

/** What happened to an item once the app picked it up. */
export interface Receipt {
  id: string;
  kind: string;
  what: string;
  status: 'applied' | 'rejected';
  reason?: string;
  at: number;
}

export const MAX_RECEIPTS = 50;

/** A short label for an item, for receipts. */
export function describe(i: InboxItem): string {
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  if (i.kind === 'complete') return `mark ${str(i.target)} ${str(i.targetId)} ${i.done === false ? 'not done' : 'done'}`;
  if (i.kind === 'update') return `edit ${str(i.target)} ${str(i.targetId)}`;
  if (i.kind === 'delete') return `delete ${str(i.target)} ${str(i.targetId)}`;
  if (i.kind === 'attendance') return `attendance as of ${str((i.portal as Record<string, unknown> | undefined)?.generated_on)}`;
  if (i.kind === 'mark') return `mark ${str(i.label)} ${String(i.scored)}/${String(i.outOf)} for ${str(i.subject)}`;
  if (i.kind === 'ipcc') return `IPCC marks for ${str(i.subject)}`;
  return `${i.kind} "${str(i.title) || str(i.name) || str(i.text) || str(i.series)}"`.slice(0, 160);
}

export interface KV {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
}

export const MAX_SNAPSHOT_BYTES = 1_000_000;
export const MAX_INBOX = 200;

export class StoreLogic {
  private kv: KV;
  constructor(kv: KV) {
    this.kv = kv;
  }

  async read(): Promise<{ snapshot: Snapshot | null; syncedAt: number | null }> {
    return { snapshot: (await this.kv.get<Snapshot>('snapshot')) ?? null, syncedAt: (await this.kv.get<number>('syncedAt')) ?? null };
  }

  async inbox(): Promise<InboxItem[]> {
    return (await this.kv.get<InboxItem[]>('inbox')) ?? [];
  }

  async receipts(): Promise<Receipt[]> {
    return (await this.kv.get<Receipt[]>('receipts')) ?? [];
  }

  /**
   * Stores the app's snapshot, drops the items it has handled (keeping a receipt for each: applied,
   * or rejected with the app's reason), and returns what's still waiting.
   */
  async sync(snapshot: Snapshot, handled: string[], now: number, rejected: { id: string; reason: string }[] = []): Promise<InboxItem[]> {
    await this.kv.put('snapshot', snapshot);
    await this.kv.put('syncedAt', now);
    const done = new Set(handled);
    const why = new Map(rejected.map((r) => [r.id, r.reason]));
    const all = await this.inbox();
    const left = all.filter((i) => !done.has(i.id));
    if (left.length !== all.length) {
      const fresh: Receipt[] = all
        .filter((i) => done.has(i.id))
        .map((i) => {
          const reason = why.get(i.id);
          return { id: i.id, kind: i.kind, what: describe(i), status: reason === undefined ? 'applied' : 'rejected', ...(reason !== undefined ? { reason } : {}), at: now };
        });
      await this.kv.put('receipts', [...fresh, ...(await this.receipts())].slice(0, MAX_RECEIPTS));
      await this.kv.put('inbox', left);
    }
    return left;
  }

  /** Changes fields of an item that hasn't reached the app yet. */
  async patch(id: string, changes: Record<string, string>): Promise<boolean> {
    const all = await this.inbox();
    const item = all.find((i) => i.id === id);
    if (!item) return false;
    for (const [k, v] of Object.entries(changes)) {
      if (v === '') delete item[k];
      else item[k] = v;
    }
    await this.kv.put('inbox', all);
    return true;
  }

  /** Takes back an item that hasn't reached the app yet. */
  async cancel(id: string): Promise<boolean> {
    const all = await this.inbox();
    const left = all.filter((i) => i.id !== id);
    if (left.length === all.length) return false;
    await this.kv.put('inbox', left);
    return true;
  }

  async enqueue(item: InboxItem): Promise<{ ok: true; waiting: number } | { ok: false; error: string }> {
    const list = await this.inbox();
    if (list.length >= MAX_INBOX) return { ok: false, error: `There are already ${MAX_INBOX} items waiting for the BOVI app. Open BOVI so it syncs, then try again.` };
    list.push(item);
    await this.kv.put('inbox', list);
    return { ok: true, waiting: list.length };
  }
}

export class MapKV implements KV {
  private m = new Map<string, unknown>();
  async get<T>(key: string) {
    return structuredClone(this.m.get(key)) as T | undefined;
  }
  async put<T>(key: string, value: T) {
    this.m.set(key, structuredClone(value));
  }
}
