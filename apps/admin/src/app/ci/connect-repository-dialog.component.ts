import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Actions, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { CI_PROVIDERS, putCiConnectionRequestSchema, type CiProvider } from '@omniboard/contracts';
import { CI_PROVIDER_LABELS } from './pipeline-run-format';
import { CI_REPOSITORY_ERROR, ciRepositoryValidator } from './ci-repository.validator';
import { CiActions } from './ci.actions';

export const CI_REPOSITORY_PLACEHOLDER = 'devstand24/omniboard';

// eslint-disable-next-line @typescript-eslint/unbound-method
const required = Validators.required;

/**
 * Repository connection form. No access token is entered or accepted: it is set in the API
 * environment (`GITHUB_TOKEN`, `GITLAB_TOKEN`), and without it the API returns demo data.
 */
@Component({
  selector: 'app-connect-repository-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
  ],
  templateUrl: './connect-repository-dialog.component.html',
  styleUrl: './connect-repository-dialog.component.scss',
})
export class ConnectRepositoryDialogComponent {
  private readonly store = inject(Store);
  private readonly actions$ = inject(Actions);
  private readonly dialogRef = inject<MatDialogRef<ConnectRepositoryDialogComponent>>(MatDialogRef);

  protected readonly providers = CI_PROVIDERS;
  protected readonly providerLabels = CI_PROVIDER_LABELS;
  protected readonly placeholder = CI_REPOSITORY_PLACEHOLDER;
  protected readonly repositoryErrorKey = CI_REPOSITORY_ERROR;
  protected readonly isConnecting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  private readonly provider = new FormControl<CiProvider>('github', { nonNullable: true });

  readonly form = new FormGroup({
    provider: this.provider,
    repository: new FormControl('', {
      nonNullable: true,
      validators: [required, ciRepositoryValidator(() => this.provider.value)],
    }),
  });

  constructor() {
    this.provider.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.form.controls.repository.updateValueAndValidity();
    });
    this.actions$.pipe(ofType(CiActions.connectSucceeded), takeUntilDestroyed()).subscribe(() => {
      this.dialogRef.close();
    });
    this.actions$
      .pipe(ofType(CiActions.connectFailed), takeUntilDestroyed())
      .subscribe(({ message }) => {
        this.isConnecting.set(false);
        this.errorMessage.set(message);
      });
  }

  submit(): void {
    if (this.isConnecting()) return;
    const parsed = putCiConnectionRequestSchema.safeParse(this.form.getRawValue());
    if (this.form.invalid || !parsed.success) {
      this.form.markAllAsTouched();
      return;
    }
    this.isConnecting.set(true);
    this.errorMessage.set(null);
    this.store.dispatch(CiActions.connectRequested({ request: parsed.data }));
  }

  close(): void {
    this.dialogRef.close();
  }
}
