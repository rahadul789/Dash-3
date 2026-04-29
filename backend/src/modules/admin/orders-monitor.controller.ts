import type { Request, Response } from "express"
import { z } from "zod"

import { asyncHandler } from "../../common/utils/async-handler"
import { sendSuccess } from "../../common/utils/api-response"
import {
  assignAdminRiderToOrder,
  getAdminDispatchSettings,
  getAdminOrderMonitorDetails,
  listAdminOrdersMonitor,
  listAdminRidersForAssignment,
  runAutoDispatchForReadyOrders,
  updateAdminDispatchSettings
} from "./orders-monitor.service"

const ordersMonitorQuerySchema = z.object({
  scope: z.enum(["all", "live", "stale"]).optional()
})

const assignRiderSchema = z.object({
  riderId: z.string().min(1)
})

const dispatchSettingsSchema = z.object({
  autoAssignmentEnabled: z.boolean(),
  autoReassignTimedOutOrders: z.boolean(),
  algorithm: z.enum(["nearest_eligible_balanced", "least_loaded_first"]),
  ownerAcceptanceTimeoutMinutes: z.number().int().min(1).max(180),
  maxActiveOrdersPerRider: z.number().int().min(1).max(20),
  staleLocationCutoffMinutes: z.number().int().min(1).max(180),
  assignmentTimeoutMinutes: z.number().int().min(1).max(180),
  retryCooldownMinutes: z.number().int().min(1).max(60),
  surgeReadyOrderThreshold: z.number().int().min(1).max(100),
  surgeUnassignedOrderThreshold: z.number().int().min(1).max(100)
})

export const getAdminOrdersMonitor = asyncHandler(async (req: Request, res: Response) => {
  const query = ordersMonitorQuerySchema.parse(req.query)
  const data = await listAdminOrdersMonitor({
    scope: query.scope
  })

  return sendSuccess(res, { data })
})

export const getAdminOrderMonitor = asyncHandler(async (req: Request, res: Response) => {
  const data = await getAdminOrderMonitorDetails(String(req.params.orderId ?? ""))

  return sendSuccess(res, { data })
})

export const getAdminRidersAssignmentOptions = asyncHandler(async (_req: Request, res: Response) => {
  const data = await listAdminRidersForAssignment()

  return sendSuccess(res, { data })
})

export const getAdminDispatchConfig = asyncHandler(async (_req: Request, res: Response) => {
  const data = await getAdminDispatchSettings()

  return sendSuccess(res, { data })
})

export const patchAdminDispatchConfig = asyncHandler(async (req: Request, res: Response) => {
  const payload = dispatchSettingsSchema.parse(req.body)
  const data = await updateAdminDispatchSettings({
    adminId: req.user?.id ?? "",
    settings: payload
  })

  return sendSuccess(res, {
    message: "Dispatch settings updated successfully",
    data
  })
})

export const postAdminRunAutoDispatch = asyncHandler(async (_req: Request, res: Response) => {
  const data = await runAutoDispatchForReadyOrders()

  return sendSuccess(res, {
    message: "Auto dispatch run completed",
    data
  })
})

export const postAdminOrderAssignRider = asyncHandler(async (req: Request, res: Response) => {
  const payload = assignRiderSchema.parse(req.body)
  const data = await assignAdminRiderToOrder({
    orderId: String(req.params.orderId ?? ""),
    riderId: payload.riderId
  })

  return sendSuccess(res, {
    message: "Rider assigned successfully",
    data
  })
})
