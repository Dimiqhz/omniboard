import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogConfig } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, type PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatSortModule, type Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { Store } from '@ngrx/store';
import {
  MEMBER_SEARCH_MAX_LENGTH,
  MEMBER_SORT_FIELDS,
  MEMBERSHIP_ROLES,
  type Member,
  type MemberSortField,
  type MembershipRole,
} from '@omniboard/contracts';
import { debounceTime, distinctUntilChanged, filter, map } from 'rxjs';
import { MEMBERSHIP_ROLE_LABELS } from '../core/membership-role-labels';
import { pluralRu } from '../core/plural-ru';
import { rolesFeature } from '../roles/roles.feature';
import { RolesActions } from '../roles/roles.actions';
import {
  ChangeRoleDialogComponent,
  type ChangeRoleDialogData,
  type ChangeRoleResult,
} from './change-role-dialog.component';
import { InvitationsActions } from './invitations.actions';
import { invitationsFeature } from './invitations.feature';
import { InviteDialogComponent } from './invite-dialog.component';
import { MembersActions } from './members.actions';
import { initialMembersQuery, membersFeature } from './members.feature';

export const MEMBER_SEARCH_DEBOUNCE_MS = 300;
export const MEMBER_PAGE_SIZES: readonly number[] = [10, 25, 50, 100];

const ALL_ROLES = 'all';

function isSortField(value: string): value is MemberSortField {
  return MEMBER_SORT_FIELDS.some((field) => field === value);
}

@Component({
  selector: 'app-members-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatPaginatorModule,
    MatSelectModule,
    MatSortModule,
    MatTableModule,
  ],
  templateUrl: './members-page.component.html',
  styleUrl: './members-page.component.scss',
})
export class MembersPageComponent {
  private readonly store = inject(Store);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly members = this.store.selectSignal(membersFeature.selectAll);
  protected readonly query = this.store.selectSignal(membersFeature.selectQuery);
  protected readonly status = this.store.selectSignal(membersFeature.selectStatus);
  protected readonly errorMessage = this.store.selectSignal(membersFeature.selectErrorMessage);
  protected readonly roleChangeError = this.store.selectSignal(
    membersFeature.selectRoleChangeError,
  );
  protected readonly matchingCount = this.store.selectSignal(membersFeature.selectMatchingCount);
  protected readonly ownerCount = this.store.selectSignal(membersFeature.selectOwnerCount);
  protected readonly isEmpty = this.store.selectSignal(membersFeature.selectIsEmpty);
  protected readonly customRoles = this.store.selectSignal(rolesFeature.selectAll);
  protected readonly invitations = this.store.selectSignal(invitationsFeature.selectAll);

  protected readonly columns = ['name', 'email', 'role', 'joinedAt', 'actions'] as const;
  protected readonly pageSizes = MEMBER_PAGE_SIZES;
  protected readonly roleOptions = MEMBERSHIP_ROLES;
  protected readonly roleLabels = MEMBERSHIP_ROLE_LABELS;
  protected readonly allRoles = ALL_ROLES;
  protected readonly searchMaxLength = MEMBER_SEARCH_MAX_LENGTH;
  protected readonly defaultSort = initialMembersQuery.sort;

  protected readonly search = new FormControl('', {
    nonNullable: true,
    validators: [Validators.maxLength(MEMBER_SEARCH_MAX_LENGTH)],
  });

  constructor() {
    this.store.dispatch(MembersActions.opened());
    this.store.dispatch(InvitationsActions.opened());
    this.store.dispatch(RolesActions.opened());

    this.search.valueChanges
      .pipe(
        debounceTime(MEMBER_SEARCH_DEBOUNCE_MS),
        filter(() => this.search.valid),
        map((text) => text.trim()),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((text) => {
        this.store.dispatch(
          MembersActions.queryChanged({ patch: { q: text === '' ? undefined : text } }),
        );
      });
  }

  protected subtitle(count: number): string {
    return `${String(count)} ${pluralRu(count, ['пользователь', 'пользователя', 'пользователей'])}`;
  }

  protected roleLabelOf(member: Member): string {
    return MEMBERSHIP_ROLE_LABELS[member.role];
  }

  protected customRoleName(member: Member): string | null {
    return member.customRole?.name ?? null;
  }

  protected onRoleFilter(value: MembershipRole | typeof ALL_ROLES): void {
    this.store.dispatch(
      MembersActions.queryChanged({ patch: { role: value === ALL_ROLES ? undefined : value } }),
    );
  }

  protected onSort(sort: Sort): void {
    if (sort.direction === '' || !isSortField(sort.active)) {
      this.store.dispatch(
        MembersActions.queryChanged({
          patch: { sort: initialMembersQuery.sort, order: initialMembersQuery.order },
        }),
      );
      return;
    }
    this.store.dispatch(
      MembersActions.queryChanged({ patch: { sort: sort.active, order: sort.direction } }),
    );
  }

  protected onPage(event: PageEvent): void {
    this.store.dispatch(
      MembersActions.queryChanged({ patch: { page: event.pageIndex + 1, limit: event.pageSize } }),
    );
  }

  protected openChangeRole(member: Member): void {
    const config = new MatDialogConfig<ChangeRoleDialogData>();
    config.data = { member, ownerCount: this.ownerCount(), customRoles: this.customRoles() };
    this.dialog
      .open<ChangeRoleDialogComponent, ChangeRoleDialogData, ChangeRoleResult>(
        ChangeRoleDialogComponent,
        config,
      )
      .afterClosed()
      .pipe(
        filter((result): result is ChangeRoleResult => result !== undefined),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ change, optimistic }) => {
        this.store.dispatch(
          MembersActions.roleChangeRequested({ userId: member.userId, change, optimistic }),
        );
      });
  }

  protected openInvite(): void {
    this.dialog
      .open(InviteDialogComponent)
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.store.dispatch(InvitationsActions.issuedLinkDismissed());
      });
  }

  protected revoke(invitationId: string): void {
    this.store.dispatch(InvitationsActions.revokeRequested({ invitationId }));
  }

  protected dismissRoleChangeError(): void {
    this.store.dispatch(MembersActions.roleChangeErrorDismissed());
  }
}
