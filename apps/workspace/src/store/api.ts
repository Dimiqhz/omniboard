import { createApi } from '@reduxjs/toolkit/query/react';
import { authorizedBaseQuery } from '../auth/base-query';

/**
 * Cache tags: `Board` (by board id) and `Channels` are invalidated by realtime signals and
 * reconnects; `Canvases` (by project id) and `CanvasVersions` (by canvas id) by canvas and version
 * writes.
 */
export const API_TAG_TYPES = ['Board', 'Channels', 'Canvases', 'CanvasVersions'] as const;

/**
 * The single RTK Query API of the client; feature endpoints are added via `api.injectEndpoints`.
 */
export const api = createApi({
  reducerPath: 'api',
  baseQuery: authorizedBaseQuery,
  tagTypes: API_TAG_TYPES,
  endpoints: () => ({}),
});
