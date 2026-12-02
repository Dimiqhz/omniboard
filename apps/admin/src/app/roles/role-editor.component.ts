import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Store } from '@ngrx/store';
import {
  PERMISSION_ACTIONS,
  PERMISSION_SECTIONS,
  ROLE_NAME_MAX_LENGTH,
  type Permission,
} from '@omniboard/contracts';
import { map, merge, startWith, switchMap } from 'rxjs';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import { describePermissionViolation } from './describe-permission-violation';
import { buildPermissionMatrix, permissionsOf } from './permission-matrix';
import {
  permissionDependenciesValidator,
  type PermissionDependenciesError,
} from './permission-dependencies.validator';
import { PERMISSION_ACTION_LABELS, PERMISSION_SECTION_LABELS } from './permission-labels';
import { roleNameAvailableValidator } from './role-name-available.validator';
import { RolesApi } from './roles-api.service';
import type { RoleView } from './role-view';
import { rolesFeature } from './roles.feature';

export interface RoleDraft {
  readonly name: string;
  readonly permissions: Permission[];
}

@Component({
  selector: 'app-role-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  templateUrl: './role-editor.component.html',
  styleUrl: './role-editor.component.scss',
})
export class RoleEditorComponent {
  private readonly api = inject(RolesApi);
  private readonly organization = inject(CurrentOrganization);
  private readonly store = inject(Store);

  readonly role = input.required<RoleView>();
  readonly saved = output<RoleDraft>();
  readonly removed = output<string>();
  readonly cancelled = output();

  protected readonly sections = PERMISSION_SECTIONS;
  protected readonly actions = PERMISSION_ACTIONS;
  protected readonly sectionLabels = PERMISSION_SECTION_LABELS;
  protected readonly actionLabels = PERMISSION_ACTION_LABELS;
  protected readonly nameMaxLength = ROLE_NAME_MAX_LENGTH;
  protected readonly isSaving = this.store.selectSignal(rolesFeature.selectIsSaving);

  /** Incremented on cancel, which recreates the form with the role's initial values. */
  private readonly discardCount = signal(0);

  /**
   * The form is recreated when another role is selected, since each role has its own initial
   * values.
   */
  readonly form = computed(() => {
    this.discardCount();
    const role = this.role();
    const form = new FormGroup({
      name: new FormControl(role.name, {
        nonNullable: true,
        // eslint-disable-next-line @typescript-eslint/unbound-method
        validators: [Validators.required, Validators.maxLength(ROLE_NAME_MAX_LENGTH)],
        asyncValidators: [
          roleNameAvailableValidator({
            isAvailable: (name, exceptRoleId) =>
              this.api.isNameAvailable(this.organization.require(), name, exceptRoleId),
            editedRoleId: () => this.role().id ?? undefined,
          }),
        ],
      }),
      permissions: buildPermissionMatrix(role.permissions),
    });
    form.controls.permissions.addValidators(permissionDependenciesValidator);
    form.controls.permissions.updateValueAndValidity();
    if (role.isSystem) form.disable();
    return form;
  });

  /**
   * Signals any value or status change of the form, including completion of the async name check.
   * The root status stays `PENDING` during that check, so status alone would not recompute the
   * matrix errors.
   */
  private readonly formChanged = toSignal(
    toObservable(this.form).pipe(
      switchMap((form) =>
        merge(form.valueChanges, form.statusChanges).pipe(
          startWith(null),
          map(() => ({})),
        ),
      ),
    ),
    { initialValue: {} },
  );

  protected readonly violationMessages = computed(() => {
    this.formChanged();
    const error = this.form().controls.permissions.errors?.['permissionDependencies'] as
      PermissionDependenciesError | undefined;
    return (error?.violations ?? []).map(describePermissionViolation);
  });

  protected readonly isNameTaken = computed(() => {
    this.formChanged();
    return this.form().controls.name.hasError('roleNameTaken');
  });

  protected readonly canSave = computed(() => {
    this.formChanged();
    const form = this.form();
    return !this.role().isSystem && form.valid && form.dirty && !this.isSaving();
  });

  protected readonly isNew = computed(() => this.role().id === null);

  protected save(): void {
    if (!this.canSave()) return;
    const { name, permissions } = this.form().getRawValue();
    this.saved.emit({ name: name.trim(), permissions: permissionsOf(permissions) });
  }

  protected remove(): void {
    const id = this.role().id;
    if (id !== null && !this.role().isSystem) this.removed.emit(id);
  }

  protected cancel(): void {
    this.discardCount.update((count) => count + 1);
    this.cancelled.emit();
  }
}
