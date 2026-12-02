import { InjectionToken } from '@angular/core';

const STORAGE_KEY = 'omniboard.admin.organizationId';

/**
 * Storage for the organization picked in the switcher. Only its id is stored, which is not a
 * secret.
 */
export interface OrganizationChoiceStorage {
  read(): string | null;
  write(organizationId: string): void;
}

function createBrowserStorage(): OrganizationChoiceStorage {
  return {
    read: () => {
      try {
        return localStorage.getItem(STORAGE_KEY);
      } catch {
        return null;
      }
    },
    write: (organizationId) => {
      try {
        localStorage.setItem(STORAGE_KEY, organizationId);
      } catch {
        return;
      }
    },
  };
}

export const ORGANIZATION_CHOICE_STORAGE = new InjectionToken<OrganizationChoiceStorage>(
  'ORGANIZATION_CHOICE_STORAGE',
  { providedIn: 'root', factory: createBrowserStorage },
);
