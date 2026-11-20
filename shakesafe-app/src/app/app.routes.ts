import { Routes } from '@angular/router';
import { unlockedGuard } from './guards/unlocked.guard';

/*
 * Every page is a standalone component, LAZY-LOADED (loadComponent) so its
 * code is only downloaded when the user first opens it.
 */
export const routes: Routes = [
  {
    path: 'lock',
    loadComponent: () => import('./pages/lock/lock.page').then((m) => m.LockPage),
  },
  {
    // Not guarded on purpose: the SOS screen must work even while locked.
    path: 'sos',
    loadComponent: () => import('./pages/sos/sos.page').then((m) => m.SosPage),
  },
  {
    path: 'permissions',
    canActivate: [unlockedGuard],
    loadComponent: () => import('./pages/permissions/permissions.page').then((m) => m.PermissionsPage),
  },
  {
    path: 'about',
    canActivate: [unlockedGuard],
    loadComponent: () => import('./pages/about/about.page').then((m) => m.AboutPage),
  },
  {
    path: 'tabs',
    canActivate: [unlockedGuard],
    canActivateChild: [unlockedGuard],
    loadComponent: () => import('./pages/tabs/tabs.page').then((m) => m.TabsPage),
    children: [
      {
        path: 'home',
        loadComponent: () => import('./pages/home/home.page').then((m) => m.HomePage),
      },
      {
        path: 'contacts',
        loadComponent: () => import('./pages/contacts/contacts.page').then((m) => m.ContactsPage),
      },
      {
        path: 'sensor-lab',
        loadComponent: () => import('./pages/sensor-lab/sensor-lab.page').then((m) => m.SensorLabPage),
      },
      {
        path: 'settings',
        loadComponent: () => import('./pages/settings/settings.page').then((m) => m.SettingsPage),
      },
      { path: '', redirectTo: 'home', pathMatch: 'full' },
    ],
  },
  { path: '', redirectTo: 'tabs/home', pathMatch: 'full' },
  { path: '**', redirectTo: 'tabs/home' },
];
