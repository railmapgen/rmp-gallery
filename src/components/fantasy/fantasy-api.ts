import rmgRuntime from '@railmapgen/rmg-runtime';
import { ASSET_BASE, RMT_SERVER } from '../../util/constant';

export type FantasySort = 'updated' | 'name';
export type FantasyRenderError = 'OOM' | 'TIMEOUT' | 'EXPORT' | 'UNKNOWN';

export interface FantasyWorkSummary {
    id: number;
    name: string;
    author: {
        id: number;
        name: string;
    };
    s: string;
    hash: string;
    lastUpdateAt: string;
    renderedHash: string | null;
    renderError: FantasyRenderError | null;
}

export interface FantasyWorkDetail extends FantasyWorkSummary {
    intro: string | null;
}

export interface FantasyPage {
    total: number;
    page: number;
    pageSize: number;
    works: FantasyWorkSummary[];
}

export interface FetchFantasyWorksParams {
    page: number;
    pageSize: number;
    sort: FantasySort;
    q?: string;
    author?: string;
}

export const fetchFantasyWorks = async (
    { page, pageSize, sort, q, author }: FetchFantasyWorksParams,
    signal?: AbortSignal
): Promise<FantasyPage> => {
    const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        sort,
    });
    const trimmedQuery = q?.trim();
    if (trimmedQuery) {
        params.set('q', trimmedQuery);
    }
    if (author) {
        params.set('author', author);
    }
    const res = await fetch(`${RMT_SERVER}/gallery/works?${params.toString()}`, { signal });
    if (!res.ok) {
        throw new Error(`Failed to load fantasy works: ${res.status} ${res.statusText}`);
    }
    return (await res.json()) as FantasyPage;
};

export const fetchFantasyWork = async (saveId: string, signal?: AbortSignal): Promise<FantasyWorkDetail | null> => {
    const res = await fetch(`${RMT_SERVER}/gallery/works/${encodeURIComponent(saveId)}`, { signal });
    if (res.status === 404) {
        return null;
    }
    if (!res.ok) {
        throw new Error(`Failed to load fantasy work: ${res.status} ${res.statusText}`);
    }
    return (await res.json()) as FantasyWorkDetail;
};

export const fetchSharedSaveRaw = async (s: string): Promise<string> => {
    const res = await fetch(`${RMT_SERVER}/share/${encodeURIComponent(s)}`);
    if (!res.ok) {
        throw new Error(`Failed to download work: ${res.status} ${res.statusText}`);
    }
    return await res.text();
};

export const unpublishFantasyWork = async (saveId: number, rmtToken: string): Promise<void> => {
    const res = await fetch(`${RMT_SERVER}/gallery/admin/works/${encodeURIComponent(String(saveId))}`, {
        method: 'DELETE',
        headers: {
            Authorization: `Bearer ${rmtToken}`,
        },
    });
    if (!res.ok) {
        throw new Error(`Failed to unpublish work: ${res.status} ${res.statusText}`);
    }
};

export const getFantasyImageUrl = (id: number, kind: 'thumbnail' | 'preview'): string => {
    return `${ASSET_BASE}/fantasy/${id}/${kind}.webp`;
};

export const getFantasyShareUrl = (id: number): string => {
    const origin =
        rmgRuntime.isTauri() || !/^https?:$/.test(window.location.protocol)
            ? 'https://railmapgen.org'
            : window.location.origin;
    return `${origin}/?app=rmp-gallery&h=/fantasy/${id}`;
};
