// 乐牛：硬件产品名单的接口
import type {Response} from 'express'
import apiutil from '../../../util/apiutil.js'
import {
  MAX_NAME_LENGTH
, addHardwareProduct
, countDevicesByHardware
, deleteHardwareProduct
, listHardwareProducts
, normalizeName
, renameHardwareProduct
} from '../../../util/leniuhardware.js'
import type {ApiRequest} from '../../../types/units-api.js'

function getHardwareProducts(req: ApiRequest, res: Response) {
  Promise.all([listHardwareProducts(), countDevicesByHardware()])
    .then(function([items, counts]) {
      apiutil.respond(res, 200, 'Hardware products', {items, counts})
    })
    .catch(function(err) {
      apiutil.internalError(res, 'Failed to list hardware products: ', err.stack)
    })
}

function addHardwareProductHandler(req: ApiRequest<{name?: unknown}>, res: Response) {
  const name = normalizeName(req.body?.name)
  if (!name || name.length > MAX_NAME_LENGTH) {
    apiutil.respond(res, 400, `Bad Request (name must be 1-${MAX_NAME_LENGTH} characters)`)
    return
  }
  addHardwareProduct(name)
    .then(function({items, added}) {
      apiutil.respond(res, added ? 201 : 200, added ? 'Created (hardware product)' :
        'Unchanged (hardware product already exists)', {items})
    })
    .catch(function(err) {
      apiutil.internalError(res, 'Failed to add hardware product: ', err.stack)
    })
}

function renameHardwareProductHandler(
  req: ApiRequest<{from?: unknown, to?: unknown}>
, res: Response
) {
  const from = normalizeName(req.body?.from)
  const to = normalizeName(req.body?.to)
  if (!from || !to || to.length > MAX_NAME_LENGTH) {
    apiutil.respond(res, 400, `Bad Request (name must be 1-${MAX_NAME_LENGTH} characters)`)
    return
  }
  renameHardwareProduct(from, to)
    .then(function({items, error}) {
      if (error === 'NotFound') {
        apiutil.respond(res, 404, 'Not Found (hardware product)')
      }
      else if (error === 'Exists') {
        apiutil.respond(res, 403, 'Forbidden (hardware product already exists)')
      }
      else {
        apiutil.respond(res, 200, 'Updated (hardware product)', {items})
      }
    })
    .catch(function(err) {
      apiutil.internalError(res, 'Failed to rename hardware product: ', err.stack)
    })
}

function deleteHardwareProductHandler(req: ApiRequest<{name?: unknown}>, res: Response) {
  const name = normalizeName(req.body?.name)
  deleteHardwareProduct(name)
    .then(function({items, error, inUse}) {
      if (error === 'NotFound') {
        apiutil.respond(res, 404, 'Not Found (hardware product)')
      }
      else if (error === 'InUse') {
        apiutil.respond(res, 403, `Forbidden (${inUse} devices are still labeled with it)`)
      }
      else {
        apiutil.respond(res, 200, 'Deleted (hardware product)', {items})
      }
    })
    .catch(function(err) {
      apiutil.internalError(res, 'Failed to delete hardware product: ', err.stack)
    })
}

export {
  getHardwareProducts
, deleteHardwareProductHandler as deleteHardwareProduct
, addHardwareProductHandler as addHardwareProduct
, renameHardwareProductHandler as renameHardwareProduct
}
