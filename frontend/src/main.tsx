import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Provider } from 'react-redux'
import './index.css'
import { AppShell } from './app/AppShell'
import { useDocumentController as useZustandController } from './features/document/zustand/store'
import { useDocumentController as useReduxSagaController } from './features/document/redux-saga/useDocumentController'
import { reduxStore } from './features/document/redux-saga/store'

const impl = new URLSearchParams(window.location.search).get('impl') === 'redux-saga' ? 'redux-saga' : 'zustand'

const root = (
  <StrictMode>
    {impl === 'zustand' ? (
      <AppShell useDocumentController={useZustandController} implName="zustand" />
    ) : (
      <Provider store={reduxStore}>
        <AppShell useDocumentController={useReduxSagaController} implName="redux-saga" />
      </Provider>
    )}
  </StrictMode>
)

createRoot(document.getElementById('root')!).render(root)
