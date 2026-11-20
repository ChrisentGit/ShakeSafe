/*
 * Class topic: SERVICES (background work: saving history) + SECURITY.
 *
 * Every SOS is logged (time, trigger, whether we had a location, which
 * actions were used). Where you were in an emergency is sensitive, so the log
 * is stored encrypted like the contacts.
 */
import { Injectable, computed, inject, signal } from '@angular/core';
import { SecureStorageService } from './secure-storage.service';

export type SosTrigger = 'shake' | 'manual';
export type SosAction = 'sms' | 'call' | 'maps' | 'share' | 'cancelled';

export interface SosRecord {
  id: string;
  at: number;
  trigger: SosTrigger;
  hadLocation: boolean;
  actions: SosAction[];
}

const STORE_KEY = 'history';
const KEEP = 50;

@Injectable({ providedIn: 'root' })
export class HistoryService {
  private readonly storage = inject(SecureStorageService);

  readonly records = signal<SosRecord[]>([]);
  /** Settings shows the 10 most recent. */
  readonly latest = computed(() => this.records().slice(0, 10));

  async load(): Promise<void> {
    if (!this.storage.hasKey()) return;
    const list = (await this.storage.getItem<SosRecord[]>(STORE_KEY)) ?? [];
    this.records.set(Array.isArray(list) ? list : []);
  }

  /** Returns the new record id (used to append actions later). */
  async start(trigger: SosTrigger, hadLocation: boolean): Promise<string> {
    const rec: SosRecord = { id: crypto.randomUUID(), at: Date.now(), trigger, hadLocation, actions: [] };
    await this.save([rec, ...this.records()]);
    return rec.id;
  }

  async addAction(id: string, action: SosAction): Promise<void> {
    const list = this.records().map((r) =>
      r.id === id && !r.actions.includes(action) ? { ...r, actions: [...r.actions, action] } : r,
    );
    await this.save(list);
  }

  async clear(): Promise<void> {
    await this.save([]);
  }

  clearMemory(): void {
    this.records.set([]);
  }

  private async save(list: SosRecord[]): Promise<void> {
    const trimmed = list.slice(0, KEEP);
    this.records.set(trimmed);
    // If the app was never unlocked (cold start → emergency SOS), we cannot
    // encrypt, so the record stays in memory only. Never write plain text.
    if (this.storage.hasKey()) {
      await this.storage.setItem(STORE_KEY, trimmed);
    }
  }
}
