import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { currentUserProfileSchema, type MembershipSummary } from '@omniboard/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import { API_ORIGIN } from '../../auth/api-origin.token';
import { ORGANIZATION_CHOICE_STORAGE } from './organization-choice-storage';

export const MEMBERSHIPS_REQUEST_TIMEOUT_MS = 10_000;

export type OrganizationsStatus = 'idle' | 'loading' | 'ready' | 'empty' | 'failed';

/**
 * The organization the admin app manages. Memberships come from `GET /auth/me`; sections read
 * `organizationId()` without knowing its source.
 */
@Injectable({ providedIn: 'root' })
export class CurrentOrganization {
  private readonly http = inject(HttpClient);
  private readonly apiOrigin = inject(API_ORIGIN);
  private readonly storage = inject(ORGANIZATION_CHOICE_STORAGE);
  private readonly currentId = signal<string | null>(null);
  private readonly currentMemberships = signal<readonly MembershipSummary[]>([]);
  private readonly currentStatus = signal<OrganizationsStatus>('idle');

  readonly organizationId = this.currentId.asReadonly();
  readonly memberships = this.currentMemberships.asReadonly();
  readonly status = this.currentStatus.asReadonly();
  readonly isKnown = computed(() => this.currentId() !== null);
  readonly current = computed(
    () =>
      this.currentMemberships().find((item) => item.organizationId === this.currentId()) ?? null,
  );
  readonly canSwitch = computed(() => this.currentMemberships().length > 1);

  /**
   * Loads memberships and selects the remembered organization if the user still belongs to it,
   * otherwise the first one. With no memberships the status is `empty` and nothing is selected.
   */
  async load(): Promise<void> {
    this.currentStatus.set('loading');
    try {
      const body = await firstValueFrom(
        this.http
          .get<unknown>(`${this.apiOrigin}/auth/me`)
          .pipe(timeout(MEMBERSHIPS_REQUEST_TIMEOUT_MS)),
      );
      const parsed = currentUserProfileSchema.safeParse(body);
      if (!parsed.success) {
        this.currentStatus.set('failed');
        return;
      }
      this.applyMemberships(parsed.data.memberships);
    } catch {
      this.currentStatus.set('failed');
    }
  }

  /**
   * Selects and remembers the organization the user picked in the switcher. An id outside the
   * user's memberships is ignored.
   */
  choose(organizationId: string): void {
    const isMember = this.currentMemberships().some(
      (item) => item.organizationId === organizationId,
    );
    if (!isMember) return;
    this.currentId.set(organizationId);
    this.storage.write(organizationId);
  }

  select(organizationId: string): void {
    this.currentId.set(organizationId);
  }

  /** Organization id for a request; throws if none is selected, which is a programming error. */
  require(): string {
    const organizationId = this.currentId();
    if (organizationId === null) {
      throw new OrganizationNotSelectedError();
    }
    return organizationId;
  }

  private applyMemberships(memberships: readonly MembershipSummary[]): void {
    this.currentMemberships.set(memberships);
    const remembered = this.storage.read();
    const chosen =
      memberships.find((item) => item.organizationId === remembered) ?? memberships[0] ?? null;
    this.currentId.set(chosen?.organizationId ?? null);
    this.currentStatus.set(chosen === null ? 'empty' : 'ready');
  }
}

export class OrganizationNotSelectedError extends Error {
  constructor() {
    super('The current organization is not selected');
    this.name = 'OrganizationNotSelectedError';
  }
}
