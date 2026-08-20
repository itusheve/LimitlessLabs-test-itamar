import { configureStore } from '@reduxjs/toolkit'
import createSagaMiddleware from 'redux-saga'
import { documentReducer } from './slice'
import { documentRootSaga } from './sagas'

const sagaMiddleware = createSagaMiddleware()

export const reduxStore = configureStore({
  reducer: { document: documentReducer },
  middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(sagaMiddleware),
})

sagaMiddleware.run(documentRootSaga)

export type AppDispatch = typeof reduxStore.dispatch
