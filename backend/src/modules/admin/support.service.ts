import { StatusCodes } from "http-status-codes"

import { AppError } from "../../common/utils/app-error"
import { emitSocketEvent, hasActiveSocketChannel } from "../../config/socket"
import { AdminModel } from "./admin.model"
import { SupportCaseModel } from "../owner/experience.model"
import { createOwnerNotification } from "../owner/operational.service"
import { createCustomerNotification, sendPushToCustomer } from "../customer/push.service"

export async function listSupportCases(status?: "open" | "in_progress" | "resolved" | "closed") {
  const query: Record<string, unknown> = {}
  if (status) {
    query.status = status
  }
  return SupportCaseModel.find(query).sort({ createdAt: -1 })
}

export async function replySupportCase(params: {
  supportCaseId: string
  adminId: string
  message: string
  status?: "open" | "in_progress" | "resolved" | "closed"
}) {
  const supportCase = await SupportCaseModel.findById(params.supportCaseId)

  if (!supportCase) {
    throw new AppError(StatusCodes.NOT_FOUND, "SUPPORT_CASE_NOT_FOUND", "Support case not found")
  }

  const admin = await AdminModel.findById(params.adminId)
  const adminName = admin?.fullName ?? "Support Team"
  const replyMessage = params.message.trim()
  const currentReplies =
    (supportCase.get("replies") as unknown as Array<Record<string, unknown>> | undefined) ?? []
  supportCase.set("replies", [
    ...currentReplies,
    {
      message: replyMessage,
      senderType: "admin",
      senderId: params.adminId,
      senderName: adminName,
      attachments: [],
      createdAt: new Date()
    }
  ])

  if (params.status) {
    supportCase.status = params.status
  }

  if (!supportCase.assignedAdminId) {
    supportCase.assignedAdminId = params.adminId
  }

  await supportCase.save()

  if (supportCase.source === "owner" && supportCase.ownerId && supportCase.restaurantId) {
    await createOwnerNotification({
      ownerId: supportCase.ownerId.toString(),
      restaurantId: supportCase.restaurantId.toString(),
      type: "support",
      eventType: "support.updated",
      entityType: "support_case",
      entityId: supportCase.id,
      title: "Support reply received",
      description: replyMessage.slice(0, 140),
      actionPath: `/support?caseId=${supportCase.id}`
    })
  }

  if (supportCase.source === "customer" && supportCase.customerId) {
    const supportCaseData = supportCase.toObject() as unknown as {
      _id?: { toString?: () => string } | string
      status?: string
      subject?: string
      createdAt?: string | Date
      updatedAt?: string | Date
      message?: string
      customerSnapshot?: { fullName?: string }
      attachments?: Array<Record<string, unknown>>
      replies?: Array<Record<string, unknown>>
    }
    const supportCaseId =
      typeof supportCaseData._id === "string"
        ? supportCaseData._id
        : supportCaseData._id?.toString?.() ?? supportCase.id

    const mappedSupportCase = {
      id: supportCaseId,
      status: supportCaseData.status ?? supportCase.status,
      subject: supportCaseData.subject ?? supportCase.subject,
      createdAt: new Date(supportCaseData.createdAt ?? supportCase.createdAt).toISOString(),
      updatedAt: new Date(supportCaseData.updatedAt ?? supportCase.updatedAt).toISOString(),
      messages: [
        {
          id: `${supportCaseId}-root`,
          senderType: "customer",
          senderName: supportCaseData.customerSnapshot?.fullName || "You",
          message: supportCaseData.message ?? supportCase.message,
          createdAt: new Date(supportCaseData.createdAt ?? supportCase.createdAt).toISOString(),
          attachments: (supportCaseData.attachments ?? []).map((attachment) => ({
            url: String(attachment.url ?? ""),
            publicId: String(attachment.publicId ?? ""),
            fileName: String(attachment.fileName ?? ""),
            fileType: String(attachment.fileType ?? "")
          }))
        },
        ...(supportCaseData.replies ?? []).map((reply, index) => ({
          id: `${supportCaseId}-reply-${index}`,
          senderType: reply.senderType === "customer" ? "customer" : "admin",
          senderName: String(reply.senderName ?? ""),
          message: String(reply.message ?? ""),
          createdAt: new Date(
            typeof reply.createdAt === "string" || reply.createdAt instanceof Date
              ? reply.createdAt
              : Date.now()
          ).toISOString(),
          attachments: ((reply.attachments as Array<Record<string, unknown>> | undefined) ?? []).map(
            (attachment) => ({
              url: String(attachment.url ?? ""),
              publicId: String(attachment.publicId ?? ""),
              fileName: String(attachment.fileName ?? ""),
              fileType: String(attachment.fileType ?? "")
            })
          )
        }))
      ]
    }

    const customerChannel = `customer:${supportCase.customerId.toString()}`
    const supportReplyPayload = {
      title: "Support replied",
      body: replyMessage.slice(0, 140),
      data: {
        type: "support_reply",
        path: `/support-chat?caseId=${supportCase.id}`
      }
    }

    emitSocketEvent(customerChannel, "customer.support.updated", mappedSupportCase)

    if (hasActiveSocketChannel(customerChannel)) {
      await createCustomerNotification({
        customerId: supportCase.customerId.toString(),
        payload: supportReplyPayload
      })
    } else {
      await sendPushToCustomer({
        customerId: supportCase.customerId.toString(),
        payload: supportReplyPayload
      })
    }
  }

  return supportCase
}
