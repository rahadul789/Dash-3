import type { Request, Response } from "express"
import { z } from "zod"

import { asyncHandler } from "../../common/utils/async-handler"
import { sendSuccess } from "../../common/utils/api-response"
import {
  getAdminEditablePlatformContent,
  rollbackPlatformContent,
  updatePlatformContent,
} from "../public/content.service"

const rollbackSchema = z.object({
  updatedAt: z.string().trim().min(1),
})

export const getAdminPlatformContent = asyncHandler(async (_req: Request, res: Response) => {
  const data = await getAdminEditablePlatformContent()
  return sendSuccess(res, { data })
})

export const putAdminPlatformContent = asyncHandler(async (req: Request, res: Response) => {
  const data = await updatePlatformContent({
    adminId: req.user?.id ?? "",
    content: req.body,
  })

  return sendSuccess(res, {
    message: "Platform content updated successfully",
    data,
  })
})

export const postAdminPlatformContentRollback = asyncHandler(
  async (req: Request, res: Response) => {
    const payload = rollbackSchema.parse(req.body)
    const data = await rollbackPlatformContent({
      adminId: req.user?.id ?? "",
      updatedAt: payload.updatedAt,
    })

    return sendSuccess(res, {
      message: "Platform content rolled back successfully",
      data,
    })
  }
)
