import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Clipboard } from '@angular/cdk/clipboard';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Store } from '@ngrx/store';
import {
  EMAIL_MAX_LENGTH,
  createInvitationRequestSchema,
  invitationRoleSchema,
  type CreateInvitationRequest,
} from '@omniboard/contracts';
import { MEMBERSHIP_ROLE_LABELS } from '../core/membership-role-labels';
import { WORKSPACE_ORIGIN } from '../shell/workspace-origin.token';
import { rolesFeature } from '../roles/roles.feature';
import { InvitationsActions } from './invitations.actions';
import { invitationsFeature } from './invitations.feature';
import { buildInvitationLink } from './invitation-link';

@Component({
  selector: 'app-invite-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
  ],
  templateUrl: './invite-dialog.component.html',
  styleUrl: './invite-dialog.component.scss',
})
export class InviteDialogComponent {
  private readonly store = inject(Store);
  private readonly clipboard = inject(Clipboard);
  private readonly workspaceOrigin = inject(WORKSPACE_ORIGIN);
  private readonly dialogRef = inject<MatDialogRef<InviteDialogComponent>>(MatDialogRef);

  protected readonly roleOptions = invitationRoleSchema.options;
  protected readonly roleLabels = MEMBERSHIP_ROLE_LABELS;
  protected readonly customRoles = this.store.selectSignal(rolesFeature.selectAll);
  protected readonly isCreating = this.store.selectSignal(invitationsFeature.selectIsCreating);
  protected readonly errorMessage = this.store.selectSignal(invitationsFeature.selectErrorMessage);
  protected readonly issued = this.store.selectSignal(invitationsFeature.selectIssued);
  protected readonly link = computed(() => {
    const issued = this.issued();
    return issued === null ? null : buildInvitationLink(this.workspaceOrigin, issued.token);
  });
  protected readonly isCopied = signal(false);

  readonly form = new FormGroup({
    email: new FormControl('', {
      nonNullable: true,
      // eslint-disable-next-line @typescript-eslint/unbound-method
      validators: [Validators.required, Validators.email, Validators.maxLength(EMAIL_MAX_LENGTH)],
    }),
    role: new FormControl<(typeof invitationRoleSchema.options)[number]>('member', {
      nonNullable: true,
    }),
    customRoleId: new FormControl<string | null>(null),
  });

  submit(): void {
    if (this.form.invalid || this.isCreating()) return;
    const { email, role, customRoleId } = this.form.getRawValue();
    const parsed = createInvitationRequestSchema.safeParse({
      email,
      role,
      ...(customRoleId === null ? {} : { customRoleId }),
    });
    if (!parsed.success) {
      this.form.controls.email.setErrors({ email: true });
      return;
    }
    const request: CreateInvitationRequest = parsed.data;
    this.store.dispatch(InvitationsActions.createRequested({ request }));
  }

  copy(): void {
    const link = this.link();
    if (link === null) return;
    this.isCopied.set(this.clipboard.copy(link));
  }

  close(): void {
    this.dialogRef.close();
  }
}
