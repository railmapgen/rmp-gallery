import React from 'react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { useRootDispatch, useRootSelector } from '../redux';
import { setUserRole } from '../redux/app/app-slice';
import { RMT_SERVER } from '../util/constant';
import FantasyDetails from './fantasy/fantasy-details';
import GalleryView from './gallery';
import Ticket from './ticket';
import WindowHeader from './window-header';
import { RMErrorBoundary, RMMantineProvider, RMWindow } from '@railmapgen/mantine-components';

function UserRoleSync() {
    const dispatch = useRootDispatch();
    const rmtToken = useRootSelector(state => state.app.rmtToken);

    React.useEffect(() => {
        if (!rmtToken) {
            dispatch(setUserRole('USER'));
            return;
        }
        const controller = new AbortController();
        fetch(`${RMT_SERVER}/designer/user`, {
            headers: {
                accept: 'application/json',
                'Content-Type': 'application/json',
                Authorization: `Bearer ${rmtToken}`,
            },
            signal: controller.signal,
        })
            .then(async res => {
                if (!res.ok) {
                    dispatch(setUserRole('USER'));
                    return;
                }
                const data = await res.json();
                if (data.userRole === 'USER' || data.userRole === 'ADMIN' || data.userRole === 'APPSTORE_TEST') {
                    dispatch(setUserRole(data.userRole));
                } else {
                    dispatch(setUserRole('USER'));
                }
            })
            .catch(() => {
                if (!controller.signal.aborted) {
                    dispatch(setUserRole('USER'));
                }
            });
        return () => controller.abort();
    }, [dispatch, rmtToken]);

    return null;
}

export default function AppRoot() {
    return (
        <HashRouter>
            <RMMantineProvider>
                <UserRoleSync />
                <RMWindow>
                    <WindowHeader />
                    <Routes>
                        <Route
                            path="/"
                            element={
                                <RMErrorBoundary>
                                    <GalleryView />
                                </RMErrorBoundary>
                            }
                        />
                        <Route
                            path="/new"
                            element={
                                <RMErrorBoundary>
                                    <Ticket />
                                </RMErrorBoundary>
                            }
                        />
                        <Route
                            path="/fantasy/:id"
                            element={
                                <RMErrorBoundary>
                                    <FantasyDetails />
                                </RMErrorBoundary>
                            }
                        />
                    </Routes>
                </RMWindow>
            </RMMantineProvider>
        </HashRouter>
    );
}
