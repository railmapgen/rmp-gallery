import { fireEvent, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore } from '../redux';
import { setRmtToken } from '../redux/app/app-slice';
import { render } from '../test-utils';
import DetailsModal from './details';
import { parseMasterGalleryParams } from './gallery';

class MockBroadcastChannel {
    static posted: { name: string; data: unknown }[] = [];
    name: string;

    constructor(name: string) {
        this.name = name;
    }

    postMessage(data: unknown) {
        MockBroadcastChannel.posted.push({ name: this.name, data });
    }

    close() {}
}

describe('parseMasterGalleryParams', () => {
    it('maps legacy tabId=2 and master=true to designer import mode', () => {
        expect(parseMasterGalleryParams('https://example.com/rmp-gallery/?tabId=2&master=true')).toEqual({
            tab: 'designer',
            masterMode: 'import',
            requestId: null,
        });
    });

    it('parses master=import and master=replace with requestId', () => {
        expect(
            parseMasterGalleryParams('https://example.com/rmp-gallery/?tabId=designer&master=import&requestId=req_1')
        ).toEqual({
            tab: 'designer',
            masterMode: 'import',
            requestId: 'req_1',
        });
        expect(
            parseMasterGalleryParams('https://example.com/rmp-gallery/?tabId=user&master=replace&requestId=req_2')
        ).toEqual({
            tab: 'user',
            masterMode: 'replace',
            requestId: 'req_2',
        });
    });
});

describe('DetailsModal master import/replace protocol', () => {
    beforeEach(() => {
        MockBroadcastChannel.posted = [];
        vi.stubGlobal('BroadcastChannel', MockBroadcastChannel);
    });

    it('posts MASTER_POST with template data and requestId in import mode and closes modal', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
            status: 200,
            json: async () => ({
                id: 42,
                name: JSON.stringify({ en: 'Gallery Item' }),
                desc: JSON.stringify({ en: 'Desc' }),
                userId: 1,
                userName: 'tester',
                lastUpdateAt: '2026-01-01T00:00:00Z',
                type: 'MiscNode',
                status: 'public',
                svg: '',
                data: JSON.stringify({ id: 'gal_42', version: 4, type: 'MiscNode', svgs: [], components: [] }),
            }),
        } as Response);

        const store = createStore();
        store.dispatch(setRmtToken('test_token'));
        const onClose = vi.fn();

        render(
            <MemoryRouter>
                <DetailsModal
                    city="42"
                    type="designer"
                    userRole="USER"
                    isOpen={true}
                    onClose={onClose}
                    masterMode="import"
                    requestId="req_import"
                />
            </MemoryRouter>,
            { store }
        );

        const importBtn = await screen.findByRole('button', { name: 'Import' });
        await waitFor(() => expect(importBtn).not.toBeDisabled());
        fireEvent.click(importBtn);

        expect(MockBroadcastChannel.posted).toHaveLength(1);
        expect(MockBroadcastChannel.posted[0].data).toEqual({
            event: 'MASTER_POST',
            id: 42,
            data: JSON.stringify({ id: 'gal_42', version: 4, type: 'MiscNode', svgs: [], components: [] }),
            requestId: 'req_import',
        });
        expect(onClose).toHaveBeenCalledTimes(1);

        fetchMock.mockRestore();
    });

    it('posts MASTER_REPLACE_POST with work id and requestId in replace mode and closes modal', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
            status: 200,
            json: async () => ({
                id: 99,
                name: JSON.stringify({ en: 'My Work' }),
                desc: JSON.stringify({ en: 'Desc' }),
                userId: 1,
                userName: 'tester',
                lastUpdateAt: '2026-01-01T00:00:00Z',
                type: 'MiscNode',
                status: 'public',
                svg: '',
                data: JSON.stringify({ id: 'gal_99', version: 4, type: 'MiscNode', svgs: [], components: [] }),
            }),
        } as Response);

        const store = createStore();
        store.dispatch(setRmtToken('test_token'));
        const onClose = vi.fn();

        render(
            <MemoryRouter>
                <DetailsModal
                    city="99"
                    type="user"
                    userRole="USER"
                    isOpen={true}
                    onClose={onClose}
                    masterMode="replace"
                    requestId="req_replace"
                />
            </MemoryRouter>,
            { store }
        );

        const importBtn = await screen.findByRole('button', { name: 'Import' });
        await waitFor(() => expect(importBtn).not.toBeDisabled());
        fireEvent.click(importBtn);

        expect(MockBroadcastChannel.posted).toHaveLength(1);
        expect(MockBroadcastChannel.posted[0].data).toEqual({
            event: 'MASTER_REPLACE_POST',
            id: 99,
            requestId: 'req_replace',
        });
        expect(onClose).toHaveBeenCalledTimes(1);

        fetchMock.mockRestore();
    });

    it('renders a download link with download attribute for real_world works', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
            status: 200,
            json: async () => ({
                name: { en: 'Shanghai' },
                desc: { en: 'Shanghai Metro' },
                reference: '',
                remainingUpdateCount: 0,
                updateHistory: [],
            }),
        } as Response);

        const store = createStore();
        render(
            <MemoryRouter>
                <DetailsModal city="shanghai" type="real_world" userRole="USER" isOpen={true} onClose={vi.fn()} />
            </MemoryRouter>,
            { store }
        );

        const downloadLink = await screen.findByRole('link', { name: 'Download' });
        expect(downloadLink).toHaveAttribute('href', 'resources/real_world/shanghai.json');
        expect(downloadLink).toHaveAttribute('download', 'shanghai.json');

        fetchMock.mockRestore();
    });
});
