import { Component, computed, inject } from '@angular/core';
import { MatToolbarModule } from '@angular/material/toolbar';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { SessionService } from '../auth/session.service';
import { ADMIN_SECTIONS } from '../sections/admin-sections';
import { PortalSwitchComponent } from './portal-switch.component';
import { ThemeSwitchComponent } from './theme-switch.component';

/**
 * App frame: side navigation with the account, a header with portal and theme controls, and the
 * page area.
 */
@Component({
  selector: 'app-shell',
  imports: [
    MatToolbarModule,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    PortalSwitchComponent,
    ThemeSwitchComponent,
  ],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
})
export class ShellComponent {
  private readonly session = inject(SessionService);

  protected readonly sections = ADMIN_SECTIONS;
  protected readonly user = computed(() => {
    const state = this.session.state();
    return state.status === 'authenticated' ? state.session.user : null;
  });
}
