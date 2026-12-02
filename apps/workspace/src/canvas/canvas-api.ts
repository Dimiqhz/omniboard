import {
  canvasSchema,
  canvasVersionSchema,
  canvasVersionsPageSchema,
  canvasViewSchema,
  canvasesPageSchema,
  type Canvas,
  type CanvasVersion,
  type CanvasVersionsPage,
  type CanvasView,
  type CanvasesPage,
  type CreateCanvasRequest,
  type SaveCanvasVersionRequest,
} from '@omniboard/contracts';
import { api } from '../store/api';

export interface CanvasPageArgs {
  readonly cursor?: string;
  readonly limit?: number;
}

export interface ListProjectCanvasesArgs extends CanvasPageArgs {
  readonly projectId: string;
}

export interface CreateCanvasArgs {
  readonly projectId: string;
  readonly request: CreateCanvasRequest;
}

export interface ListCanvasVersionsArgs extends CanvasPageArgs {
  readonly canvasId: string;
}

export interface SaveCanvasVersionArgs {
  readonly canvasId: string;
  readonly request: SaveCanvasVersionRequest;
}

export interface RestoreCanvasVersionArgs {
  readonly canvasId: string;
  readonly versionId: string;
}

function pageParams({ cursor, limit }: CanvasPageArgs): Record<string, string | number> {
  return {
    ...(cursor === undefined ? {} : { cursor }),
    ...(limit === undefined ? {} : { limit }),
  };
}

const canvasPath = (canvasId: string) => `/canvases/${encodeURIComponent(canvasId)}`;

/**
 * REST endpoints for canvases and versions. The canvas document is read only as a sync snapshot
 * (`getCanvas` with `keepUnusedDataFor: 0`); live state is held by `canvasSyncSlice`, not the query
 * cache.
 */
export const canvasApi = api.injectEndpoints({
  endpoints: (build) => ({
    getCanvas: build.query<CanvasView, string>({
      query: (canvasId) => canvasPath(canvasId),
      keepUnusedDataFor: 0,
      transformResponse: (raw: unknown) => canvasViewSchema.parse(raw),
    }),
    listProjectCanvases: build.query<CanvasesPage, ListProjectCanvasesArgs>({
      query: ({ projectId, ...page }) => ({
        url: `/projects/${encodeURIComponent(projectId)}/canvases`,
        params: pageParams(page),
      }),
      providesTags: (_result, _error, { projectId }) => [{ type: 'Canvases', id: projectId }],
      transformResponse: (raw: unknown) => canvasesPageSchema.parse(raw),
    }),
    createCanvas: build.mutation<Canvas, CreateCanvasArgs>({
      query: ({ projectId, request }) => ({
        url: `/projects/${encodeURIComponent(projectId)}/canvases`,
        method: 'POST',
        body: request,
      }),
      invalidatesTags: (_result, _error, { projectId }) => [{ type: 'Canvases', id: projectId }],
      transformResponse: (raw: unknown) => canvasSchema.parse(raw),
    }),
    listCanvasVersions: build.query<CanvasVersionsPage, ListCanvasVersionsArgs>({
      query: ({ canvasId, ...page }) => ({
        url: `${canvasPath(canvasId)}/versions`,
        params: pageParams(page),
      }),
      providesTags: (_result, _error, { canvasId }) => [{ type: 'CanvasVersions', id: canvasId }],
      transformResponse: (raw: unknown) => canvasVersionsPageSchema.parse(raw),
    }),
    saveCanvasVersion: build.mutation<CanvasVersion, SaveCanvasVersionArgs>({
      query: ({ canvasId, request }) => ({
        url: `${canvasPath(canvasId)}/versions`,
        method: 'POST',
        body: request,
      }),
      invalidatesTags: (_result, _error, { canvasId }) => [
        { type: 'CanvasVersions', id: canvasId },
      ],
      transformResponse: (raw: unknown) => canvasVersionSchema.parse(raw),
    }),
    restoreCanvasVersion: build.mutation<CanvasView, RestoreCanvasVersionArgs>({
      query: ({ canvasId, versionId }) => ({
        url: `${canvasPath(canvasId)}/versions/${encodeURIComponent(versionId)}/restore`,
        method: 'POST',
      }),
      invalidatesTags: (_result, _error, { canvasId }) => [
        { type: 'CanvasVersions', id: canvasId },
      ],
      transformResponse: (raw: unknown) => canvasViewSchema.parse(raw),
    }),
  }),
});

export const {
  useListProjectCanvasesQuery,
  useCreateCanvasMutation,
  useListCanvasVersionsQuery,
  useSaveCanvasVersionMutation,
  useRestoreCanvasVersionMutation,
} = canvasApi;
