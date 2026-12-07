import { configureStore } from "@reduxjs/toolkit";
import authReducer from "./slices/authSlice";
import recordsReducer from "./slices/recordsSlice";
import stationReducer from "./slices/stationSlice";

export const store = configureStore({
  reducer: {
    auth: authReducer,
    records: recordsReducer,
    station: stationReducer,
  },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
