import { DOCUMENT } from '@angular/common';
import { InjectionToken, inject } from '@angular/core';

export interface BrowserLocation {
  readonly href: () => string;
  readonly assign: (url: string) => void;
}

/** Browser location, injectable because `location.assign` cannot be intercepted in jsdom. */
export const BROWSER_LOCATION = new InjectionToken<BrowserLocation>('BROWSER_LOCATION', {
  providedIn: 'root',
  factory: () => {
    const location = inject(DOCUMENT).location;
    return {
      href: () => location.href,
      assign: (url) => {
        location.assign(url);
      },
    };
  },
});
