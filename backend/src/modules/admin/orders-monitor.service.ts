import { StatusCodes } from "http-status-codes"

import { AppError } from "../../common/utils/app-error"
import { decorateTrackingSnapshot } from "../../common/utils/tracking-freshness"
import { RiderModel, RestaurantModel } from "../auth/auth.model"
import { OrderModel } from "../owner/operational.model"
import { emitSocketEvent } from "../../config/socket"
import { sendPushToRider } from "../rider/push.service"
import { getPlatformContent, updatePlatformContent } from "../public/content.service"
import { DispatchDecisionLogModel } from "./dispatch-log.model"

type DispatchAlgorithm = "nearest_eligible_balanced" | "least_loaded_first"

type DispatchSettings = {
  autoAssignmentEnabled: boolean
  autoReassignTimedOutOrders: boolean
  algorithm: DispatchAlgorithm
  ownerAcceptanceTimeoutMinutes: number
  maxActiveOrdersPerRider: number
  staleLocationCutoffMinutes: number
  assignmentTimeoutMinutes: number
  retryCooldownMinutes: number
  surgeReadyOrderThreshold: number
  surgeUnassignedOrderThreshold: number
}

type RiderAssignmentCandidate = {
  id: string
  fullName: string
  phone: string
  vehicleType: string
  isAvailableForAssignments: boolean
  activeOrders: number
  hasActiveTracking: boolean
  distanceKm: number | null
  hasFreshLocation: boolean
}

type DispatchDecisionLogEntry = {
  id: string
  orderId: string
  orderNumber: string
  restaurantName: string
  algorithm: DispatchAlgorithm
  assignmentSource: "manual_admin" | "auto_dispatch"
  outcome: "assigned" | "reassigned" | "no_match" | "skipped"
  selectedRiderName: string
  reason: string
  candidateCount: number
  candidates: Array<{
    riderId: string
    riderName: string
    activeOrders: number
    hasActiveTracking: boolean
    hasFreshLocation: boolean
    distanceKm: number | null
  }>
  createdAt: string | null
}

const DEFAULT_DISPATCH_SETTINGS: DispatchSettings = {
  autoAssignmentEnabled: true,
  autoReassignTimedOutOrders: true,
  algorithm: "nearest_eligible_balanced",
  ownerAcceptanceTimeoutMinutes: 5,
  maxActiveOrdersPerRider: 3,
  staleLocationCutoffMinutes: 20,
  assignmentTimeoutMinutes: 8,
  retryCooldownMinutes: 3,
  surgeReadyOrderThreshold: 4,
  surgeUnassignedOrderThreshold: 2
}

function toRadians(value: number) {
  return (value * Math.PI) / 180
}

function haversineDistanceKm(
  latitudeA: number,
  longitudeA: number,
  latitudeB: number,
  longitudeB: number
) {
  const earthRadiusKm = 6371
  const deltaLat = toRadians(latitudeB - latitudeA)
  const deltaLng = toRadians(longitudeB - longitudeA)
  const a =
    Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) +
    Math.cos(toRadians(latitudeA)) *
      Math.cos(toRadians(latitudeB)) *
      Math.sin(deltaLng / 2) *
      Math.sin(deltaLng / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))

  return earthRadiusKm * c
}

function getDispatchSettingsFromContent(content: Awaited<ReturnType<typeof getPlatformContent>>): DispatchSettings {
  const dispatch = content.operations?.dispatch ?? {}

  return {
    autoAssignmentEnabled:
      typeof dispatch.autoAssignmentEnabled === "boolean"
        ? dispatch.autoAssignmentEnabled
        : DEFAULT_DISPATCH_SETTINGS.autoAssignmentEnabled,
    autoReassignTimedOutOrders:
      typeof dispatch.autoReassignTimedOutOrders === "boolean"
        ? dispatch.autoReassignTimedOutOrders
        : DEFAULT_DISPATCH_SETTINGS.autoReassignTimedOutOrders,
    algorithm:
      dispatch.algorithm === "least_loaded_first"
        ? "least_loaded_first"
        : DEFAULT_DISPATCH_SETTINGS.algorithm,
    ownerAcceptanceTimeoutMinutes:
      typeof dispatch.ownerAcceptanceTimeoutMinutes === "number"
        ? dispatch.ownerAcceptanceTimeoutMinutes
        : DEFAULT_DISPATCH_SETTINGS.ownerAcceptanceTimeoutMinutes,
    maxActiveOrdersPerRider:
      typeof dispatch.maxActiveOrdersPerRider === "number"
        ? dispatch.maxActiveOrdersPerRider
        : DEFAULT_DISPATCH_SETTINGS.maxActiveOrdersPerRider,
    staleLocationCutoffMinutes:
      typeof dispatch.staleLocationCutoffMinutes === "number"
        ? dispatch.staleLocationCutoffMinutes
        : DEFAULT_DISPATCH_SETTINGS.staleLocationCutoffMinutes,
    assignmentTimeoutMinutes:
      typeof dispatch.assignmentTimeoutMinutes === "number"
        ? dispatch.assignmentTimeoutMinutes
        : DEFAULT_DISPATCH_SETTINGS.assignmentTimeoutMinutes,
    retryCooldownMinutes:
      typeof dispatch.retryCooldownMinutes === "number"
        ? dispatch.retryCooldownMinutes
        : DEFAULT_DISPATCH_SETTINGS.retryCooldownMinutes,
    surgeReadyOrderThreshold:
      typeof dispatch.surgeReadyOrderThreshold === "number"
        ? dispatch.surgeReadyOrderThreshold
        : DEFAULT_DISPATCH_SETTINGS.surgeReadyOrderThreshold,
    surgeUnassignedOrderThreshold:
      typeof dispatch.surgeUnassignedOrderThreshold === "number"
        ? dispatch.surgeUnassignedOrderThreshold
        : DEFAULT_DISPATCH_SETTINGS.surgeUnassignedOrderThreshold
  }
}

function getLocationAgeMinutes(updatedAt?: Date | string | null) {
  if (!updatedAt) return Number.POSITIVE_INFINITY
  const timestamp = new Date(updatedAt).getTime()
  if (Number.isNaN(timestamp)) return Number.POSITIVE_INFINITY
  return Math.max(0, (Date.now() - timestamp) / (1000 * 60))
}

async function listDispatchEligibleRiders(params: {
  restaurant: Record<string, any> | null
  settings: DispatchSettings
  excludeRiderIds?: string[]
}) {
  const riders = await RiderModel.find({
    status: "active",
    isAvailableForAssignments: true
  })
    .sort({ createdAt: -1 })
    .lean()

  const riderIds = riders.map((rider) => rider._id.toString())
  const activeCounts = riderIds.length
    ? await OrderModel.aggregate<{ _id: string; activeOrders: number; liveTrips: number }>([
        {
          $match: {
            riderId: { $in: riderIds },
            status: { $in: ["ReadyForPickup", "PickedUp"] }
          }
        },
        {
          $group: {
            _id: "$riderId",
            activeOrders: { $sum: 1 },
            liveTrips: {
              $sum: {
                $cond: [{ $eq: ["$status", "PickedUp"] }, 1, 0]
              }
            }
          }
        }
      ])
    : []

  const countMap = new Map(activeCounts.map((entry) => [entry._id, entry]))

  return riders
    .map((rider) => {
    const riderId = rider._id.toString()
    const countEntry = countMap.get(riderId)
    const latitude = rider.lastKnownLocation?.latitude
    const longitude = rider.lastKnownLocation?.longitude
    const hasCoordinates = typeof latitude === "number" && typeof longitude === "number"
    const hasRestaurantCoordinates =
      typeof params.restaurant?.location?.latitude === "number" &&
      typeof params.restaurant?.location?.longitude === "number"
    const distanceKm =
      hasCoordinates && hasRestaurantCoordinates
        ? haversineDistanceKm(
            latitude,
            longitude,
            params.restaurant!.location.latitude,
            params.restaurant!.location.longitude
          )
        : null
    const locationAgeMinutes = getLocationAgeMinutes(rider.lastKnownLocation?.updatedAt)

      return {
      id: riderId,
      fullName: rider.fullName,
      phone: rider.phone,
      vehicleType: rider.vehicleType ?? "cycle",
      isAvailableForAssignments: rider.isAvailableForAssignments ?? true,
      activeOrders: countEntry?.activeOrders ?? 0,
      hasActiveTracking: Boolean(rider.activeTrackingOrderId),
      distanceKm,
      hasFreshLocation: locationAgeMinutes <= params.settings.staleLocationCutoffMinutes
      } satisfies RiderAssignmentCandidate
    })
    .filter((candidate) => !(params.excludeRiderIds ?? []).includes(candidate.id))
}

function pickBestRiderForOrder(params: {
  candidates: RiderAssignmentCandidate[]
  settings: DispatchSettings
}) {
  const { candidates, settings } = params
  if (!candidates.length) return null
  if (candidates.length === 1) return candidates[0]

  const baseline = candidates.filter(
    (candidate) => candidate.activeOrders < settings.maxActiveOrdersPerRider
  )
  const withinCapacity = baseline.length ? baseline : candidates
  const withFreshLocation = withinCapacity.filter((candidate) => candidate.hasFreshLocation)
  const filteredCandidates = withFreshLocation.length ? withFreshLocation : withinCapacity

  const ranked = [...filteredCandidates].sort((left, right) => {
    if (settings.algorithm === "least_loaded_first") {
      if (left.activeOrders !== right.activeOrders) {
        return left.activeOrders - right.activeOrders
      }
      if (Number(left.hasActiveTracking) !== Number(right.hasActiveTracking)) {
        return Number(left.hasActiveTracking) - Number(right.hasActiveTracking)
      }
      if (Number(left.hasFreshLocation) !== Number(right.hasFreshLocation)) {
        return Number(right.hasFreshLocation) - Number(left.hasFreshLocation)
      }
      return (left.distanceKm ?? Number.POSITIVE_INFINITY) - (right.distanceKm ?? Number.POSITIVE_INFINITY)
    }

    const leftScore =
      left.activeOrders * 100 +
      (left.hasActiveTracking ? 40 : 0) +
      (left.hasFreshLocation ? 0 : 50) +
      (left.distanceKm ?? 10) * 12
    const rightScore =
      right.activeOrders * 100 +
      (right.hasActiveTracking ? 40 : 0) +
      (right.hasFreshLocation ? 0 : 50) +
      (right.distanceKm ?? 10) * 12

    if (leftScore !== rightScore) return leftScore - rightScore
    return left.fullName.localeCompare(right.fullName)
  })

  return ranked[0] ?? null
}

function getDispatchMeta(order: Record<string, any>) {
  const meta = (order.dispatchMeta ?? {}) as Record<string, any>
  return {
    assignedAt: meta.assignedAt ? new Date(meta.assignedAt) : null,
    acknowledgedAt: meta.acknowledgedAt ? new Date(meta.acknowledgedAt) : null,
    lastDispatchAttemptAt: meta.lastDispatchAttemptAt ? new Date(meta.lastDispatchAttemptAt) : null,
    lastAssignedRiderId:
      typeof meta.lastAssignedRiderId === "string" ? meta.lastAssignedRiderId : ""
  }
}

function getReadyForPickupAt(order: Record<string, any>) {
  if (order.timestamps?.ReadyForPickup) {
    return new Date(order.timestamps.ReadyForPickup)
  }

  return order.createdAt ? new Date(order.createdAt) : null
}

function isAssignmentTimedOut(order: Record<string, any>, settings: DispatchSettings) {
  const dispatchMeta = getDispatchMeta(order)
  const assignedAt = dispatchMeta.assignedAt ?? getReadyForPickupAt(order)
  if (!assignedAt) return false

  return Date.now() - assignedAt.getTime() >= settings.assignmentTimeoutMinutes * 60 * 1000
}

function isRetryCoolingDown(order: Record<string, any>, settings: DispatchSettings) {
  const dispatchMeta = getDispatchMeta(order)
  if (!dispatchMeta.lastDispatchAttemptAt) return false

  return (
    Date.now() - dispatchMeta.lastDispatchAttemptAt.getTime() <
    settings.retryCooldownMinutes * 60 * 1000
  )
}

function getAssignmentAcknowledgementState(order: Record<string, any>, settings: DispatchSettings) {
  if (order.status !== "ReadyForPickup") return "not_applicable" as const
  if (!order.riderId) return "not_assigned" as const

  const dispatchMeta = getDispatchMeta(order)
  if (dispatchMeta.acknowledgedAt) return "acknowledged" as const

  const assignedAt = dispatchMeta.assignedAt ?? getReadyForPickupAt(order)
  if (!assignedAt) return "awaiting" as const

  const ageMs = Date.now() - assignedAt.getTime()
  if (ageMs >= settings.assignmentTimeoutMinutes * 60 * 1000) {
    return "timed_out" as const
  }

  return "awaiting" as const
}

function getOwnerAcceptanceState(order: Record<string, any>, settings: DispatchSettings) {
  if (order.status !== "New") return "not_applicable" as const
  const createdAt = order.createdAt ? new Date(order.createdAt) : null
  if (!createdAt) return "awaiting" as const

  const ageMs = Date.now() - createdAt.getTime()
  if (ageMs >= settings.ownerAcceptanceTimeoutMinutes * 60 * 1000) {
    return "timed_out" as const
  }

  return "awaiting" as const
}

async function createDispatchDecisionLog(params: {
  orderId: string
  orderNumber: string
  restaurantId?: string
  restaurantName?: string
  algorithm: DispatchAlgorithm
  assignmentSource: "manual_admin" | "auto_dispatch"
  outcome: "assigned" | "reassigned" | "no_match" | "skipped"
  selectedRiderId?: string
  selectedRiderName?: string
  reason: string
  candidates: RiderAssignmentCandidate[]
}) {
  await DispatchDecisionLogModel.create({
    orderId: params.orderId,
    orderNumber: params.orderNumber,
    restaurantId: params.restaurantId ?? "",
    restaurantName: params.restaurantName ?? "",
    algorithm: params.algorithm,
    assignmentSource: params.assignmentSource,
    outcome: params.outcome,
    selectedRiderId: params.selectedRiderId ?? "",
    selectedRiderName: params.selectedRiderName ?? "",
    reason: params.reason,
    candidateCount: params.candidates.length,
    candidates: params.candidates.slice(0, 6).map((candidate) => ({
      riderId: candidate.id,
      riderName: candidate.fullName,
      activeOrders: candidate.activeOrders,
      hasActiveTracking: candidate.hasActiveTracking,
      hasFreshLocation: candidate.hasFreshLocation,
      distanceKm: candidate.distanceKm
    }))
  })
}

async function listRecentDispatchDecisionLogs(limit = 12): Promise<DispatchDecisionLogEntry[]> {
  const logs = await DispatchDecisionLogModel.find()
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean()

  return logs.map((log) => ({
    id: String(log._id ?? ""),
    orderId: log.orderId ?? "",
    orderNumber: log.orderNumber ?? "",
    restaurantName: log.restaurantName ?? "",
    algorithm: (log.algorithm as DispatchAlgorithm) ?? "nearest_eligible_balanced",
    assignmentSource: (log.assignmentSource as "manual_admin" | "auto_dispatch") ?? "auto_dispatch",
    outcome: (log.outcome as "assigned" | "reassigned" | "no_match" | "skipped") ?? "skipped",
    selectedRiderName: log.selectedRiderName ?? "",
    reason: log.reason ?? "",
    candidateCount: log.candidateCount ?? 0,
    candidates: Array.isArray(log.candidates)
      ? log.candidates.map((candidate: Record<string, any>) => ({
          riderId: candidate.riderId ?? "",
          riderName: candidate.riderName ?? "",
          activeOrders: candidate.activeOrders ?? 0,
          hasActiveTracking: Boolean(candidate.hasActiveTracking),
          hasFreshLocation: Boolean(candidate.hasFreshLocation),
          distanceKm: typeof candidate.distanceKm === "number" ? candidate.distanceKm : null
        }))
      : [],
    createdAt: log.createdAt ? new Date(log.createdAt).toISOString() : null
  }))
}

async function assignOrderToRider(params: {
  order: any
  riderId: string
  assignmentSource: "manual_admin" | "auto_dispatch"
  algorithm?: DispatchAlgorithm
  candidateSnapshot?: RiderAssignmentCandidate[]
}) {
  const rider = await RiderModel.findById(params.riderId)

  if (!rider) {
    throw new AppError(StatusCodes.NOT_FOUND, "RIDER_NOT_FOUND", "Rider not found")
  }

  if (rider.status !== "active") {
    throw new AppError(
      StatusCodes.BAD_REQUEST,
      "RIDER_ACCOUNT_UNAVAILABLE",
      "This rider account is not active"
    )
  }

  if (!rider.isAvailableForAssignments) {
    throw new AppError(
      StatusCodes.BAD_REQUEST,
      "RIDER_NOT_AVAILABLE",
      "This rider is currently unavailable for new assignments"
    )
  }

  const order = params.order
  if (!order) {
    throw new AppError(StatusCodes.NOT_FOUND, "ORDER_NOT_FOUND", "Order not found")
  }

  if (order.status !== "ReadyForPickup") {
    throw new AppError(
      StatusCodes.BAD_REQUEST,
      "ORDER_NOT_ASSIGNABLE",
      "Only ready-for-pickup orders can be assigned to a rider"
    )
  }

  const previousRiderId = typeof order.riderId === "string" ? order.riderId : ""
  order.riderId = rider.id
  order.riderSnapshot = {
    ...(order.riderSnapshot ?? {}),
    name: rider.fullName,
    phone: rider.phone,
    vehicleType: rider.vehicleType
  }
  order.set("dispatchMeta", {
    ...(order.get("dispatchMeta") ?? {}),
    assignedAt: new Date(),
    acknowledgedAt: null,
    lastDispatchAttemptAt: new Date(),
    lastAssignedRiderId: rider.id,
    lastAssignedRiderName: rider.fullName,
    lastAssignmentSource: params.assignmentSource,
    lastDispatchAlgorithm: params.algorithm ?? "nearest_eligible_balanced",
    reassignmentCount:
      ((order.get("dispatchMeta") as Record<string, any> | null)?.reassignmentCount ?? 0) +
      (previousRiderId && previousRiderId !== rider.id ? 1 : 0)
  })
  order.history.push({
    status: order.status,
    actor: params.assignmentSource === "auto_dispatch" ? "system" : "admin",
    note:
      params.assignmentSource === "auto_dispatch"
        ? `Auto-assigned to ${rider.fullName}`
        : `Assigned to ${rider.fullName} by admin`,
    createdAt: new Date()
  } as any)
  await order.save()

  if (previousRiderId && previousRiderId !== rider.id) {
    emitSocketEvent(`rider:${previousRiderId}`, "rider.assignment.updated", {
      orderId: order.id,
      orderNumber: order.orderNumber,
      message: `Order ${order.orderNumber} has been reassigned to another rider.`,
      assignmentAction: "unassigned"
    })
    emitSocketEvent(`rider:${previousRiderId}`, "rider.order.updated", order.toObject())
    await sendPushToRider({
      riderId: previousRiderId,
      payload: {
        title: "Assignment updated",
        body: `Order ${order.orderNumber} has been reassigned to another rider.`,
        data: {
          type: "rider_assignment",
          orderId: order.id,
          path: "/(app)/available"
        }
      }
    })
  }

  emitSocketEvent(`rider:${rider.id}`, "rider.assignment.updated", {
    orderId: order.id,
    orderNumber: order.orderNumber,
    message:
      previousRiderId && previousRiderId !== rider.id
        ? `Order ${order.orderNumber} has been reassigned to you.`
        : `Order ${order.orderNumber} has been assigned to you.`,
    assignmentAction: previousRiderId && previousRiderId !== rider.id ? "reassigned" : "assigned"
  })
  emitSocketEvent(`rider:${rider.id}`, "rider.order.updated", order.toObject())
  emitSocketEvent(`customer:${order.customerId}`, "customer.order.updated", order.toObject())
  emitSocketEvent("admin:ops", "admin.live-map.updated", {
    type: "rider.assignment",
    orderId: order.id,
    riderId: rider.id,
    assignmentSource: params.assignmentSource
  })

  await sendPushToRider({
    riderId: rider.id,
    payload: {
      title:
        params.assignmentSource === "auto_dispatch"
          ? "Auto-assigned delivery"
          : previousRiderId && previousRiderId !== rider.id
            ? "Order reassigned"
            : "New delivery assignment",
      body: `Order ${order.orderNumber} is ready for pickup.`,
      data: {
        type: "rider_assignment",
        orderId: order.id,
        path: "/(app)/available"
      }
    }
  })

  await createDispatchDecisionLog({
    orderId: order.id,
    orderNumber: order.orderNumber,
    restaurantId: String(order.restaurantId ?? ""),
    restaurantName: "",
    algorithm: params.algorithm ?? "nearest_eligible_balanced",
    assignmentSource: params.assignmentSource,
    outcome: previousRiderId && previousRiderId !== rider.id ? "reassigned" : "assigned",
    selectedRiderId: rider.id,
    selectedRiderName: rider.fullName,
    reason:
      params.assignmentSource === "auto_dispatch"
        ? "Best eligible rider selected by dispatch rules."
        : "Admin manually assigned this rider.",
    candidates: params.candidateSnapshot ?? []
  })

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    riderId: rider.id,
    riderName: rider.fullName,
    assignmentSource: params.assignmentSource
  }
}

export async function getAdminDispatchSettings() {
  const content = await getPlatformContent()
  const settings = getDispatchSettingsFromContent(content)
  const readyOrders = await OrderModel.countDocuments({ status: "ReadyForPickup" })
  const unassignedReadyOrders = await OrderModel.countDocuments({
    status: "ReadyForPickup",
    $or: [{ riderId: "" }, { riderId: { $exists: false } }]
  })
  const onlineRiders = await RiderModel.countDocuments({
    status: "active",
    isAvailableForAssignments: true
  })

  const surgeActive =
    readyOrders >= settings.surgeReadyOrderThreshold ||
    unassignedReadyOrders >= settings.surgeUnassignedOrderThreshold

  return {
    ...settings,
    metrics: {
      onlineRiders,
      readyOrders,
      unassignedReadyOrders,
      surgeActive,
      surgeMessage: surgeActive
        ? `Dispatch pressure is high: ${readyOrders} ready orders and ${unassignedReadyOrders} waiting for assignment.`
        : ""
    },
    recentLogs: await listRecentDispatchDecisionLogs()
  }
}

export async function updateAdminDispatchSettings(params: {
  adminId: string
  settings: DispatchSettings
}) {
  const content = await getPlatformContent()
  const nextContent = {
    ...content,
    operations: {
      ...content.operations,
      dispatch: {
        autoAssignmentEnabled: params.settings.autoAssignmentEnabled,
        autoReassignTimedOutOrders: params.settings.autoReassignTimedOutOrders,
        algorithm: params.settings.algorithm,
        ownerAcceptanceTimeoutMinutes: params.settings.ownerAcceptanceTimeoutMinutes,
        maxActiveOrdersPerRider: params.settings.maxActiveOrdersPerRider,
        staleLocationCutoffMinutes: params.settings.staleLocationCutoffMinutes,
        assignmentTimeoutMinutes: params.settings.assignmentTimeoutMinutes,
        retryCooldownMinutes: params.settings.retryCooldownMinutes,
        surgeReadyOrderThreshold: params.settings.surgeReadyOrderThreshold,
        surgeUnassignedOrderThreshold: params.settings.surgeUnassignedOrderThreshold
      }
    }
  }

  await updatePlatformContent({
    adminId: params.adminId,
    content: nextContent
  })

  return getAdminDispatchSettings()
}

export async function runAutoDispatchForReadyOrders() {
  const content = await getPlatformContent()
  const settings = getDispatchSettingsFromContent(content)
  if (!settings.autoAssignmentEnabled) {
    return {
      assigned: 0,
      scanned: 0,
      skipped: 0,
      reason: "disabled"
    }
  }

  const readyOrders = await OrderModel.find({
    status: "ReadyForPickup"
  })
    .sort({ createdAt: 1 })
    .lean()

  let assigned = 0
  let skipped = 0

  for (const readyOrder of readyOrders) {
    const currentRiderId = typeof readyOrder.riderId === "string" ? readyOrder.riderId.trim() : ""
    const isAssigned = currentRiderId.length > 0
    const timedOut =
      isAssigned && settings.autoReassignTimedOutOrders && isAssignmentTimedOut(readyOrder, settings)

    if (isAssigned && !timedOut) {
      continue
    }

    if (isAssigned && isRetryCoolingDown(readyOrder, settings)) {
      skipped += 1
      continue
    }

    const restaurant = await RestaurantModel.findById(readyOrder.restaurantId).lean()
    const candidates = await listDispatchEligibleRiders({
      restaurant,
      settings,
      excludeRiderIds: timedOut ? [currentRiderId] : []
    })
    const selectedRider = pickBestRiderForOrder({
      candidates,
      settings
    })

    if (!selectedRider) {
      await createDispatchDecisionLog({
        orderId: String(readyOrder._id ?? ""),
        orderNumber: readyOrder.orderNumber ?? "",
        restaurantId: String(readyOrder.restaurantId ?? ""),
        restaurantName: restaurant?.name ?? "",
        algorithm: settings.algorithm,
        assignmentSource: "auto_dispatch",
        outcome: "no_match",
        reason: timedOut
          ? "Assigned rider timed out and no better eligible rider was available."
          : "No eligible online rider matched the current dispatch rules.",
        candidates
      })
      skipped += 1
      continue
    }

    const liveOrder = await OrderModel.findById(readyOrder._id)
    if (!liveOrder || liveOrder.status !== "ReadyForPickup" || liveOrder.riderId) {
      if (liveOrder) {
        liveOrder.set("dispatchMeta", {
          ...(liveOrder.get("dispatchMeta") ?? {}),
          lastDispatchAttemptAt: new Date()
        })
        await liveOrder.save()
      }
      await createDispatchDecisionLog({
        orderId: String(readyOrder._id ?? ""),
        orderNumber: readyOrder.orderNumber ?? "",
        restaurantId: String(readyOrder.restaurantId ?? ""),
        restaurantName: restaurant?.name ?? "",
        algorithm: settings.algorithm,
        assignmentSource: "auto_dispatch",
        outcome: "skipped",
        selectedRiderId: selectedRider.id,
        selectedRiderName: selectedRider.fullName,
        reason: "Order state changed before dispatch could complete.",
        candidates
      })
      skipped += 1
      continue
    }

    await assignOrderToRider({
      order: liveOrder,
      riderId: selectedRider.id,
      assignmentSource: "auto_dispatch",
      algorithm: settings.algorithm,
      candidateSnapshot: candidates
    })
    assigned += 1
  }

  return {
    assigned,
    scanned: readyOrders.length,
    skipped,
    reason: assigned > 0 ? "completed" : "no_match"
  }
}

export async function listAdminOrdersMonitor(params?: {
  scope?: "all" | "live" | "stale"
}) {
  const scope = params?.scope ?? "all"
  const dispatchState = await getAdminDispatchSettings()

  const orders = await OrderModel.find({
    status: { $in: ["New", "ReadyForPickup", "PickedUp", "Delivered", "Cancelled"] }
  })
    .sort({ updatedAt: -1 })
    .limit(60)
    .lean()

  const restaurantIds = [...new Set(orders.map((order) => String(order.restaurantId ?? "")).filter(Boolean))]
  const restaurants = restaurantIds.length
    ? await RestaurantModel.find({ _id: { $in: restaurantIds } }).lean()
    : []
  const restaurantMap = new Map(restaurants.map((restaurant) => [restaurant._id.toString(), restaurant]))

  const items = orders
    .map((order) => {
      const restaurant = restaurantMap.get(String(order.restaurantId ?? ""))
      const riderTracking = decorateTrackingSnapshot(order.riderTracking ?? {}, order.status ?? "")
      const assignmentAcknowledgementState = getAssignmentAcknowledgementState(
        order,
        dispatchState
      )
      const ownerAcceptanceState = getOwnerAcceptanceState(order, dispatchState)

      return {
        id: String(order._id ?? ""),
        orderNumber: order.orderNumber ?? "",
        status: order.status ?? "",
        restaurantName: restaurant?.name ?? "Restaurant",
        customerName:
          order.customerSnapshot?.name ?? order.customerSnapshot?.fullName ?? "Customer",
        riderName: order.riderSnapshot?.name ?? "",
        riderPhone: order.riderSnapshot?.phone ?? "",
        assignmentState:
          order.status === "New"
            ? "awaiting_owner"
            : order.status === "ReadyForPickup"
            ? order.riderId
              ? "assigned"
              : "unassigned"
            : order.status === "PickedUp"
              ? "picked_up"
              : "completed",
        assignmentAcknowledgementState,
        ownerAcceptanceState,
        updatedAt: order.updatedAt ? new Date(order.updatedAt).toISOString() : null,
        createdAt: order.createdAt ? new Date(order.createdAt).toISOString() : null,
        riderTracking
      }
    })
    .filter((item) => {
      if (scope === "live") {
        return item.status === "PickedUp" && item.riderTracking?.freshness?.state === "live"
      }

      if (scope === "stale") {
        return item.status === "PickedUp" && item.riderTracking?.freshness?.state === "stale"
      }

      return true
    })

  return {
    summary: {
      total: items.length,
      newOrders: items.filter((item) => item.status === "New").length,
      delayedOwnerAcceptance: items.filter(
        (item) => item.ownerAcceptanceState === "timed_out"
      ).length,
      pickedUp: items.filter((item) => item.status === "PickedUp").length,
      staleTracking: items.filter((item) => item.riderTracking?.freshness?.state === "stale").length,
      readyForPickup: items.filter((item) => item.status === "ReadyForPickup").length,
      unassignedReady: items.filter(
        (item) => item.status === "ReadyForPickup" && item.assignmentState === "unassigned"
      ).length,
      unacknowledgedAssignments: items.filter(
        (item) => item.assignmentAcknowledgementState === "timed_out"
      ).length,
      onlineRiders: dispatchState.metrics.onlineRiders,
      surgeActive: dispatchState.metrics.surgeActive ? 1 : 0
    },
    dispatch: dispatchState,
    items
  }
}

export async function getAdminOrderMonitorDetails(orderId: string) {
  const order = await OrderModel.findById(orderId).lean()

  if (!order) {
    throw new AppError(StatusCodes.NOT_FOUND, "ORDER_NOT_FOUND", "Order not found")
  }

  const restaurant = await RestaurantModel.findById(order.restaurantId).lean()
  const riderTracking = decorateTrackingSnapshot(order.riderTracking ?? {}, order.status ?? "")

  return {
    id: String(order._id ?? ""),
    orderNumber: order.orderNumber ?? "",
    status: order.status ?? "",
    restaurantName: restaurant?.name ?? "Restaurant",
    customerName: order.customerSnapshot?.name ?? order.customerSnapshot?.fullName ?? "Customer",
    customerPhone: order.customerSnapshot?.phone ?? "",
    riderName: order.riderSnapshot?.name ?? "",
    riderPhone: order.riderSnapshot?.phone ?? "",
    deliveryAddress: order.customerSnapshot?.deliveryAddress?.addressLine ?? "",
    paymentMethod: order.paymentMethod ?? "",
    paymentStatus: order.paymentStatus ?? "",
    pricing: {
      subtotal: order.pricing?.subtotal ?? 0,
      deliveryFee: order.pricing?.deliveryFee ?? 0,
      discount: order.pricing?.discount ?? 0,
      total: order.pricing?.total ?? 0
    },
    items: Array.isArray(order.itemsSnapshot)
      ? order.itemsSnapshot.map((item: Record<string, any>, index: number) => ({
          id: String(item.id ?? item.menuItemId ?? index),
          name: item.name ?? "",
          quantity: item.quantity ?? 0,
          lineTotal: item.totalPrice ?? item.lineTotal ?? 0
        }))
      : [],
    timestamps: {
      createdAt: order.createdAt ? new Date(order.createdAt).toISOString() : null,
      acceptedAt: order.timestamps?.Accepted
        ? new Date(order.timestamps.Accepted).toISOString()
        : null,
      preparingAt: order.timestamps?.Preparing
        ? new Date(order.timestamps.Preparing).toISOString()
        : null,
      readyAt: order.timestamps?.ReadyForPickup
        ? new Date(order.timestamps.ReadyForPickup).toISOString()
        : null,
      pickedUpAt: order.timestamps?.PickedUp
        ? new Date(order.timestamps.PickedUp).toISOString()
        : null,
      deliveredAt: order.timestamps?.Delivered
        ? new Date(order.timestamps.Delivered).toISOString()
        : null,
      cancelledAt: order.timestamps?.Cancelled
        ? new Date(order.timestamps.Cancelled).toISOString()
        : null
    },
    riderTracking,
    history: Array.isArray(order.history)
      ? order.history.map((entry: Record<string, any>) => ({
          status: entry.status ?? "",
          actor: entry.actor ?? "",
          note: entry.note ?? "",
          createdAt: entry.createdAt ? new Date(entry.createdAt).toISOString() : null
        }))
      : []
  }
}

export async function listAdminRidersForAssignment() {
  const riders = await RiderModel.find({ status: "active" }).sort({ createdAt: -1 }).lean()
  const riderIds = riders.map((rider) => rider._id.toString())
  const activeCounts = riderIds.length
    ? await OrderModel.aggregate<{ _id: string; activeOrders: number }>([
        {
          $match: {
            riderId: { $in: riderIds },
            status: { $in: ["ReadyForPickup", "PickedUp"] }
          }
        },
        {
          $group: {
            _id: "$riderId",
            activeOrders: { $sum: 1 }
          }
        }
      ])
    : []

  const countMap = new Map(activeCounts.map((entry) => [entry._id, entry.activeOrders]))

  return riders.map((rider) => ({
    id: rider._id.toString(),
    fullName: rider.fullName,
    phone: rider.phone,
    vehicleType: rider.vehicleType ?? "cycle",
    isAvailableForAssignments: rider.isAvailableForAssignments ?? true,
    activeOrders: countMap.get(rider._id.toString()) ?? 0
  }))
}

export async function assignAdminRiderToOrder(params: { orderId: string; riderId: string }) {
  const order = await OrderModel.findById(params.orderId)
  const settings = getDispatchSettingsFromContent(await getPlatformContent())
  return assignOrderToRider({
    order,
    riderId: params.riderId,
    assignmentSource: "manual_admin",
    algorithm: settings.algorithm
  })
}
