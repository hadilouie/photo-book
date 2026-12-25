import type {
  AlbumDto,
  AlbumSummaryDto,
  AlbumTemplate,
  CreateAlbumRequest,
  PageLayout,
  PhotoDto,
  RecommendationDto,
  RecommendRequest,
  SamplePhotoDto,
  TemplatePreviewDto,
  TemplatePreviewRequest,
  UpdateAlbumRequest,
} from '@photo-book/shared';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let message = res.statusText;
    try {
      message = (await res.json()).message ?? message;
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, message);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** Uses XHR instead of fetch so we can report upload progress. */
function uploadPhoto(file: File, onProgress: (fraction: number) => void): Promise<PhotoDto> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/photos');
    xhr.responseType = 'json';
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.response as PhotoDto);
      else reject(new ApiError(xhr.status, xhr.response?.message ?? `Upload failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new ApiError(0, 'Network error. Check your connection and retry.'));
    const form = new FormData();
    form.append('file', file, file.name);
    xhr.send(form);
  });
}

export const api = {
  listPhotos: () => request<PhotoDto[]>('GET', '/api/photos'),
  uploadPhoto,
  deletePhoto: (id: string) => request<void>('DELETE', `/api/photos/${id}`),

  listTemplates: () => request<AlbumTemplate[]>('GET', '/api/templates'),
  listLayouts: () => request<PageLayout[]>('GET', '/api/layouts'),
  recommend: (body: RecommendRequest) => request<RecommendationDto[]>('POST', '/api/recommendations', body),
  listSamples: () => request<SamplePhotoDto[]>('GET', '/api/samples'),
  previewTemplate: (id: string, body: TemplatePreviewRequest) =>
    request<TemplatePreviewDto>('POST', `/api/templates/${encodeURIComponent(id)}/preview`, body),

  listAlbums: () => request<AlbumSummaryDto[]>('GET', '/api/albums'),
  getAlbum: (id: string) => request<AlbumDto>('GET', `/api/albums/${id}`),
  createAlbum: (body: CreateAlbumRequest) => request<AlbumDto>('POST', '/api/albums', body),
  updateAlbum: (id: string, body: UpdateAlbumRequest) => request<AlbumDto>('PUT', `/api/albums/${id}`, body),
  relayoutAlbum: (id: string) => request<AlbumDto>('POST', `/api/albums/${id}/relayout`),
  deleteAlbum: (id: string) => request<void>('DELETE', `/api/albums/${id}`),
};

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');
