import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { describe, expect, it } from 'vitest'
import { AppShell } from '../app/AppShell'
import { useDocumentController as useZustandController } from '../features/document/zustand/store'
import { useDocumentController as useReduxSagaController } from '../features/document/redux-saga/useDocumentController'
import { reduxStore } from '../features/document/redux-saga/store'

// Integration tests against the real, running backend (see README for how
// to start it) using the actual production components and state layers —
// not reimplementations. Each test claims one of the three seed documents
// and drives it to a terminal state, so the three tests below must run
// against a freshly-seeded backend and must not run concurrently with each
// other (see vite.config.ts's `test.fileParallelism: false`).

function modalBox() {
  return screen.getByRole('heading', { name: 'Approve and Publish' }).closest('div')!
}

describe('LRO 1 — Approve and Publish', () => {
  it('zustand + doc-1: full happy path to Published', async () => {
    const user = userEvent.setup()
    render(<AppShell useDocumentController={useZustandController} implName="zustand" />)

    const approveButton = await screen.findByRole('button', { name: 'Approve and Publish' }, { timeout: 5000 })
    expect(screen.getByRole('heading', { name: 'Q3 Roadmap' })).toBeInTheDocument()
    expect(screen.getByText('draft')).toBeInTheDocument()

    await user.click(approveButton)
    await screen.findByText('Fetching publish context…', {}, { timeout: 3000 })

    await screen.findByText(/Publishing version: v1/, {}, { timeout: 3000 })
    const modal = within(modalBox())
    expect(modal.getByText(/Q3 Budget/)).toBeInTheDocument()
    expect(modal.getByText(/bob/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    await screen.findByText('published', {}, { timeout: 3000 })
    expect(screen.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Published' })).toBeDisabled()
  })

  it('redux-saga + doc-2: modal reflects a mid-flight edit, survives a forced conflict retry, then succeeds', async () => {
    const user = userEvent.setup()
    render(
      <Provider store={reduxStore}>
        <AppShell useDocumentController={useReduxSagaController} implName="redux-saga" />
      </Provider>,
    )

    await user.click(await screen.findByRole('button', { name: 'doc-2' }, { timeout: 5000 }))
    await user.click(await screen.findByRole('button', { name: 'Approve and Publish' }, { timeout: 5000 }))
    await screen.findByText(/Publishing version: v1/, {}, { timeout: 3000 })

    await user.click(screen.getByRole('button', { name: 'Force next conflict' }))
    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    await screen.findByText(/changed since you were shown this context/, {}, { timeout: 3000 })
    await screen.findByText(/Publishing version: v1/, {}, { timeout: 3000 })

    await user.click(screen.getByRole('button', { name: 'Simulate edit' }))
    await screen.findByText(/Publishing version: v2/, {}, { timeout: 3000 })

    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    await screen.findByText('published', {}, { timeout: 3000 })
    expect(screen.getByRole('button', { name: 'Published' })).toBeDisabled()
  })

  it('zustand + doc-3: deleting the document while the modal is open informs the user and aborts cleanly', async () => {
    const user = userEvent.setup()
    render(<AppShell useDocumentController={useZustandController} implName="zustand" />)

    await user.click(await screen.findByRole('button', { name: 'doc-3' }, { timeout: 5000 }))
    await user.click(await screen.findByRole('button', { name: 'Approve and Publish' }, { timeout: 5000 }))
    await screen.findByText(/Publishing version: v1/, {}, { timeout: 3000 })

    await user.click(screen.getByRole('button', { name: 'Simulate delete' }))

    // The user must be informed the operation aborted — the modal has to
    // stay visible with a clear reason, not silently vanish just because
    // the document itself is now gone underneath it.
    await screen.findByText(/This document was deleted while the operation was in progress/, {}, { timeout: 3000 })
    expect(screen.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('heading', { name: 'Approve and Publish' })).not.toBeInTheDocument()
    await screen.findByText('This document was deleted.', {}, { timeout: 3000 })
  })
})
