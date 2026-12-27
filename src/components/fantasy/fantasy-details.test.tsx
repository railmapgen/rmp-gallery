import rmgRuntime from '@railmapgen/rmg-runtime';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore } from '../../redux';
import { setRmtToken, setUserRole } from '../../redux/app/app-slice';
import { render } from '../../test-utils';
import FantasyDetails from './fantasy-details';

class MockBroadcastChannel {
    static instances: MockBroadcastChannel[] = [];
    static posted: { name: string; data: unknown }[] = [];
    static ackRequestId = false;

    name: string;
    closed = false;
    onmessage: ((event: MessageEvent) => void) | null = null;

    constructor(name: string) {
        this.name = name;
        MockBroadcastChannel.instances.push(this);
    }

    postMessage(data: unknown) {
        MockBroadcastChannel.posted.push({ name: this.name, data });
        const payload = data as { event?: string; requestId?: string };
        if (MockBroadcastChannel.ackRequestId && payload?.event === 'OPEN_TEMPLATE' && payload.requestId) {
            queueMicrotask(() => {
                if (!this.closed && this.onmessage) {
                    this.onmessage({
                        data: { event: 'OPEN_TEMPLATE_ACK', requestId: payload.requestId },
                    } as MessageEvent);
                }
            });
        }
    }

    close() {
        this.closed = true;
    }
}

function LocationDisplay() {
    const location = useLocation();
    return <div data-testid="location">{location.pathname + location.search}</div>;
}

const sampleWork = {
    id: 42,
    name: 'Test Line',
    intro: 'Line 1\nLine 2',
    author: { id: 7, name: 'Creator' },
    s: '2aabcde',
    hash: 'hash-42',
    lastUpdateAt: '2026-06-01T00:00:00.000Z',
    renderedHash: 'hash-42',
    renderError: null,
};

const renderDetails = (store = createStore()) =>
    render(
        <MemoryRouter initialEntries={['/fantasy/42']}>
            <Routes>
                <Route path="/fantasy/:id" element={<FantasyDetails />} />
                <Route path="/" element={<LocationDisplay />} />
            </Routes>
        </MemoryRouter>,
        { store }
    );

describe('FantasyDetails', () => {
    beforeEach(() => {
        MockBroadcastChannel.instances = [];
        MockBroadcastChannel.posted = [];
        MockBroadcastChannel.ackRequestId = false;
        vi.stubGlobal('BroadcastChannel', MockBroadcastChannel);
        vi.spyOn(rmgRuntime, 'isStandaloneWindow').mockReturnValue(false);
        vi.spyOn(rmgRuntime, 'openApp').mockImplementation(() => {});
        vi.spyOn(rmgRuntime, 'sendNotification').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('shows friendly 404 message when work does not exist', async () => {
        vi.spyOn(globalThis, 'fetch').mockResolvedValue({
            ok: false,
            status: 404,
            statusText: 'Not Found',
        } as Response);

        renderDetails();
        expect(await screen.findByText('Work not found')).toBeInTheDocument();
        expect(screen.getByText('This fantasy work does not exist or has been unpublished.')).toBeInTheDocument();
    });

    it('posts OPEN_TEMPLATE without requestId inside RMP app-clip', async () => {
        vi.spyOn(globalThis, 'fetch').mockResolvedValue({
            ok: true,
            status: 200,
            json: async () => sampleWork,
        } as Response);

        const originalParent = window.parent;
        Object.defineProperty(window, 'parent', {
            configurable: true,
            value: { location: { pathname: '/rmp/' } },
        });

        try {
            renderDetails();
            fireEvent.click(await screen.findByRole('button', { name: 'Open in RMP' }));

            expect(MockBroadcastChannel.posted).toEqual([
                {
                    name: 'RMP_GALLERY_CHANNEL',
                    data: { event: 'OPEN_TEMPLATE', data: '2aabcde.org' },
                },
            ]);
            expect(rmgRuntime.openApp).not.toHaveBeenCalled();
            expect(rmgRuntime.sendNotification).toHaveBeenCalledTimes(1);
        } finally {
            Object.defineProperty(window, 'parent', { configurable: true, value: originalParent });
        }
    });

    it('focuses RMP non-destructively when OPEN_TEMPLATE_ACK is received', async () => {
        vi.spyOn(globalThis, 'fetch').mockResolvedValue({
            ok: true,
            status: 200,
            json: async () => sampleWork,
        } as Response);
        MockBroadcastChannel.ackRequestId = true;

        renderDetails();
        fireEvent.click(await screen.findByRole('button', { name: 'Open in RMP' }));

        await waitFor(() => expect(rmgRuntime.openApp).toHaveBeenCalledWith({ appId: 'rmp' }));
        expect(MockBroadcastChannel.posted[0].data).toMatchObject({
            event: 'OPEN_TEMPLATE',
            data: '2aabcde.org',
        });
    });

    it('cold-starts RMP with search param when ACK times out after 300ms', async () => {
        vi.spyOn(globalThis, 'fetch').mockResolvedValue({
            ok: true,
            status: 200,
            json: async () => sampleWork,
        } as Response);

        renderDetails();
        fireEvent.click(await screen.findByRole('button', { name: 'Open in RMP' }));

        await waitFor(() => expect(rmgRuntime.openApp).toHaveBeenCalledWith({ appId: 'rmp', search: '2aabcde.org' }), {
            timeout: 1000,
        });
    });

    it('allows admins to unpublish a work after confirmation', async () => {
        const fetchMock = vi
            .spyOn(globalThis, 'fetch')
            .mockResolvedValueOnce({
                ok: true,
                status: 200,
                json: async () => sampleWork,
            } as Response)
            .mockResolvedValueOnce({
                ok: true,
                status: 204,
            } as Response);

        const store = createStore();
        store.dispatch(setRmtToken('admin-token'));
        store.dispatch(setUserRole('ADMIN'));

        renderDetails(store);
        fireEvent.click(await screen.findByRole('button', { name: 'Unpublish' }));

        const dialog = await screen.findByRole('dialog');
        fireEvent.click(within(dialog).getByRole('button', { name: 'Unpublish' }));

        await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/?tab=fantasy'));
        expect(fetchMock).toHaveBeenNthCalledWith(2, 'https://railmapgen.org/v1/gallery/admin/works/42', {
            method: 'DELETE',
            headers: {
                Authorization: 'Bearer admin-token',
            },
        });
    });
});
