import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink } from '@angular/router';
import { WORKSPACE_ORIGIN } from './workspace-origin.token';

/** Portal switcher: sign-in is shared, so moving to workspace needs no new login. */
@Component({
  selector: 'app-portal-switch',
  imports: [MatButtonModule, MatMenuModule, RouterLink],
  templateUrl: './portal-switch.component.html',
})
export class PortalSwitchComponent {
  protected readonly workspaceOrigin = inject(WORKSPACE_ORIGIN);
}
