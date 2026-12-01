import { bootstrapApplication } from '@angular/platform-browser';
import { AppComponent } from './app/app.component';
import { appConfig } from './app/app.config';
import { installTokenStyles } from './app/theme/install-token-styles';
import { browserStorage, initTheme } from './app/theme/theme-storage';

installTokenStyles(document);
initTheme(document, browserStorage(document));

bootstrapApplication(AppComponent, appConfig).catch((error: unknown) => {
  console.error(error);
});
