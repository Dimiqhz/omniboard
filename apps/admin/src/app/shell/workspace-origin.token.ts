import { InjectionToken } from '@angular/core';
import { environment } from '../../environments/environment';

/** Workspace origin used by the portal switcher; set by the build's environment file. */
export const WORKSPACE_ORIGIN = new InjectionToken<string>('WORKSPACE_ORIGIN', {
  providedIn: 'root',
  factory: () => environment.workspaceOrigin,
});
