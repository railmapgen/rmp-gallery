import { fireEvent, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore } from '../../redux';
import { render } from '../../test-utils';
import FantasyList from './fantasy-list';

function LocationProbe() {
    const location = useLocation();
    return <div data-testid="location">{location.pathname + location.search}</div>;
}

const makeWork = (id: number, overrides: Partial<Record<string, unknown>> = {}) => ({
    id,
    name: `Work ${id}`,
    author: { id: 100 + id, name: `Author ${id}` },
    s: `${id.toString(16)}abcde`,
    hash: `hash-${id}`,
    lastUpdateAt: '2026-06-01T00:00:00.000Z',
    renderedHash: `hash-${id}`,
    renderError: null,
    ...overrides,
});

describe('FantasyList', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('renders placeholder without image element when renderedHash is null', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
            ok: true,
            status: 200,
            json: async () => ({
                total: 2,
                page: 1,
                pageSize: 20,
                works: [makeWork(1, { renderedHash: null }), makeWork(2, { renderedHash: 'hash-2' })],
            }),
        } as Response);

        render(
            <MemoryRouter initialEntries={['/?tab=fantasy']}>
                <FantasyList />
            </MemoryRouter>,
            { store: createStore() }
        );

        expect(await screen.findByText('Work 1')).toBeInTheDocument();
        expect(screen.getByText('Preview pending')).toBeInTheDocument();

        const images = screen.getAllByRole('img');
        expect(images).toHaveLength(1);
        expect(images[0]).toHaveAttribute('src', 'https://gallery.railmapgen.org/fantasy/2/thumbnail.webp');
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('syncs debounced search, sort, author filter, and pagination with URL params', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
            ok: true,
            status: 200,
            json: async () => ({
                total: 45,
                page: 1,
                pageSize: 20,
                works: [makeWork(1)],
            }),
        } as Response);

        render(
            <MemoryRouter initialEntries={['/?tab=fantasy']}>
                <FantasyList />
                <LocationProbe />
            </MemoryRouter>,
            { store: createStore() }
        );

        expect(await screen.findByText('Work 1')).toBeInTheDocument();

        fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'name' } });
        await waitFor(() => expect(screen.getByTestId('location').textContent).toContain('sort=name'));
        await waitFor(() =>
            expect(fetchMock.mock.calls.some(call => String(call[0]).includes('sort=name'))).toBe(true)
        );

        fireEvent.click(screen.getByRole('button', { name: 'Author 1' }));
        await waitFor(() => expect(screen.getByTestId('location').textContent).toContain('author=101'));
        expect(screen.getByText('Author: Author 1')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Clear author filter' }));
        await waitFor(() => expect(screen.getByTestId('location').textContent).not.toContain('author='));

        fireEvent.click(screen.getByRole('button', { name: '2' }));
        await waitFor(() => expect(screen.getByTestId('location').textContent).toContain('page=2'));

        fireEvent.change(screen.getByLabelText('Filter by name'), { target: { value: 'metro' } });
        await waitFor(() => expect(screen.getByTestId('location').textContent).toContain('q=metro'), {
            timeout: 1500,
        });
        expect(screen.getByTestId('location').textContent).not.toContain('page=2');
    });
});
