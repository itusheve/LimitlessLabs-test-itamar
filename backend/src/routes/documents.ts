import { Router } from 'express'
import { HttpError } from '../errors'
import { getDocument, listDocuments } from '../store/documents'

export const documentsRouter = Router()

documentsRouter.get('/', (_req, res) => {
  res.json(listDocuments())
})

documentsRouter.get('/:id', (req, res) => {
  const doc = getDocument(req.params.id)
  if (!doc) throw new HttpError(404, 'Document not found')
  res.json(doc)
})
