import { Router } from 'express'
import { HttpError } from '../errors'
import { deleteDocument, getDocument, updateDocument } from '../store/documents'
import { forceNextConflict } from '../operations/approvePublish'

export const devRouter = Router()

devRouter.post('/documents/:id/simulate-edit', (req, res) => {
  const doc = getDocument(req.params.id)
  if (!doc) throw new HttpError(404, 'Document not found')
  const updated = updateDocument(req.params.id, {
    title: `${doc.title.replace(/ \(edited .*\)$/, '')} (edited ${new Date().toLocaleTimeString()})`,
    version: doc.version + 1,
  })
  res.json(updated)
})

devRouter.post('/documents/:id/simulate-delete', (req, res) => {
  deleteDocument(req.params.id)
  res.status(204).end()
})

devRouter.post('/documents/:id/force-next-conflict', (req, res) => {
  forceNextConflict(req.params.id)
  res.status(204).end()
})
