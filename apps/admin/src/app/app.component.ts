import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { SessionService } from './auth/session.service';
import { ShellComponent } from './shell/shell.component';

/**
 * Admits only users with a session and an organization: checks sign-in and membership, and shows
 * errors with retry.
 */
@Component({
  selector: 'app-root',
  imports: [MatButtonModule, ShellComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent {
  protected readonly session = inject(SessionService);
}
