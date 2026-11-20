/*
 * Class topic: SERVICES + SECURITY.
 *
 * Emergency contacts are real personal data, so they are only ever stored
 * encrypted (SecureStorageService). Rules enforced here, not just in the UI:
 * max 5 contacts, exactly one primary, every field re-validated before saving.
 */
import { Injectable, computed, inject, signal } from '@angular/core';
import { SecureStorageService } from './secure-storage.service';
import { cleanName, isValidName, isValidPhMobile, normalizePhMobile } from './validators';

export interface EmergencyContact {
  id: string;
  name: string;
  /** always +639XXXXXXXXX */
  mobile: string;
  primary: boolean;
}

export type ContactInput = Omit<EmergencyContact, 'id'>;

export const MAX_CONTACTS = 5;
const STORE_KEY = 'contacts';

@Injectable({ providedIn: 'root' })
export class ContactsService {
  private readonly storage = inject(SecureStorageService);

  readonly contacts = signal<EmergencyContact[]>([]);
  readonly primary = computed<EmergencyContact | null>(() => {
    const list = this.contacts();
    return list.find((c) => c.primary) ?? (list.length > 0 ? list[0] : null);
  });
  readonly count = computed(() => this.contacts().length);
  readonly isFull = computed(() => this.contacts().length >= MAX_CONTACTS);

  async load(): Promise<void> {
    const stored = (await this.storage.getItem<EmergencyContact[]>(STORE_KEY)) ?? [];
    // Re-validate what we decrypted; drop anything malformed.
    const valid = stored
      .filter((c) => c && typeof c.id === 'string' && isValidName(c.name ?? '') && isValidPhMobile(c.mobile ?? ''))
      .slice(0, MAX_CONTACTS);
    this.contacts.set(this.fixPrimary(valid));
  }

  async add(input: ContactInput): Promise<void> {
    if (this.isFull()) throw new Error(`You can save at most ${MAX_CONTACTS} contacts.`);
    const contact: EmergencyContact = { id: crypto.randomUUID(), ...this.clean(input) };
    let list = [...this.contacts(), contact];
    if (contact.primary) list = this.onlyPrimary(list, contact.id);
    await this.save(list);
  }

  async update(id: string, input: ContactInput): Promise<void> {
    let list = this.contacts().map((c) => (c.id === id ? { id, ...this.clean(input) } : c));
    if (input.primary) list = this.onlyPrimary(list, id);
    await this.save(list);
  }

  async remove(id: string): Promise<void> {
    await this.save(this.contacts().filter((c) => c.id !== id));
  }

  async setPrimary(id: string): Promise<void> {
    await this.save(this.onlyPrimary(this.contacts(), id));
  }

  /** Called by "Forgot PIN" reset. */
  clearMemory(): void {
    this.contacts.set([]);
  }

  private clean(input: ContactInput): ContactInput {
    const name = cleanName(input.name);
    if (!isValidName(name)) throw new Error('Invalid name.');
    return { name, mobile: normalizePhMobile(input.mobile), primary: !!input.primary };
  }

  private onlyPrimary(list: EmergencyContact[], id: string): EmergencyContact[] {
    return list.map((c) => ({ ...c, primary: c.id === id }));
  }

  /** Exactly one primary whenever there is at least one contact. */
  private fixPrimary(list: EmergencyContact[]): EmergencyContact[] {
    if (list.length === 0) return list;
    const firstPrimary = list.findIndex((c) => c.primary);
    const idx = firstPrimary === -1 ? 0 : firstPrimary;
    return list.map((c, i) => ({ ...c, primary: i === idx }));
  }

  private async save(list: EmergencyContact[]): Promise<void> {
    const fixed = this.fixPrimary(list.slice(0, MAX_CONTACTS));
    await this.storage.setItem(STORE_KEY, fixed);
    this.contacts.set(fixed);
  }
}
