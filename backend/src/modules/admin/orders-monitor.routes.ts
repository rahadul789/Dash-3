import { Router } from "express"

import { requireAuth, requireRole } from "../../common/middleware/auth"
import {
  getAdminDispatchConfig,
  getAdminOrderMonitor,
  getAdminOrdersMonitor,
  getAdminRidersAssignmentOptions,
  patchAdminDispatchConfig,
  postAdminRunAutoDispatch,
  postAdminOrderAssignRider
} from "./orders-monitor.controller"

export const adminOrdersMonitorRouter = Router()

adminOrdersMonitorRouter.use(requireAuth, requireRole("admin"))
adminOrdersMonitorRouter.get("/orders-monitor", getAdminOrdersMonitor)
adminOrdersMonitorRouter.get("/riders-assignment-options", getAdminRidersAssignmentOptions)
adminOrdersMonitorRouter.get("/dispatch-settings", getAdminDispatchConfig)
adminOrdersMonitorRouter.patch("/dispatch-settings", patchAdminDispatchConfig)
adminOrdersMonitorRouter.post("/dispatch/run", postAdminRunAutoDispatch)
adminOrdersMonitorRouter.get("/orders/:orderId", getAdminOrderMonitor)
adminOrdersMonitorRouter.post("/orders/:orderId/assign-rider", postAdminOrderAssignRider)
