import { Router } from "express"

import { requireAuth, requireRole } from "../../common/middleware/auth"
import {
  getAdminPlatformContent,
  postAdminPlatformContentRollback,
  putAdminPlatformContent,
} from "./platform-content.controller"

export const adminPlatformContentRouter = Router()

adminPlatformContentRouter.use(requireAuth, requireRole("admin"))
adminPlatformContentRouter.get("/platform-content", getAdminPlatformContent)
adminPlatformContentRouter.put("/platform-content", putAdminPlatformContent)
adminPlatformContentRouter.post("/platform-content/rollback", postAdminPlatformContentRollback)
