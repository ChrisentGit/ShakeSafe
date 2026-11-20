/*
 * Class topic: SECURITY (input validation, XSS-safe rendering).
 *
 * - Angular Reactive Forms validate every field before anything is saved.
 * - Names allow only letters, spaces and . ' -   So typing
 *   <script>alert(1)</script> as a name is REJECTED by nameValidator.
 * - Even if bad text got in, it would display as plain text: the template
 *   uses {{ }} interpolation, which Angular escapes. We never use innerHTML
 *   or bypassSecurityTrust*.
 * - Saved contacts are encrypted (ContactsService → SecureStorageService).
 */
import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  AlertController,
  IonBadge,
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonTitle,
  IonToggle,
  IonToolbar,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { create, people, personAdd, star, starOutline, trash } from 'ionicons/icons';
import { ContactsService, EmergencyContact, MAX_CONTACTS } from '../../services/contacts.service';
import { NAME_MAX, cleanName, nameValidator, phMobileValidator } from '../../services/validators';

@Component({
  selector: 'app-contacts',
  templateUrl: './contacts.page.html',
  styleUrls: ['./contacts.page.scss'],
  imports: [
    ReactiveFormsModule,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonContent,
    IonList,
    IonItem,
    IonLabel,
    IonIcon,
    IonBadge,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardContent,
    IonInput,
    IonToggle,
  ],
})
export class ContactsPage {
  private readonly alerts = inject(AlertController);
  private readonly toasts = inject(ToastController);
  readonly contacts = inject(ContactsService);
  readonly max = MAX_CONTACTS;
  readonly nameMax = NAME_MAX;

  /** null = form closed, 'new' = adding, otherwise the id being edited. */
  readonly editing = signal<string | 'new' | null>(null);
  readonly saving = signal(false);
  readonly canAdd = computed(() => !this.contacts.isFull());

  readonly form = new FormGroup({
    // nonNullable + trimmed on save; validators run on every keystroke.
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(NAME_MAX), nameValidator],
    }),
    mobile: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, phMobileValidator],
    }),
    primary: new FormControl(false, { nonNullable: true }),
  });

  constructor() {
    addIcons({ personAdd, create, trash, star, starOutline, people });
  }

  startAdd(): void {
    if (!this.canAdd()) return;
    this.form.reset({ name: '', mobile: '', primary: this.contacts.count() === 0 });
    this.editing.set('new');
  }

  startEdit(c: EmergencyContact): void {
    this.form.reset({ name: c.name, mobile: this.displayMobile(c.mobile), primary: c.primary });
    this.editing.set(c.id);
  }

  cancelEdit(): void {
    this.editing.set(null);
    this.form.reset();
  }

  async save(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    const input = { name: cleanName(value.name), mobile: value.mobile.trim(), primary: value.primary };
    this.saving.set(true);
    try {
      const id = this.editing();
      if (id === 'new') {
        await this.contacts.add(input);
        await this.toast(`${input.name} added.`);
      } else if (id) {
        await this.contacts.update(id, input);
        await this.toast(`${input.name} updated.`);
      }
      this.cancelEdit();
    } catch (err) {
      await this.toast(err instanceof Error ? err.message : 'Could not save contact.');
    } finally {
      this.saving.set(false);
    }
  }

  async makePrimary(c: EmergencyContact): Promise<void> {
    await this.contacts.setPrimary(c.id);
    await this.toast(`${c.name} is now the primary contact.`);
  }

  async remove(c: EmergencyContact): Promise<void> {
    const alert = await this.alerts.create({
      header: 'Delete contact?',
      // Ionic alert messages are sanitized; we still pass plain text only.
      message: `Remove ${c.name} from your emergency contacts?`,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: 'Delete', role: 'destructive' },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    if (role !== 'destructive') return;
    await this.contacts.remove(c.id);
    await this.toast(`${c.name} deleted.`);
  }

  /** +639171234567 → 0917 123 4567 for display. */
  displayMobile(mobile: string): string {
    const local = mobile.startsWith('+63') ? '0' + mobile.slice(3) : mobile;
    return local.replace(/^(\d{4})(\d{3})(\d{4})$/, '$1 $2 $3');
  }

  private async toast(message: string): Promise<void> {
    const t = await this.toasts.create({ message, duration: 2000, position: 'bottom' });
    await t.present();
  }
}
