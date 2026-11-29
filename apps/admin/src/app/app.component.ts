import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatToolbarModule } from '@angular/material/toolbar';
import { SessionService } from './auth/session.service';

@Component({
  selector: 'app-root',
  imports: [MatToolbarModule, MatButtonModule],
  templateUrl: './app.component.html',
  styles: `
    .app-title {
      font-size: 1.125rem;
      font-weight: 500;
    }
    .toolbar-spacer {
      flex: 1 1 auto;
    }
    .user-email {
      margin-left: 0.5rem;
      opacity: 0.7;
    }
  `,
})
export class AppComponent {
  protected readonly session = inject(SessionService);

  constructor() {
    void this.session.load();
  }
}
