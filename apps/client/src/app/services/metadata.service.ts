import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

export type MetadataMediaType = 'movie' | 'tv';

export interface MetadataSearchItem {
  id: number;
  mediaType: MetadataMediaType;
  title: string;
  originalTitle: string;
  overview: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  releaseYear: string | null;
  voteAverage: number;
  voteCount: number;
}

export interface MetadataSearchResponse {
  query: string;
  configured: boolean;
  items: MetadataSearchItem[];
}

export interface MetadataDetail extends MetadataSearchItem {
  imdbId: string | null;
  imdbUrl: string | null;
  tagline: string | null;
  status: string | null;
  runtimeMinutes: number | null;
  numberOfSeasons: number | null;
  numberOfEpisodes: number | null;
  genres: string[];
}

@Injectable({ providedIn: 'root' })
export class MetadataService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.baseUrl}/Metadata`;

  search(query: string): Promise<MetadataSearchResponse> {
    return firstValueFrom(this.http.get<MetadataSearchResponse>(`${this.baseUrl}/Search`, { params: { q: query } }));
  }

  getDetail(mediaType: MetadataMediaType, id: number): Promise<MetadataDetail> {
    return firstValueFrom(this.http.get<MetadataDetail>(`${this.baseUrl}/Detail`, { params: { mediaType, id } }));
  }
}
