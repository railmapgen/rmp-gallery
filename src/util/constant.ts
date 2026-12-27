import { Translation } from '@railmapgen/rmg-translate';

export enum Events {
    APP_LOAD = 'APP_LOAD',
    UPLOAD_TEMPLATES = 'UPLOAD_TEMPLATES',
}

export const TAB_TYPES = ['real_world', 'fantasy', 'designer', 'user', 'admin'] as const;
export type TabType = (typeof TAB_TYPES)[number];
export type MasterMode = 'none' | 'import' | 'replace';

export const GITHUB_ISSUE_HEADER = 'Hi RMP team! I would like to contribute to the gallery with the data below.';
export const GITHUB_ISSUE_PREAMBLE = '**Paste or Upload below. They are meant for BOTS ONLY!!!**';

export const RMT_SERVER = 'https://railmapgen.org/v1';
export const ASSET_BASE = import.meta.env.VITE_FANTASY_ASSET_BASE ?? 'https://gallery.railmapgen.org';
export const OPEN_ACCOUNT_SAVES = 'OPEN_ACCOUNT_SAVES';

export interface MetadataDetail {
    name: Translation;
    desc: Translation;
    reference: string;
    justification: string;
}

export interface Metadata {
    name: Translation;
    desc: Translation;
    reference: string;
    updateHistory: {
        id: number;
        issueNumber: number;
        reason: string;
        time: number;
    }[];
}

export interface Gallery {
    [cityName: string]: { contributors: string[]; name: Translation; lastUpdateOn: number };
}

export interface DesignerMetadata {
    id: number;
    name: Translation;
    desc: Translation;
    userId: number;
    type: 'MiscNode' | 'Station';
    status: 'public' | 'pending' | 'rejected';
    lastUpdateAt: string;
    svg: string;
}

export interface DesignerDetails extends DesignerMetadata {
    data: string;
    userName: string;
}

export interface Designer {
    [id: string]: DesignerMetadata;
}

export interface DesignerResponse {
    id: number;
    name: string;
    desc: string;
    userId: number;
    type: 'MiscNode' | 'Station';
    status: 'public' | 'pending' | 'rejected';
    lastUpdateAt: string;
    svg: string;
}

export interface DesignerDetailsResponse extends DesignerResponse {
    data: string;
    userName: string;
}

export enum LocalStorageKey {
    ACCOUNT = 'rmg-home__account',
}
