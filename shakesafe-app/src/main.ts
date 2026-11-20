import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, RouteReuseStrategy, withHashLocation } from '@angular/router';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular';

import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';

bootstrapApplication(AppComponent, {
  providers: [
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    provideIonicAngular({ mode: 'md' }),
    // Cordova-readiness: HASH routing (#/tabs/home). Inside the APK there is no
    // web server that can rewrite /tabs/home to index.html, so path-based URLs
    // would 404 on reload. With a hash, the browser always loads index.html.
    provideRouter(routes, withHashLocation()),
  ],
}).catch((err: unknown) => console.error(err));
