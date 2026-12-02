import type { Routes } from '@angular/router';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';
import { InvitationsEffects } from '../members/invitations.effects';
import { invitationsFeature } from '../members/invitations.feature';
import { MembersEffects } from '../members/members.effects';
import { membersFeature } from '../members/members.feature';
import { RolesEffects } from '../roles/roles.effects';
import { rolesFeature } from '../roles/roles.feature';

export const ACCESS_ROUTES: Routes = [
  {
    path: '',
    providers: [provideState(rolesFeature), provideEffects(RolesEffects)],
    children: [
      {
        path: 'users',
        title: 'Пользователи',
        loadComponent: () =>
          import('../members/members-page.component').then((module) => module.MembersPageComponent),
        providers: [
          provideState(membersFeature),
          provideState(invitationsFeature),
          provideEffects(MembersEffects, InvitationsEffects),
        ],
      },
      {
        path: 'roles',
        title: 'Роли',
        loadComponent: () =>
          import('../roles/roles-page.component').then((module) => module.RolesPageComponent),
      },
    ],
  },
];
