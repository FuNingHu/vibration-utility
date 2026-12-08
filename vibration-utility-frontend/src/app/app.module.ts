import { DoBootstrap, Injector, NgModule } from '@angular/core';
import { VibrationUtilityAppComponent } from './components/vibration-utility-app/vibration-utility-app.component';
import { VibrationUtilitySidebarComponent } from './components/vibration-utility-sidebar/vibration-utility-sidebar.component';

import { UIAngularComponentsModule } from '@universal-robots/ui-angular-components';
import { BrowserModule } from '@angular/platform-browser';
import { createCustomElement } from '@angular/elements';
import { HttpBackend, HttpClientModule } from '@angular/common/http';
import { TranslateLoader, TranslateModule } from '@ngx-translate/core';
import {MultiTranslateHttpLoader} from 'ngx-translate-multi-http-loader';
import { PATH } from '../generated/contribution-constants';
import {BrowserAnimationsModule} from "@angular/platform-browser/animations";

export const httpLoaderFactory = (http: HttpBackend) =>
    new MultiTranslateHttpLoader(http, [
      { prefix: PATH + '/assets/i18n/', suffix: '.json' },
      { prefix: './ui/assets/i18n/', suffix: '.json' },
    ]);

@NgModule({

  declarations: [
      VibrationUtilityAppComponent,
      VibrationUtilitySidebarComponent
],
    imports: [
      BrowserModule,
      BrowserAnimationsModule,
      UIAngularComponentsModule,
      HttpClientModule,
      TranslateModule.forRoot({
        loader: { provide: TranslateLoader, useFactory: httpLoaderFactory, deps: [HttpBackend] },
        useDefaultLang: false,
      })
    ],
    providers: [],
})

export class AppModule implements DoBootstrap {
  constructor(private injector: Injector) {
  }

  ngDoBootstrap() {
    const vibrationutilityappComponent = createCustomElement(VibrationUtilityAppComponent, {injector: this.injector});
    customElements.define('funh-vibration-utility-vibration-utility-app', vibrationutilityappComponent);
    const vibrationutilitysidebarComponent = createCustomElement(VibrationUtilitySidebarComponent, {injector: this.injector});
    customElements.define('funh-vibration-utility-vibration-utility-sidebar', vibrationutilitysidebarComponent);
  }

  // This function is never called, because we don't want to actually use the workers, just tell webpack about them
  registerWorkersWithWebPack() {
    new Worker(new URL('./components/vibration-utility-app/vibration-utility-app.behavior.worker.ts'
        /* webpackChunkName: "vibration-utility-app.worker" */, import.meta.url), {
      name: 'vibration-utility-app',
      type: 'module'
    });
    new Worker(new URL('./components/vibration-utility-sidebar/vibration-utility-sidebar.behavior.worker.ts'
        /* webpackChunkName: "vibration-utility-sidebar.worker" */, import.meta.url), {
      name: 'vibration-utility-sidebar',
      type: 'module'
    });
  }
}

