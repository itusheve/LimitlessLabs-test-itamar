import { Router } from 'express'
import { HttpError } from '../errors'
import { confirmApprovePublish, startApprovePublish } from '../operations/approvePublish'
import { getOperation } from '../store/operations'

export const operationsRouter = Router()

operationsRouter.post('/documents/:id/operations/approve-publish', (req, res) => {
  const operation = startApprovePublish(req.params.id)
  res.status(202).json({ operationId: operation.id })
})

operationsRouter.post('/operations/:id/confirm', (req, res) => {
  const operation = confirmApprovePublish(req.params.id, req.body?.versionSeen)
  res.status(202).json({ operationId: operation.id, status: operation.status })
})

operationsRouter.get('/operations/:id', (req, res) => {
  const operation = getOperation(req.params.id)
  if (!operation) throw new HttpError(404, 'Operation not found')
  res.json(operation)
})
