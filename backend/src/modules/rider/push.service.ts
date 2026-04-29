import { logger } from "../../config/logger"
import { RiderModel } from "../auth/auth.model"

type RiderPushPayload = {
  title: string
  body: string
  data?: Record<string, unknown>
}

type ExpoPushMessage = {
  to: string
  sound: "default"
  title: string
  body: string
  data?: Record<string, unknown>
}

function isExpoPushToken(token: string) {
  return /^ExponentPushToken\[[^\]]+\]$/.test(token) || /^ExpoPushToken\[[^\]]+\]$/.test(token)
}

export async function sendPushToRider(params: {
  riderId: string
  payload: RiderPushPayload
}) {
  const rider = await RiderModel.findById(params.riderId).select("pushTokens")

  if (!rider?.pushTokens?.length) {
    logger.info({ riderId: params.riderId }, "Push skipped: no rider push tokens")
    return { sent: 0, disabled: 0 }
  }

  const activeTokens = rider.pushTokens.filter(
    (token) => !token.disabledAt && isExpoPushToken(token.expoPushToken)
  )

  if (!activeTokens.length) {
    logger.info({ riderId: params.riderId }, "Push skipped: no active rider Expo push tokens")
    return { sent: 0, disabled: 0 }
  }

  const messages: ExpoPushMessage[] = activeTokens.map((token) => ({
    to: token.expoPushToken,
    sound: "default",
    title: params.payload.title,
    body: params.payload.body,
    data: params.payload.data
  }))

  const response = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: JSON.stringify(messages)
  })

  if (!response.ok) {
    logger.error(
      {
        riderId: params.riderId,
        status: response.status
      },
      "Expo rider push send failed"
    )
    return { sent: 0, disabled: 0 }
  }

  const payload = (await response.json()) as {
    data?: Array<{
      status?: string
      details?: {
        error?: string
      }
    }>
  }

  const invalidIndexes: number[] = []
  let sent = 0

  payload.data?.forEach((entry, index) => {
    if (entry.status === "ok") {
      sent += 1
      return
    }

    if (entry.details?.error === "DeviceNotRegistered") {
      invalidIndexes.push(index)
    }
  })

  if (invalidIndexes.length) {
    const invalidTokenIds = invalidIndexes
      .map((index) => activeTokens[index]?._id)
      .filter(Boolean)

    if (invalidTokenIds.length) {
      await RiderModel.updateOne(
        { _id: params.riderId },
        {
          $set: {
            "pushTokens.$[token].disabledAt": new Date()
          }
        },
        {
          arrayFilters: [
            {
              "token._id": { $in: invalidTokenIds }
            }
          ]
        }
      )
    }
  }

  logger.info(
    {
      riderId: params.riderId,
      sent,
      disabled: invalidIndexes.length
    },
    "Expo rider push processed"
  )

  return { sent, disabled: invalidIndexes.length }
}
