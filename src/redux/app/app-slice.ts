import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { Gallery } from '../../util/constant';

export type UserRole = 'USER' | 'ADMIN' | 'APPSTORE_TEST';

interface AppState {
    realWorld: Gallery;
    logins: {
        realWorld: { [id in string]: string };
    };
    serverUsers: { [id in number]: string };
    rmtToken?: string;
    userRole: UserRole;
}

const initialState: AppState = {
    realWorld: {
        shanghai: {
            contributors: ['3353040'],
            name: { en: 'Shanghai', 'zh-Hans': '上海', 'zh-Hant': '上海' },
            lastUpdateOn: 1683810518708,
        },
    },
    logins: {
        realWorld: {},
    },
    serverUsers: [],
    userRole: 'USER',
};

const appSlice = createSlice({
    name: 'app',
    initialState,
    reducers: {
        setRealWorld: (state, action: PayloadAction<Gallery>) => {
            state.realWorld = action.payload;
        },
        setLogins: (state, action: PayloadAction<AppState['logins']>) => {
            state.logins = action.payload;
        },
        setServerUsers: (state, action: PayloadAction<AppState['serverUsers']>) => {
            state.serverUsers = action.payload;
        },
        setRmtToken: (state, action: PayloadAction<string>) => {
            state.rmtToken = action.payload;
        },
        removeRmtToken: state => {
            state.rmtToken = undefined;
        },
        setUserRole: (state, action: PayloadAction<UserRole>) => {
            state.userRole = action.payload;
        },
    },
});

export const { setRealWorld, setLogins, setServerUsers, setRmtToken, removeRmtToken, setUserRole } = appSlice.actions;
export default appSlice.reducer;
