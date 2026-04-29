import { StatusCodes } from "http-status-codes"
import mongoose from "mongoose"
import type { SortOrder } from "mongoose"

import { emitSocketEvent } from "../../config/socket"
import { slugify } from "../../common/utils/slugify"
import { AppError } from "../../common/utils/app-error"
import { runAutoDispatchForReadyOrders } from "../admin/orders-monitor.service"
import { OwnerModel, RiderModel } from "../auth/auth.model"
import { sendPushToCustomer } from "../customer/push.service"
import { sendPushToRider } from "../rider/push.service"
import { syncOrderLedgerForFinalStatus } from "./finance.service"
import {
  CategoryModel,
  MenuItemModel,
  NotificationModel,
  OrderModel
} from "./operational.model"

const liveStatuses = new Set(["New", "Accepted", "Preparing", "ReadyForPickup", "PickedUp"])
const historyStatuses = new Set(["Delivered", "Rejected", "Cancelled"])
const DHAKA_TIME_ZONE = "Asia/Dhaka"
const DHAKA_UTC_OFFSET = "+06:00"

type DateParts = {
  year: number
  month: number
  day: number
}

const ownerOrderTransitions: Record<string, string[]> = {
  New: ["Accepted", "Rejected"],
  Accepted: ["Preparing"],
  Preparing: ["ReadyForPickup"]
}

const systemOrderTransitions: Record<string, string[]> = {
  ReadyForPickup: ["PickedUp", "Cancelled"],
  PickedUp: ["Delivered"],
  Accepted: ["Cancelled"],
  Preparing: ["Cancelled"]
}

const orderTimestampFieldByStatus: Partial<Record<string, string>> = {
  Accepted: "acceptedAt",
  Preparing: "preparingAt",
  ReadyForPickup: "readyForPickupAt",
  PickedUp: "pickedUpAt",
  Delivered: "deliveredAt",
  Rejected: "rejectedAt",
  Cancelled: "cancelledAt"
}

function toRadians(value: number) {
  return (value * Math.PI) / 180
}

function calculateDirectDistanceKm(
  latitudeA: number,
  longitudeA: number,
  latitudeB: number,
  longitudeB: number
) {
  const earthRadius = 6371
  const deltaLat = toRadians(latitudeB - latitudeA)
  const deltaLng = toRadians(longitudeB - longitudeA)
  const a =
    Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) +
    Math.cos(toRadians(latitudeA)) *
      Math.cos(toRadians(latitudeB)) *
      Math.sin(deltaLng / 2) *
      Math.sin(deltaLng / 2)

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return earthRadius * c
}

function roundDistanceKm(distanceKm: number) {
  const rounded = Number(distanceKm.toFixed(2))
  return rounded < 0.1 ? 0 : rounded
}

function estimateCycleRouteDistanceKm(directDistanceKm: number) {
  if (directDistanceKm <= 0.1) return 0
  if (directDistanceKm < 1) return directDistanceKm * 1.12
  if (directDistanceKm < 3) return directDistanceKm * 1.18
  return directDistanceKm * 1.22
}

function clampCycleSpeedKmph(speedKmph: number) {
  return Math.min(22, Math.max(8, speedKmph))
}

function deriveCycleSpeedKmph(params: {
  previousLatitude?: number
  previousLongitude?: number
  previousUpdatedAt?: string | Date | null
  latitude: number
  longitude: number
  reportedSpeedKmph?: number
}) {
  if (typeof params.reportedSpeedKmph === "number" && Number.isFinite(params.reportedSpeedKmph)) {
    return clampCycleSpeedKmph(params.reportedSpeedKmph)
  }

  if (
    typeof params.previousLatitude !== "number" ||
    typeof params.previousLongitude !== "number" ||
    !params.previousUpdatedAt
  ) {
    return 14
  }

  const previousUpdatedAt = new Date(params.previousUpdatedAt).getTime()
  const now = Date.now()
  const elapsedHours = (now - previousUpdatedAt) / (1000 * 60 * 60)

  if (elapsedHours <= 0 || elapsedHours > 0.35) {
    return 14
  }

  const movedDistanceKm = calculateDirectDistanceKm(
    params.previousLatitude,
    params.previousLongitude,
    params.latitude,
    params.longitude
  )

  if (movedDistanceKm < 0.02) {
    return 12
  }

  return clampCycleSpeedKmph(movedDistanceKm / elapsedHours)
}

function estimateCycleTracking(params: {
  riderLatitude: number
  riderLongitude: number
  customerLatitude: number
  customerLongitude: number
  previousLatitude?: number
  previousLongitude?: number
  previousUpdatedAt?: string | Date | null
  reportedSpeedKmph?: number
}) {
  const directDistanceKm = calculateDirectDistanceKm(
    params.riderLatitude,
    params.riderLongitude,
    params.customerLatitude,
    params.customerLongitude
  )
  const routeDistanceKm = estimateCycleRouteDistanceKm(directDistanceKm)
  const speedKmph = deriveCycleSpeedKmph({
    previousLatitude: params.previousLatitude,
    previousLongitude: params.previousLongitude,
    previousUpdatedAt: params.previousUpdatedAt,
    latitude: params.riderLatitude,
    longitude: params.riderLongitude,
    reportedSpeedKmph: params.reportedSpeedKmph
  })
  const remainingDurationMinutes =
    routeDistanceKm <= 0 ? 0 : Math.max(1, Math.round((routeDistanceKm / speedKmph) * 60))

  return {
    directDistanceKm: roundDistanceKm(directDistanceKm),
    routeDistanceKm: roundDistanceKm(routeDistanceKm),
    remainingDurationMinutes,
    speedKmph: Number(speedKmph.toFixed(1)),
    isNearCustomer: directDistanceKm <= 0.2
  }
}

function getOrderActionTitle(nextStatus: string) {
  switch (nextStatus) {
    case "Accepted":
      return "Order accepted"
    case "Preparing":
      return "Order is being prepared"
    case "ReadyForPickup":
      return "Order is ready for pickup"
    case "PickedUp":
      return "Order picked up by rider"
    case "Delivered":
      return "Order delivered"
    case "Rejected":
      return "Order rejected"
    case "Cancelled":
      return "Order cancelled"
    default:
      return "Order updated"
  }
}

function getCustomerOrderStatusMessage(orderNumber: string, nextStatus: string) {
  switch (nextStatus) {
    case "Accepted":
      return {
        title: "Order accepted",
        body: `Good news. ${orderNumber} has been accepted and the kitchen will begin shortly.`
      }
    case "Preparing":
      return {
        title: "Cooking has started",
        body: `${orderNumber} is now being prepared in the kitchen.`
      }
    case "ReadyForPickup":
      return {
        title: "Ready for pickup",
        body: `${orderNumber} is packed and waiting for the rider.`
      }
    case "PickedUp":
      return {
        title: "On the way",
        body: `${orderNumber} has been picked up and is heading to your location.`
      }
    case "Delivered":
      return {
        title: "Delivered successfully",
        body: `${orderNumber} has arrived. Enjoy your meal.`
      }
    case "Rejected":
      return {
        title: "Order was not accepted",
        body: `${orderNumber} could not be accepted by the restaurant.`
      }
    case "Cancelled":
      return {
        title: "Order cancelled",
        body: `${orderNumber} has been cancelled. You can place a new order any time.`
      }
    default:
      return {
        title: "Order updated",
        body: `There is a fresh update on ${orderNumber}.`
      }
  }
}

function getDhakaDateParts(date: Date): DateParts {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: DHAKA_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  })
  const parts = formatter.formatToParts(date)
  const year = parts.find((part) => part.type === "year")?.value ?? "1970"
  const month = parts.find((part) => part.type === "month")?.value ?? "01"
  const day = parts.find((part) => part.type === "day")?.value ?? "01"

  return {
    year: Number(year),
    month: Number(month),
    day: Number(day)
  }
}

function parseDateOnlyParts(value?: string): DateParts | null {
  if (!value) return null
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return null

  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3])
  }
}

function shiftDateParts(parts: DateParts, offsetDays: number): DateParts {
  const anchor = new Date(Date.UTC(parts.year, parts.month - 1, parts.day))
  anchor.setUTCDate(anchor.getUTCDate() + offsetDays)

  return {
    year: anchor.getUTCFullYear(),
    month: anchor.getUTCMonth() + 1,
    day: anchor.getUTCDate()
  }
}

function getDatePartsWeekday(parts: DateParts) {
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay()
}

function buildDhakaDayRange(parts: DateParts) {
  const month = String(parts.month).padStart(2, "0")
  const day = String(parts.day).padStart(2, "0")
  const isoDate = `${parts.year}-${month}-${day}`

  return {
    start: new Date(`${isoDate}T00:00:00.000${DHAKA_UTC_OFFSET}`),
    end: new Date(`${isoDate}T23:59:59.999${DHAKA_UTC_OFFSET}`)
  }
}

function buildDhakaPresetRange(params: {
  preset?: string
  from?: string
  to?: string
}) {
  if (!params.preset) return null

  const todayParts = getDhakaDateParts(new Date())

  switch (params.preset) {
    case "today":
      return buildDhakaDayRange(todayParts)
    case "yesterday":
      return buildDhakaDayRange(shiftDateParts(todayParts, -1))
    case "last7Days":
      return {
        start: buildDhakaDayRange(shiftDateParts(todayParts, -6)).start,
        end: buildDhakaDayRange(todayParts).end
      }
    case "last30Days":
      return {
        start: buildDhakaDayRange(shiftDateParts(todayParts, -29)).start,
        end: buildDhakaDayRange(todayParts).end
      }
    case "thisWeek": {
      const weekStartParts = shiftDateParts(todayParts, -getDatePartsWeekday(todayParts))
      return {
        start: buildDhakaDayRange(weekStartParts).start,
        end: buildDhakaDayRange(todayParts).end
      }
    }
    case "thisMonth":
      return {
        start: buildDhakaDayRange({
          year: todayParts.year,
          month: todayParts.month,
          day: 1
        }).start,
        end: buildDhakaDayRange(todayParts).end
      }
    case "custom": {
      const fromParts = parseDateOnlyParts(params.from)
      if (!fromParts) return null
      const toParts = parseDateOnlyParts(params.to ?? params.from) ?? fromParts
      return {
        start: buildDhakaDayRange(fromParts).start,
        end: buildDhakaDayRange(toParts).end
      }
    }
    default:
      return null
  }
}

function applyOrderStatusTimestamp(
  timestamps: Record<string, unknown> | undefined,
  status: string,
  value: Date
) {
  const nextTimestamps = {
    ...(timestamps ?? {}),
    [status]: value
  } as Record<string, unknown>

  const normalizedField = orderTimestampFieldByStatus[status]
  if (normalizedField) {
    nextTimestamps[normalizedField] = value
  }

  return nextTimestamps
}

function buildHistoryTimestampRangeClause(
  status: "Delivered" | "Rejected" | "Cancelled",
  range: { start: Date; end: Date }
) {
  const normalizedField = orderTimestampFieldByStatus[status]
  if (!normalizedField) {
    return { [`timestamps.${status}`]: { $gte: range.start, $lte: range.end } }
  }

  return {
    $or: [
      { [`timestamps.${status}`]: { $gte: range.start, $lte: range.end } },
      { [`timestamps.${normalizedField}`]: { $gte: range.start, $lte: range.end } }
    ]
  }
}

export async function getOwnerRestaurantContext(ownerId: string) {
  const owner = await OwnerModel.findById(ownerId)

  if (!owner) {
    throw new AppError(StatusCodes.NOT_FOUND, "OWNER_NOT_FOUND", "Owner not found")
  }

  if (!owner.activeRestaurantId || owner.restaurantLifecycleStatus !== "approved") {
    throw new AppError(
      StatusCodes.FORBIDDEN,
      "RESTAURANT_NOT_READY",
      "Restaurant operational data is only available after approval"
    )
  }

  return {
    owner,
    restaurantId: owner.activeRestaurantId.toString()
  }
}

export async function createOwnerNotification(params: {
  ownerId: string
  restaurantId: string
  type: "order" | "payout" | "system" | "promotion" | "support" | "review"
  eventType: string
  entityType: string
  entityId: string
  title: string
  description: string
  actionPath: string
}) {
  const notification = await NotificationModel.create({
    ownerId: params.ownerId,
    restaurantId: params.restaurantId,
    type: params.type,
    eventType: params.eventType,
    entityType: params.entityType,
    entityId: params.entityId,
    title: params.title,
    description: params.description,
    actionPath: params.actionPath
  })

  emitSocketEvent(`owner:${params.ownerId}`, "notification.created", notification.toObject())

  return notification
}

export async function listCategories(ownerId: string) {
  return listCategoriesWithFilters({ ownerId })
}

export async function listCategoriesWithFilters(params: {
  ownerId: string
  search?: string
  status?: string
  sortBy?: string
  page?: number
  pageSize?: number
}) {
  const { restaurantId } = await getOwnerRestaurantContext(params.ownerId)
  const matchStage: Record<string, unknown> = {
    restaurantId: new mongoose.Types.ObjectId(restaurantId)
  }

  if (params.status && params.status !== "all") {
    matchStage.status = params.status === "Hidden" ? "archived" : params.status
  }

  if (params.search) {
    matchStage.$or = [
      { name: { $regex: params.search, $options: "i" } },
      { slug: { $regex: params.search, $options: "i" } },
      { description: { $regex: params.search, $options: "i" } }
    ]
  }

  const sortStage: Record<string, 1 | -1> =
    params.sortBy === "nameAsc"
      ? { name: 1 }
      : params.sortBy === "nameDesc"
        ? { name: -1 }
        : params.sortBy === "newestUpdated"
          ? { updatedAt: -1 }
          : params.sortBy === "oldestCreated"
            ? { createdAt: 1 }
            : params.sortBy === "mostItems"
              ? { totalItems: -1, displayOrder: 1 }
              : { displayOrder: 1, createdAt: 1 }
  const page = Math.max(1, params.page ?? 1)
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20))

  const [items, total] = await Promise.all([
    CategoryModel.aggregate([
      { $match: matchStage },
      {
        $lookup: {
          from: "menuitems",
          let: { categoryId: "$_id" },
          pipeline: [
            { $match: { $expr: { $eq: ["$categoryId", "$$categoryId"] } } },
            { $count: "count" }
          ],
          as: "menuItemStats"
        }
      },
      {
        $addFields: {
          totalItems: {
            $ifNull: [{ $arrayElemAt: ["$menuItemStats.count", 0] }, 0]
          }
        }
      },
      { $sort: sortStage },
      { $skip: (page - 1) * pageSize },
      { $limit: pageSize },
      { $project: { menuItemStats: 0 } }
    ]),
    CategoryModel.countDocuments(matchStage)
  ])

  return { items, total }
}

export async function createCategory(params: {
  ownerId: string
  name: string
  description?: string
}) {
  const { restaurantId } = await getOwnerRestaurantContext(params.ownerId)

  const category = await CategoryModel.create({
    restaurantId,
    name: params.name,
    slug: slugify(params.name),
    description: params.description ?? ""
  })

  return category
}

export async function updateCategory(params: {
  ownerId: string
  categoryId: string
  name?: string
  description?: string
  status?: "active" | "archived"
  displayOrder?: number
}) {
  const { restaurantId } = await getOwnerRestaurantContext(params.ownerId)
  const category = await CategoryModel.findOne({ _id: params.categoryId, restaurantId })

  if (!category) {
    throw new AppError(StatusCodes.NOT_FOUND, "CATEGORY_NOT_FOUND", "Category not found")
  }

  if (params.name !== undefined) {
    category.name = params.name
    category.slug = slugify(params.name)
  }

  if (params.description !== undefined) {
    category.description = params.description
  }

  if (params.status !== undefined) {
    category.status = params.status
  }

  if (params.displayOrder !== undefined) {
    category.displayOrder = params.displayOrder
  }

  await category.save()
  return category
}

export async function archiveCategory(params: { ownerId: string; categoryId: string }) {
  return updateCategory({
    ownerId: params.ownerId,
    categoryId: params.categoryId,
    status: "archived"
  })
}

export async function deleteCategoryPermanently(params: {
  ownerId: string
  categoryId: string
}) {
  const { restaurantId } = await getOwnerRestaurantContext(params.ownerId)
  const category = await CategoryModel.findOne({ _id: params.categoryId, restaurantId })

  if (!category) {
    throw new AppError(StatusCodes.NOT_FOUND, "CATEGORY_NOT_FOUND", "Category not found")
  }

  await MenuItemModel.deleteMany({ restaurantId, categoryId: params.categoryId })
  await CategoryModel.deleteOne({ _id: params.categoryId, restaurantId })

  return { deleted: true }
}

export async function listMenuItems(ownerId: string) {
  return listMenuItemsWithFilters({ ownerId })
}

export async function listMenuItemsWithFilters(params: {
  ownerId: string
  search?: string
  status?: string
  categoryId?: string
  popularFilter?: string
  sortBy?: string
  page?: number
  pageSize?: number
}) {
  const { restaurantId } = await getOwnerRestaurantContext(params.ownerId)
  const query: Record<string, unknown> = { restaurantId }

  if (params.status && params.status !== "all") {
    query.status = params.status === "Hidden" ? "archived" : params.status
  }

  if (params.categoryId && params.categoryId !== "all") {
    query.categoryId = params.categoryId
  }

  if (params.popularFilter === "popular") {
    query.isPopular = true
  } else if (params.popularFilter === "regular") {
    query.isPopular = false
  }

  if (params.search) {
    query.$or = [
      { name: { $regex: params.search, $options: "i" } },
      { slug: { $regex: params.search, $options: "i" } },
      { description: { $regex: params.search, $options: "i" } }
    ]
  }

  const sort: Record<string, SortOrder> =
    params.sortBy === "nameAsc"
      ? { name: 1 }
      : params.sortBy === "nameDesc"
        ? { name: -1 }
        : params.sortBy === "priceHigh"
          ? { basePrice: -1, updatedAt: -1 }
          : params.sortBy === "priceLow"
            ? { basePrice: 1, updatedAt: -1 }
            : { updatedAt: -1 }
  const page = Math.max(1, params.page ?? 1)
  const pageSize = Math.min(500, Math.max(1, params.pageSize ?? 20))
  const [items, total] = await Promise.all([
    MenuItemModel.find(query).sort(sort).skip((page - 1) * pageSize).limit(pageSize),
    MenuItemModel.countDocuments(query)
  ])

  return { items, total }
}

export async function createMenuItem(params: {
  ownerId: string
  categoryId: string
  name: string
  description?: string
  status: "active" | "archived"
  availability: "available" | "unavailable"
  kind: "simple" | "variant"
  basePrice: number
  variants?: unknown[]
  addOnGroups?: unknown[]
  isPopular?: boolean
}) {
  const { restaurantId } = await getOwnerRestaurantContext(params.ownerId)
  const category = await CategoryModel.findOne({
    _id: params.categoryId,
    restaurantId,
    status: "active"
  })

  if (!category) {
    throw new AppError(StatusCodes.BAD_REQUEST, "INVALID_CATEGORY", "Category is not available")
  }

  const menuItem = await MenuItemModel.create({
    restaurantId,
    categoryId: params.categoryId,
    name: params.name,
    slug: slugify(params.name),
    description: params.description ?? "",
    status: params.status,
    availability: params.availability,
    kind: params.kind,
    basePrice: params.basePrice,
    variants: params.variants ?? [],
    addOnGroups: params.addOnGroups ?? [],
    isPopular: params.isPopular ?? false
  })

  return menuItem
}

export async function updateMenuItem(params: {
  ownerId: string
  itemId: string
  categoryId?: string
  name?: string
  description?: string
  status?: "active" | "archived"
  availability?: "available" | "unavailable"
  kind?: "simple" | "variant"
  basePrice?: number
  variants?: unknown[]
  addOnGroups?: unknown[]
  isPopular?: boolean
}) {
  const { restaurantId } = await getOwnerRestaurantContext(params.ownerId)
  const menuItem = await MenuItemModel.findOne({ _id: params.itemId, restaurantId })

  if (!menuItem) {
    throw new AppError(StatusCodes.NOT_FOUND, "MENU_ITEM_NOT_FOUND", "Menu item not found")
  }

  if (params.categoryId !== undefined) {
    const category = await CategoryModel.findOne({
      _id: params.categoryId,
      restaurantId,
      status: "active"
    })

    if (!category) {
      throw new AppError(StatusCodes.BAD_REQUEST, "INVALID_CATEGORY", "Category is not available")
    }

    menuItem.categoryId = category._id
  }

  if (params.name !== undefined) {
    menuItem.name = params.name
    menuItem.slug = slugify(params.name)
  }

  if (params.description !== undefined) menuItem.description = params.description
  if (params.status !== undefined) menuItem.status = params.status
  if (params.availability !== undefined) menuItem.availability = params.availability
  if (params.kind !== undefined) menuItem.kind = params.kind
  if (params.basePrice !== undefined) menuItem.basePrice = params.basePrice
  if (params.variants !== undefined) {
    menuItem.set("variants", params.variants)
  }
  if (params.addOnGroups !== undefined) {
    menuItem.set("addOnGroups", params.addOnGroups)
  }
  if (params.isPopular !== undefined) menuItem.isPopular = params.isPopular

  await menuItem.save()
  return menuItem
}

export async function archiveMenuItem(params: { ownerId: string; itemId: string }) {
  return updateMenuItem({
    ownerId: params.ownerId,
    itemId: params.itemId,
    status: "archived"
  })
}

export async function deleteMenuItemPermanently(params: { ownerId: string; itemId: string }) {
  const { restaurantId } = await getOwnerRestaurantContext(params.ownerId)
  const menuItem = await MenuItemModel.findOne({ _id: params.itemId, restaurantId })

  if (!menuItem) {
    throw new AppError(StatusCodes.NOT_FOUND, "MENU_ITEM_NOT_FOUND", "Menu item not found")
  }

  await MenuItemModel.deleteOne({ _id: params.itemId, restaurantId })

  return { deleted: true }
}

export async function listOrders(params: {
  ownerId: string
  tab?: "live" | "history"
  status?: string
  search?: string
  paymentMethod?: string
  sortBy?: string
  preset?: string
  from?: string
  to?: string
  page?: number
  pageSize?: number
}) {
  const { restaurantId } = await getOwnerRestaurantContext(params.ownerId)
  const query: Record<string, unknown> = { restaurantId }
  const andClauses: Array<Record<string, unknown>> = []

  if (params.tab === "live") {
    query.status = { $in: [...liveStatuses] }
  }

  if (params.tab === "history") {
    query.status = { $in: [...historyStatuses] }
  }

  if (params.status) {
    query.status = params.status
  }

  if (params.paymentMethod) {
    query.paymentMethod = params.paymentMethod
  }

  if (params.search) {
    andClauses.push({
      $or: [
        { orderNumber: { $regex: params.search, $options: "i" } },
        { "customerSnapshot.fullName": { $regex: params.search, $options: "i" } },
        { "customerSnapshot.phone": { $regex: params.search, $options: "i" } },
      ],
    })
  }

  const range = buildDhakaPresetRange(params)

  const isHistoryStatus =
    params.status === "Delivered" ||
    params.status === "Rejected" ||
    params.status === "Cancelled"

  if (range) {
    if (params.tab === "history" || isHistoryStatus) {
      if (params.status === "Delivered") {
        andClauses.push(buildHistoryTimestampRangeClause("Delivered", range))
      } else if (params.status === "Rejected") {
        andClauses.push(buildHistoryTimestampRangeClause("Rejected", range))
      } else if (params.status === "Cancelled") {
        andClauses.push(buildHistoryTimestampRangeClause("Cancelled", range))
      } else {
        andClauses.push({
          $or: [
            buildHistoryTimestampRangeClause("Delivered", range),
            buildHistoryTimestampRangeClause("Rejected", range),
            buildHistoryTimestampRangeClause("Cancelled", range),
          ],
        })
      }
    } else {
      query.createdAt = { $gte: range.start, $lte: range.end }
    }
  }

  if (andClauses.length > 0) {
    query.$and = andClauses
  }

  const sort: Record<string, SortOrder> =
    params.sortBy === "oldest"
      ? { createdAt: 1 }
      : params.sortBy === "highestValue"
        ? { "pricing.total": -1, createdAt: -1 }
        : { createdAt: -1 }
  const page = Math.max(1, params.page ?? 1)
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20))

  const [items, total] = await Promise.all([
    OrderModel.find(query).sort(sort).skip((page - 1) * pageSize).limit(pageSize),
    OrderModel.countDocuments(query)
  ])

  return { items, total }
}

export async function getOrderById(params: { ownerId: string; orderId: string }) {
  const { restaurantId } = await getOwnerRestaurantContext(params.ownerId)
  const order = await OrderModel.findOne({ _id: params.orderId, restaurantId })

  if (!order) {
    throw new AppError(StatusCodes.NOT_FOUND, "ORDER_NOT_FOUND", "Order not found")
  }

  return order
}

export async function listOwnerRidersForAssignment(ownerId: string) {
  await getOwnerRestaurantContext(ownerId)

  const riders = await RiderModel.find({
    status: "active"
  })
    .sort({ createdAt: -1 })
    .lean()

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

export async function assignOwnerRiderToOrder(params: {
  ownerId: string
  orderId: string
  riderId: string
}) {
  const { restaurantId } = await getOwnerRestaurantContext(params.ownerId)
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

  const order = await OrderModel.findOne({ _id: params.orderId, restaurantId })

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

  emitSocketEvent(`restaurant:${restaurantId}`, "order.updated", order.toObject())
  emitSocketEvent(`rider:${rider.id}`, "rider.assignment.updated", {
    orderId: order.id,
    orderNumber: order.orderNumber,
    message: `A ready order has been assigned to you.`,
    assignmentAction: previousRiderId && previousRiderId !== rider.id ? "reassigned" : "assigned"
  })
  emitSocketEvent(`rider:${rider.id}`, "rider.order.updated", order.toObject())
  emitSocketEvent(`customer:${order.customerId}`, "customer.order.updated", order.toObject())
  emitSocketEvent("admin:ops", "admin.live-map.updated", {
    type: "rider.assignment",
    orderId: order.id,
    riderId: rider.id,
  })
  await sendPushToRider({
    riderId: rider.id,
    payload: {
      title: previousRiderId && previousRiderId !== rider.id ? "Order reassigned" : "New delivery assignment",
      body:
        previousRiderId && previousRiderId !== rider.id
          ? `${order.orderNumber} is now assigned to you.`
          : `${order.orderNumber} is ready for pickup and assigned to you.`,
      data: {
        type: "rider_assignment",
        orderId: order.id,
        path: `/orders/${order.id}`
      }
    }
  })
  await sendPushToCustomer({
    customerId: order.customerId,
    payload: {
      title: previousRiderId && previousRiderId !== rider.id ? "Rider updated" : "Rider assigned",
      body:
        previousRiderId && previousRiderId !== rider.id
          ? `${rider.fullName} will now deliver ${order.orderNumber}.`
          : `${rider.fullName} is assigned to deliver ${order.orderNumber}.`,
      data: {
        type: "rider_assigned",
        orderId: order.id,
        path: `/orders/${order.id}`
      }
    }
  })

  return order
}

export async function transitionOrder(params: {
  ownerId: string
  orderId: string
  nextStatus: "Accepted" | "Rejected" | "Preparing" | "ReadyForPickup"
  actor: "owner"
  note?: string
}) {
  const { owner, restaurantId } = await getOwnerRestaurantContext(params.ownerId)
  const order = await OrderModel.findOne({ _id: params.orderId, restaurantId })

  if (!order) {
    throw new AppError(StatusCodes.NOT_FOUND, "ORDER_NOT_FOUND", "Order not found")
  }

  const allowedNextStatuses = ownerOrderTransitions[order.status] ?? []

  if (!allowedNextStatuses.includes(params.nextStatus)) {
    throw new AppError(
      StatusCodes.BAD_REQUEST,
      "INVALID_ORDER_TRANSITION",
      `Order cannot move from ${order.status} to ${params.nextStatus}`
    )
  }

  order.status = params.nextStatus
  order.history.push({
    status: params.nextStatus,
    actor: params.actor,
    note: params.note ?? "",
    createdAt: new Date()
  })

  if (params.nextStatus === "Rejected") {
    order.rejectionReason = params.note ?? ""
    order.terminalReason = "owner_rejected"
  }

  order.timestamps = applyOrderStatusTimestamp(order.timestamps, params.nextStatus, new Date())

  await order.save()

  await createOwnerNotification({
    ownerId: owner.id,
    restaurantId,
    type: "order",
    eventType: "order.updated",
    entityType: "order",
    entityId: order.id,
    title: getOrderActionTitle(params.nextStatus),
    description: `Order ${order.orderNumber} is now ${params.nextStatus}.`,
    actionPath: `/orders?order=${order.id}`
  })

  emitSocketEvent(`owner:${owner.id}`, "order.updated", order.toObject())
  emitSocketEvent(`restaurant:${restaurantId}`, "order.updated", order.toObject())
  emitSocketEvent(`customer:${order.customerId}`, "customer.order.updated", order.toObject())
  emitSocketEvent("admin:ops", "admin.live-map.updated", {
    type: "order.transition",
    orderId: order.id,
    status: order.status,
  })
  const customerMessage = getCustomerOrderStatusMessage(order.orderNumber, params.nextStatus)
  await sendPushToCustomer({
    customerId: order.customerId,
    payload: {
      title: customerMessage.title,
      body: customerMessage.body,
      data: {
        type: "order_status",
        orderId: order.id,
        path: `/orders/${order.id}`
      }
    }
  })

  if (params.nextStatus === "ReadyForPickup") {
    void runAutoDispatchForReadyOrders().catch(() => undefined)
  }

  return order
}

export async function transitionOrderBySystem(params: {
  orderId: string
  nextStatus: "PickedUp" | "Delivered" | "Cancelled"
  actor: "rider" | "system" | "admin"
  note?: string
}) {
  const order = await OrderModel.findById(params.orderId)

  if (!order) {
    throw new AppError(StatusCodes.NOT_FOUND, "ORDER_NOT_FOUND", "Order not found")
  }

  const allowedNextStatuses = systemOrderTransitions[order.status] ?? []

  if (!allowedNextStatuses.includes(params.nextStatus)) {
    throw new AppError(
      StatusCodes.BAD_REQUEST,
      "INVALID_ORDER_TRANSITION",
      `Order cannot move from ${order.status} to ${params.nextStatus}`
    )
  }

  order.status = params.nextStatus
  order.history.push({
    status: params.nextStatus,
    actor: params.actor,
    note: params.note ?? "",
    createdAt: new Date()
  })

  if (params.nextStatus === "Cancelled") {
    order.cancelledBy = params.actor
    order.terminalReason = params.note ?? "system_cancelled"
  }

  if (params.nextStatus === "Delivered") {
    order.terminalReason = "delivered"
  }

  if (params.nextStatus === "PickedUp") {
    order.set("riderTracking", {
      ...(order.get("riderTracking") ?? {}),
      startedAt: new Date(),
      lastUpdatedAt: new Date()
    })
  }

  if (params.nextStatus === "Delivered" || params.nextStatus === "Cancelled") {
    order.set("riderTracking", {
      ...(order.get("riderTracking") ?? {}),
      isActive: false,
      completedAt: new Date(),
      lastUpdatedAt: new Date(),
      endedAt: new Date(),
      disconnectedAt: new Date()
    })
  }

  order.timestamps = applyOrderStatusTimestamp(order.timestamps, params.nextStatus, new Date())

  await order.save()

  if (params.nextStatus === "Delivered" || params.nextStatus === "Cancelled") {
    await syncOrderLedgerForFinalStatus({
      restaurantId: order.restaurantId.toString(),
      orderId: order.id,
      nextStatus: params.nextStatus,
      finalizedAt: new Date()
    })
  }

  const restaurantOwner = await OwnerModel.findOne({ activeRestaurantId: order.restaurantId })

  if (restaurantOwner) {
    await createOwnerNotification({
      ownerId: restaurantOwner.id,
      restaurantId: order.restaurantId.toString(),
      type: "order",
      eventType: "order.updated",
      entityType: "order",
      entityId: order.id,
      title: getOrderActionTitle(params.nextStatus),
      description: `Order ${order.orderNumber} is now ${params.nextStatus}.`,
      actionPath: `/orders?order=${order.id}`
    })

    emitSocketEvent(`owner:${restaurantOwner.id}`, "order.updated", order.toObject())
  }

  emitSocketEvent(`restaurant:${order.restaurantId.toString()}`, "order.updated", order.toObject())
  emitSocketEvent(`customer:${order.customerId}`, "customer.order.updated", order.toObject())
  if (order.riderId) {
    emitSocketEvent(`rider:${order.riderId}`, "rider.order.updated", order.toObject())
  }
  emitSocketEvent("admin:ops", "admin.live-map.updated", {
    type: "order.transition",
    orderId: order.id,
    status: order.status,
  })
  const customerMessage = getCustomerOrderStatusMessage(order.orderNumber, params.nextStatus)
  await sendPushToCustomer({
    customerId: order.customerId,
    payload: {
      title: customerMessage.title,
      body: customerMessage.body,
      data: {
        type: "order_status",
        orderId: order.id,
        path: `/orders/${order.id}`
      }
    }
  })

  return order
}

export async function updateOrderRiderLocation(params: {
  orderId: string
  actor: "rider" | "admin" | "system"
  latitude: number
  longitude: number
  heading?: number
  accuracyMeters?: number
  speedKmph?: number
  riderName?: string
  riderPhone?: string
}) {
  const order = await OrderModel.findById(params.orderId)

  if (!order) {
    throw new AppError(StatusCodes.NOT_FOUND, "ORDER_NOT_FOUND", "Order not found")
  }

  if (order.status !== "PickedUp") {
    throw new AppError(
      StatusCodes.BAD_REQUEST,
      "RIDER_TRACKING_NOT_ACTIVE",
      "Rider tracking can only update after pickup"
    )
  }

  const deliveryAddress = order.customerSnapshot?.deliveryAddress
  if (
    typeof deliveryAddress?.latitude !== "number" ||
    typeof deliveryAddress?.longitude !== "number"
  ) {
    throw new AppError(
      StatusCodes.BAD_REQUEST,
      "DELIVERY_LOCATION_NOT_AVAILABLE",
      "Customer delivery coordinates are required for live tracking"
    )
  }

  const currentTracking =
    (order.get("riderTracking") as {
      currentLocation?: {
        latitude?: number
        longitude?: number
      }
      lastUpdatedAt?: string | Date | null
      nearCustomerNotifiedAt?: string | Date | null
      history?: Array<Record<string, unknown>>
    } | null) ?? {}

  const trackingEstimate = estimateCycleTracking({
    riderLatitude: params.latitude,
    riderLongitude: params.longitude,
    customerLatitude: deliveryAddress.latitude,
    customerLongitude: deliveryAddress.longitude,
    previousLatitude: currentTracking.currentLocation?.latitude,
    previousLongitude: currentTracking.currentLocation?.longitude,
    previousUpdatedAt: currentTracking.lastUpdatedAt,
    reportedSpeedKmph: params.speedKmph
  })

  const trackingSnapshot = {
    isActive: true,
    startedAt: currentTracking.lastUpdatedAt ?? order.timestamps?.PickedUp ?? order.createdAt,
    lastUpdatedAt: new Date(),
    currentLocation: {
      latitude: params.latitude,
      longitude: params.longitude,
      heading: params.heading ?? null,
      accuracyMeters: params.accuracyMeters ?? null
    },
    remainingDistanceKm: trackingEstimate.routeDistanceKm,
    directDistanceKm: trackingEstimate.directDistanceKm,
    remainingDurationMinutes: trackingEstimate.remainingDurationMinutes,
    speedKmph: trackingEstimate.speedKmph,
    isNearCustomer: trackingEstimate.isNearCustomer,
    nearCustomerNotifiedAt:
      currentTracking.nearCustomerNotifiedAt ?? (trackingEstimate.isNearCustomer ? new Date() : null),
    history: [
      ...((currentTracking.history ?? []) as Array<Record<string, unknown>>),
      {
        latitude: params.latitude,
        longitude: params.longitude,
        heading: params.heading ?? null,
        accuracyMeters: params.accuracyMeters ?? null,
        speedKmph: trackingEstimate.speedKmph,
        createdAt: new Date()
      }
    ].slice(-12)
  }

  if (params.riderName || params.riderPhone) {
    order.riderSnapshot = {
      ...(order.riderSnapshot ?? {}),
      name: params.riderName ?? order.riderSnapshot?.name ?? "",
      phone: params.riderPhone ?? order.riderSnapshot?.phone ?? "",
      vehicleType: "cycle"
    }
  }

  order.set("riderTracking", trackingSnapshot)
  await order.save()

  emitSocketEvent(`restaurant:${order.restaurantId.toString()}`, "order.updated", order.toObject())
  emitSocketEvent(`customer:${order.customerId}`, "customer.order.updated", order.toObject())
  if (order.riderId) {
    emitSocketEvent(`rider:${order.riderId}`, "rider.order.updated", order.toObject())
  }
  emitSocketEvent("admin:ops", "admin.live-map.updated", {
    type: "rider.location",
    orderId: order.id,
    status: order.status,
  })

  if (trackingEstimate.isNearCustomer && !currentTracking.nearCustomerNotifiedAt) {
    await sendPushToCustomer({
      customerId: order.customerId,
      payload: {
        title: "Rider is nearby",
        body: `${order.orderNumber} is almost at your location. Please get ready to receive it.`,
        data: {
          type: "rider_near",
          orderId: order.id,
          path: `/orders/${order.id}`
        }
      }
    })
  }

  return order
}

export async function listNotifications(ownerId: string) {
  return listNotificationsWithFilters({ ownerId })
}

export async function listNotificationsWithFilters(params: {
  ownerId: string
  filter?: string
  search?: string
  page?: number
  pageSize?: number
}) {
  const query: Record<string, unknown> = { ownerId: params.ownerId }

  if (params.filter === "unread") {
    query.isRead = false
  } else if (
    params.filter &&
    ["order", "payout", "system", "promotion", "support", "review"].includes(params.filter)
  ) {
    query.type = params.filter
  }

  if (params.search) {
    query.$or = [
      { title: { $regex: params.search, $options: "i" } },
      { description: { $regex: params.search, $options: "i" } },
      { eventType: { $regex: params.search, $options: "i" } }
    ]
  }

  const page = Math.max(1, params.page ?? 1)
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20))

  const [items, total, unreadCount] = await Promise.all([
    NotificationModel.find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize),
    NotificationModel.countDocuments(query),
    NotificationModel.countDocuments({ ownerId: params.ownerId, isRead: false })
  ])

  return { items, total, unreadCount }
}

export async function markNotificationAsRead(params: { ownerId: string; notificationId: string }) {
  const existingNotification = await NotificationModel.findOne({
    _id: params.notificationId,
    ownerId: params.ownerId
  })

  if (!existingNotification) {
    throw new AppError(StatusCodes.NOT_FOUND, "NOTIFICATION_NOT_FOUND", "Notification not found")
  }

  if (existingNotification.isRead) {
    return existingNotification
  }

  existingNotification.isRead = true
  existingNotification.readAt = new Date()
  await existingNotification.save()

  return existingNotification
}

export async function markAllNotificationsAsRead(ownerId: string) {
  await NotificationModel.updateMany(
    { ownerId, isRead: false },
    { $set: { isRead: true, readAt: new Date() } }
  )

  return { updated: true }
}
