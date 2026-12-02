import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Store } from '@ngrx/store';
import {
  MEMBERSHIP_ROLES,
  ROLE_PERMISSIONS,
  type MembershipRole,
  type Role,
} from '@omniboard/contracts';
import { MEMBERSHIP_ROLE_LABELS } from '../core/membership-role-labels';
import { RoleEditorComponent, type RoleDraft } from './role-editor.component';
import type { RoleView } from './role-view';
import { RolesActions } from './roles.actions';
import { rolesFeature } from './roles.feature';

const NEW_ROLE_KEY = 'new';

function toSystemView(role: MembershipRole): RoleView {
  return {
    key: `system:${role}`,
    id: null,
    name: MEMBERSHIP_ROLE_LABELS[role],
    permissions: ROLE_PERMISSIONS[role],
    isSystem: true,
    memberCount: null,
  };
}

function toCustomView(role: Role): RoleView {
  return {
    key: role.id,
    id: role.id,
    name: role.name,
    permissions: role.permissions,
    isSystem: false,
    memberCount: role.memberCount,
  };
}

const SYSTEM_VIEWS = MEMBERSHIP_ROLES.map(toSystemView);
const DEFAULT_VIEW = toSystemView('owner');
const NEW_VIEW: RoleView = {
  key: NEW_ROLE_KEY,
  id: null,
  name: '',
  permissions: [],
  isSystem: false,
  memberCount: null,
};

@Component({
  selector: 'app-roles-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, RoleEditorComponent],
  templateUrl: './roles-page.component.html',
  styleUrl: './roles-page.component.scss',
})
export class RolesPageComponent {
  private readonly store = inject(Store);

  private readonly customRoles = this.store.selectSignal(rolesFeature.selectAll);
  private readonly savedRoleId = this.store.selectSignal(rolesFeature.selectSavedRoleId);
  protected readonly status = this.store.selectSignal(rolesFeature.selectStatus);
  protected readonly loadErrorMessage = this.store.selectSignal(
    rolesFeature.selectLoadErrorMessage,
  );
  protected readonly saveErrorMessage = this.store.selectSignal(
    rolesFeature.selectSaveErrorMessage,
  );

  protected readonly systemViews = SYSTEM_VIEWS;
  protected readonly customViews = computed(() => this.customRoles().map(toCustomView));
  protected readonly selectedKey = signal(DEFAULT_VIEW.key);
  protected readonly selected = computed(() => {
    const key = this.selectedKey();
    if (key === NEW_ROLE_KEY) return NEW_VIEW;
    return (
      [...this.systemViews, ...this.customViews()].find((view) => view.key === key) ?? DEFAULT_VIEW
    );
  });

  constructor() {
    this.store.dispatch(RolesActions.opened());
    effect(() => {
      const savedId = this.savedRoleId();
      if (savedId !== null && this.selectedKey() === NEW_ROLE_KEY) this.selectedKey.set(savedId);
    });
  }

  protected select(key: string): void {
    this.store.dispatch(RolesActions.saveErrorDismissed());
    this.selectedKey.set(key);
  }

  protected startNewRole(): void {
    this.select(NEW_ROLE_KEY);
  }

  protected save(draft: RoleDraft): void {
    const { id } = this.selected();
    if (id === null) {
      this.store.dispatch(RolesActions.createRequested({ request: draft }));
    } else {
      this.store.dispatch(RolesActions.updateRequested({ roleId: id, request: draft }));
    }
  }

  protected remove(roleId: string): void {
    this.store.dispatch(RolesActions.deleteRequested({ roleId }));
    this.selectedKey.set(DEFAULT_VIEW.key);
  }
}
