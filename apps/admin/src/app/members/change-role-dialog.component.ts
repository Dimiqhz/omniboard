import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import {
  MEMBERSHIP_ROLES,
  type Member,
  type MembershipRole,
  type Role,
  type UpdateMemberRequest,
} from '@omniboard/contracts';
import { startWith } from 'rxjs';
import { MEMBERSHIP_ROLE_LABELS } from '../core/membership-role-labels';
import { lastOwnerValidator } from './last-owner.validator';

export interface ChangeRoleDialogData {
  readonly member: Member;
  readonly ownerCount: number | null;
  readonly customRoles: readonly Role[];
}

/**
 * What the administrator confirmed: the API request and what the table shows until the response
 * arrives.
 */
export interface ChangeRoleResult {
  readonly change: UpdateMemberRequest;
  readonly optimistic: Pick<Member, 'role' | 'customRole'>;
}

const ROLES_WITH_CUSTOM_ROLE: readonly MembershipRole[] = ['member', 'viewer'];

@Component({
  selector: 'app-change-role-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
  ],
  templateUrl: './change-role-dialog.component.html',
  styleUrl: './change-role-dialog.component.scss',
})
export class ChangeRoleDialogComponent {
  private readonly dialogRef =
    inject<MatDialogRef<ChangeRoleDialogComponent, ChangeRoleResult>>(MatDialogRef);
  protected readonly data = inject<ChangeRoleDialogData>(MAT_DIALOG_DATA);

  protected readonly roles = MEMBERSHIP_ROLES;
  protected readonly roleLabels = MEMBERSHIP_ROLE_LABELS;

  readonly form = new FormGroup(
    {
      role: new FormControl<MembershipRole>(this.data.member.role, { nonNullable: true }),
      customRoleId: new FormControl<string | null>(this.data.member.customRole?.id ?? null),
    },
    {
      validators: lastOwnerValidator(() => ({
        currentRole: this.data.member.role,
        ownerCount: this.data.ownerCount,
      })),
    },
  );

  private readonly formValue = toSignal(
    this.form.valueChanges.pipe(startWith(this.form.getRawValue())),
    { initialValue: this.form.getRawValue() },
  );

  protected readonly selectedRole = computed(() => this.formValue().role ?? this.data.member.role);
  protected readonly canHaveCustomRole = computed(
    () => ROLES_WITH_CUSTOM_ROLE.includes(this.selectedRole()) && this.data.customRoles.length > 0,
  );
  protected readonly isUnchanged = computed(() => {
    const { role, customRoleId } = this.formValue();
    const keepsCustomRole = (customRoleId ?? null) === (this.data.member.customRole?.id ?? null);
    return role === this.data.member.role && (keepsCustomRole || !this.canHaveCustomRole());
  });
  protected readonly isLastOwnerBlocked = computed(() => {
    this.formValue();
    return this.form.hasError('lastOwnerRequired');
  });

  cancel(): void {
    this.dialogRef.close();
  }

  confirm(): void {
    if (this.form.invalid || this.isUnchanged()) return;
    const { role, customRoleId } = this.form.getRawValue();
    const customRole = this.canHaveCustomRole()
      ? (this.data.customRoles.find((candidate) => candidate.id === customRoleId) ?? null)
      : null;
    this.dialogRef.close({
      change: customRole === null ? { role } : { role, customRoleId: customRole.id },
      optimistic: {
        role,
        customRole: customRole === null ? null : { id: customRole.id, name: customRole.name },
      },
    });
  }
}
