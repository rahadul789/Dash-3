import { adminRequest } from "./api"
import { clearAdminSession, setAdminSession } from "./admin-session"

export type ReviewIssue = {
  section: string
  title: string
  fields?: string[]
  note?: string
}

export type ReviewCase = {
  _id: string
  ownerId: string
  draftId: string
  restaurantId: string | null
  status: "submitted" | "under_review" | "approved" | "rejected"
  submittedSnapshot: Record<string, unknown>
  reviewNote: string
  reviewIssues: ReviewIssue[]
  reviewedByAdminId: string | null
  submittedAt: string
  reviewedAt: string | null
  createdAt: string
  updatedAt: string
}

export type SupportCaseStatus = "open" | "in_progress" | "resolved" | "closed"
export type SupportCasePriority = "low" | "medium" | "high"

export type SupportCaseReply = {
  message: string
  senderType?: "admin" | "customer"
  senderId?: string
  senderName?: string
  attachments?: Array<{
    url?: string
    publicId?: string
    fileName?: string
    fileType?: string
  }>
  createdAt: string
}

export type SupportCase = {
  _id: string
  ownerId?: string | null
  restaurantId?: string | null
  source?: "owner" | "customer"
  customerId?: string | null
  customerSnapshot?: {
    fullName?: string
    phone?: string
    email?: string
  }
  kind: "report" | "question"
  subject: string
  categoryId: string
  message: string
  status: SupportCaseStatus
  priority: SupportCasePriority
  attachments?: Array<{
    url?: string
    publicId?: string
    fileName?: string
    fileType?: string
  }>
  replies?: SupportCaseReply[]
  createdAt: string
  updatedAt: string
}

export type CustomerAccountRequestCase = {
  _id: string
  fullName: string
  phone: string
  email: string
  status: "active" | "suspended" | "locked"
  profileImage?: {
    url?: string
    publicId?: string
  }
  accountRequest?: {
    type?: "deactivate" | "delete" | null
    reason?: string
    reviewNote?: string
    reviewedByAdminId?: string | null
    reviewedByAdminName?: string
    status?: "pending" | "cancelled" | "reviewed" | "completed" | null
    requestedAt?: string | null
    reviewedAt?: string | null
    history?: Array<{
      action?: "submitted" | "cancelled" | "approved" | "rejected"
      note?: string
      actorId?: string
      actorName?: string
      createdAt?: string | null
    }>
  }
  createdAt: string
  updatedAt: string
}

export type AdminRiderSummary = {
  id: string
  fullName: string
  phone: string
  status: "active" | "suspended" | "pending_review"
  vehicleType: string
  isAvailableForAssignments: boolean
  activeTrackingOrderId: string
  lastLoginAt: string | null
  activeOrders: number
  liveTrips: number
}

export type AdminLiveMapDelivery = {
  id: string
  orderNumber: string
  status: "ReadyForPickup" | "PickedUp"
  paymentMethod: string
  total: number
  createdAt: string | null
  readyAt: string | null
  pickedUpAt: string | null
  readyWaitMinutes: number
  pickedUpMinutes: number
  isTrackingActive: boolean
  isNearCustomer: boolean
  isDelayed: boolean
  delaySeverity: "none" | "warning" | "critical"
  delayReason: string
  rider: null | {
    id: string
    fullName: string
    phone: string
    status: string
    vehicleType: string
    isAvailableForAssignments: boolean
    activeTrackingOrderId: string
    lastLoginAt: string | null
    location: null | {
      latitude: number | null
      longitude: number | null
      heading: number | null
      accuracyMeters: number | null
      lastUpdatedAt: string | null
      speedKmph: number
    }
  }
  restaurant: {
    id: string
    name: string
    latitude: number | null
    longitude: number | null
    address: string
    city: string
    phone: string
    isOnline: boolean
  }
  customer: {
    id: string
    name: string
    phone: string
    deliveryAddress: {
      label: string
      addressLine: string
      latitude: number | null
      longitude: number | null
    }
  }
  tracking: {
    remainingDistanceKm: number
    remainingDurationMinutes: number
    speedKmph: number
    lastUpdatedAt: string | null
  }
}

export type AdminLiveMapRider = {
  id: string
  fullName: string
  phone: string
  status: string
  vehicleType: string
  isAvailableForAssignments: boolean
  activeTrackingOrderId: string
  lastLoginAt: string | null
  liveOrderId: string
  liveOrderNumber: string
  currentLocation: null | {
    latitude: number | null
    longitude: number | null
    heading: number | null
    accuracyMeters: number | null
    lastUpdatedAt: string | null
    speedKmph: number
  }
}

export type AdminLiveMapSnapshot = {
  summary: {
    activeRiders: number
    availableRiders: number
    liveTrips: number
    readyForPickup: number
    nearCustomer: number
    delayedTrips: number
    warningDelays: number
    criticalDelays: number
    unassignedReady: number
  }
  deliveries: AdminLiveMapDelivery[]
  riders: AdminLiveMapRider[]
  lastUpdatedAt: string | null
}

export type AdminRiderDetails = AdminRiderSummary & {
  createdAt: string | null
  pushTokens: Array<{
    platform: string
    appVersion: string
    deviceId: string
    lastSeenAt: string | null
    disabledAt: string | null
  }>
  summary: {
    activeOrders: number
    liveTrips: number
    deliveredTrips: number
    deliveredFees: number
  }
  activeOrders: Array<{
    id: string
    orderNumber: string
    restaurantName: string
    customerName: string
    status: string
    total: number
    createdAt: string | null
  }>
  recentTrips: Array<{
    id: string
    orderNumber: string
    restaurantName: string
    customerName: string
    status: string
    total: number
    deliveryFee: number
    createdAt: string | null
    deliveredAt: string | null
  }>
}

export type AdminRiderAssignmentCandidate = {
  id: string
  orderNumber: string
  restaurantId: string
  riderId: string
  restaurantName: string
  customerName: string
  customerPhone: string
  deliveryAddress: string
  total: number
  createdAt: string | null
}

export type AdminRestaurantSummary = {
  id: string
  ownerId: string
  name: string
  slug: string
  description: string
  preparationTimeMinutes: number | null
  cuisines: string[]
  tags: string[]
  city: string
  address: string
  latitude: number | null
  longitude: number | null
  ownerName: string
  ownerPhone: string
  ownerEmail: string
  ownerStatus: string
  restaurantLifecycleStatus: string
  isOnline: boolean
  isVisible: boolean
  profileCompletionPercentage: number
  totalOrders: number
  liveOrders: number
  deliveredOrders: number
  averageRating: number
  reviewCount: number
  createdAt: string | null
  updatedAt: string | null
  logoUrl: string
  coverImageUrl: string
}

export type AdminRestaurantDetails = AdminRestaurantSummary & {
  owner: {
    id: string
    fullName: string
    phone: string
    email: string
    status: string
    restaurantLifecycleStatus: string
    lastLoginAt: string | null
  }
  payoutMethod: {
    type: string
    accountName: string
    accountNumberMasked: string
    bankName: string
    branchName: string
    isVerified: boolean
    verifiedAt: string | null
  } | null
  openingHours: {
    timezone: string
    weeklySchedule: Array<Record<string, unknown>>
    openDays: number
  } | null
  cancelledOrders: number
  merchandising: {
    isFeatured: boolean
    featuredPosition: number | null
  }
  discovery: {
    isVisible: boolean
    isOnline: boolean
    isFeatured: boolean
    featuredPosition: number | null
    cuisineTypes: string[]
    tags: string[]
    preparationTimeMinutes: number | null
    averageRating: number
    reviewCount: number
    city: string
    address: string
    logoUrl: string
    coverImageUrl: string
  }
  menu: {
    totalCategories: number
    activeCategories: number
    archivedCategories: number
    totalItems: number
    activeItems: number
    archivedItems: number
    availableItems: number
    unavailableItems: number
    popularItems: number
    categoriesPath: string
    itemsPath: string
  }
  finance: {
    totalRevenue: number
    grossDeliveredRevenue: number
    windowGrossDeliveredRevenue: number
    totalNetEarnings: number
    windowNetEarnings: number
    availableBalance: number
    pendingBalance: number
    paidOutBalance: number
    totalOutstandingToRestaurant: number
    totalCommission: number
    windowCommission: number
    totalDiscountCost: number
    windowDiscountCost: number
    totalDeliveryCost: number
    windowDeliveryCost: number
    averageOrderValue: number
    windowDeliveredOrders: number
    windowAverageOrderValue: number
    lastPayoutAmount: number
    lastPayoutAt: string | null
    nextSettlementAvailableAt: string | null
    settlementDelayDays: number
    recentPayouts: Array<{
      id: string
      amount: number
      status: string
      batchReference: string
      requestedAt: string | null
      processedAt: string | null
      failureReason: string
    }>
  }
  analytics: {
    totalOrders: number
    liveOrders: number
    totalDeliveredOrders: number
    totalCancelledOrders: number
    repeatCustomerCount: number
    lastOrderAt: string | null
    deliveredTrend: Array<{
      date: string
      label: string
      orders: number
      revenue: number
    }>
    statusDistribution: Array<{
      key: string
      label: string
      count: number
    }>
    topItems: Array<{
      itemId: string
      name: string
      quantity: number
      revenue: number
      orders: number
    }>
    topCustomers: Array<{
      customerId: string
      name: string
      phone: string
      orders: number
      totalSpend: number
      lastOrderedAt: string | null
    }>
  }
  operations: {
    preset: "last7Days" | "last30Days" | "last90Days"
    sampleOrders: number
    averageAcceptanceMinutes: number
    averagePreparationMinutes: number
    averageReadyFromOrderMinutes: number
    averagePickupWaitMinutes: number
    averageDeliveryMinutes: number
    acceptedWithin5MinutesRate: number
    readyWithinEstimateRate: number
  }
  support: {
    summary: {
      total: number
      open: number
      inProgress: number
      resolved: number
      closed: number
    }
    cases: Array<{
      id: string
      subject: string
      categoryId: string
      kind: "report" | "question"
      status: SupportCaseStatus
      priority: SupportCasePriority
      message: string
      createdAt: string | null
      updatedAt: string | null
      replyCount: number
      latestReplyMessage: string
      latestReplyAdminName: string
      latestReplyAt: string | null
    }>
    topReasons: Array<{
      key: string
      label: string
      count: number
    }>
  }
  recentOrders: Array<{
    id: string
    orderNumber: string
    status: string
    paymentMethod: string
    total: number
    customerName: string
    createdAt: string | null
    acceptedAt: string | null
    readyAt: string | null
    deliveredAt: string | null
    acceptanceMinutes: number | null
    preparationMinutes: number | null
    totalServiceMinutes: number | null
  }>
  recentReviews: Array<{
    id: string
    rating: number
    comment: string
    customerName: string
    createdAt: string | null
    ownerReplyMessage: string
    ownerReplyUpdatedAt: string | null
  }>
  activityTimeline: Array<{
    type: string
    title: string
    description: string
    createdAt: string
  }>
  auditLogs: Array<{
    id: string
    action: string
    title: string
    description: string
    actorName: string
    actorRole: string
    createdAt: string | null
    metadata: Record<string, unknown>
  }>
}

export type AdminListResponse<T> = {
  items: T[]
  total: number
  page: number
  pageSize: number
  pageCount: number
  summary?: Record<string, number>
}

export type AdminRestaurantVisibilityUpdate = {
  id: string
  name: string
  isVisible: boolean
  updatedAt: string | null
}

export type AdminRestaurantMerchandisingUpdate = {
  id: string
  name: string
  isFeatured: boolean
  featuredPosition: number | null
  updatedAt: string | null
}

export type AdminRestaurantOrderHistoryItem = {
  id: string
  orderNumber: string
  status: string
  paymentMethod: string
  paymentStatus: string
  total: number
  subtotal: number
  deliveryFee: number
  customerName: string
  customerPhone: string
  createdAt: string | null
  acceptedAt: string | null
  preparingAt: string | null
  readyAt: string | null
  pickedUpAt: string | null
  deliveredAt: string | null
  cancelledAt: string | null
  acceptanceMinutes: number | null
  preparationMinutes: number | null
  totalServiceMinutes: number | null
}

export type AdminRestaurantOrderDateFilterPreset =
  | "today"
  | "yesterday"
  | "last7Days"
  | "last30Days"
  | "thisWeek"
  | "thisMonth"
  | "custom"

export type AdminCustomerSummary = {
  id: string
  fullName: string
  phone: string
  email: string
  status: "active" | "suspended" | "locked"
  authProviders: string[]
  lastLoginAt: string | null
  createdAt: string | null
  updatedAt: string | null
  savedLocationsCount: number
  hasPushToken: boolean
  unreadNotifications: number
  requestStatus: "pending" | "cancelled" | "reviewed" | "completed" | null
  requestType: "deactivate" | "delete" | null
  requestRequestedAt: string | null
  totalOrders: number
  liveOrders: number
  deliveredOrders: number
  deliveredSpend: number
}

export type AdminCustomerDetails = {
  id: string
  fullName: string
  phone: string
  email: string
  status: "active" | "suspended" | "locked"
  profileImageUrl: string
  authProviders: string[]
  lastLoginAt: string | null
  createdAt: string | null
  updatedAt: string | null
  notificationSettings: {
    orderUpdates?: boolean
    restaurantStatus?: boolean
    reviewReplies?: boolean
  }
  overview: {
    totalOrders: number
    liveOrders: number
    deliveredOrders: number
    deliveredSpend: number
    averageDeliveredValue: number
    reviewsGiven: number
    averageReviewRating: number
  }
  lifetime: {
    totalOrders: number
    liveOrders: number
    deliveredOrders: number
    deliveredSpend: number
    averageDeliveredValue: number
  }
  account: {
    savedLocationsCount: number
    unreadNotifications: number
    pushTokensCount: number
    activePushTokensCount: number
    previousPhones: Array<{
      phone: string
      changedAt: string | null
    }>
  }
  accountRequest: null | {
    type: "deactivate" | "delete" | null
    status: "pending" | "cancelled" | "reviewed" | "completed" | null
    requestedAt: string | null
    reason: string
    reviewNote: string
    reviewedByAdminName: string
    reviewedAt: string | null
    history: Array<{
      action: string
      note: string
      actorName: string
      createdAt: string | null
    }>
  }
  topRestaurants: Array<{
    restaurantId: string
    restaurantName: string
    orders: number
    deliveredOrders: number
    spend: number
  }>
  orderRestaurants: Array<{
    restaurantId: string
    restaurantName: string
  }>
  savedLocations: Array<{
    id: string
    label: string
    address: string
    isDefault: boolean
    lastUsedAt: string | null
  }>
  devices: Array<{
    expoPushToken: string
    platform: string
    appVersion: string
    deviceId: string
    lastSeenAt: string | null
    disabledAt: string | null
  }>
  recentNotifications: Array<{
    type: string
    title: string
    description: string
    path: string
    isRead: boolean
    createdAt: string | null
  }>
  recentOrders: Array<{
    id: string
    orderNumber: string
    restaurantId: string
    restaurantName: string
    status: string
    paymentMethod: string
    paymentStatus: string
    total: number
    createdAt: string | null
    deliveredAt: string | null
  }>
  recentReviews: Array<{
    id: string
    restaurantId: string
    restaurantName: string
    rating: number
    comment: string
    ownerReplyMessage: string
    createdAt: string | null
  }>
  auditLogs: Array<{
    id: string
    action: string
    title: string
    description: string
    actorName: string
    actorRole: string
    createdAt: string | null
    metadata: Record<string, unknown>
  }>
}

export type AdminCustomerOrderHistoryItem = {
  id: string
  orderNumber: string
  restaurantId: string
  restaurantName: string
  status: string
  paymentMethod: string
  paymentStatus: string
  total: number
  subtotal: number
  deliveryFee: number
  createdAt: string | null
  acceptedAt: string | null
  readyAt: string | null
  deliveredAt: string | null
  cancelledAt: string | null
}

export type AdminOrderDetails = {
  id: string
  orderNumber: string
  status: string
  paymentMethod: string
  paymentStatus: string
  restaurantId: string
  restaurantName: string
  customerName: string
  customerPhone: string
  riderName?: string
  riderPhone?: string
  pricing: {
    subtotal: number
    deliveryFee: number
    discount: number
    total: number
  }
  deliveryAddress: string
  items: Array<{
    id: string
    name: string
    quantity: number
    lineTotal: number
  }>
  timestamps: {
    createdAt: string | null
    acceptedAt: string | null
    preparingAt: string | null
    readyAt: string | null
    pickedUpAt: string | null
    deliveredAt: string | null
    cancelledAt: string | null
  }
  history: Array<{
    status: string
    actor: string
    note: string
    createdAt: string | null
  }>
  riderTracking?: {
    isActive?: boolean
    startedAt?: string | null
    lastUpdatedAt?: string | null
    remainingDistanceKm?: number
    directDistanceKm?: number
    remainingDurationMinutes?: number
    speedKmph?: number
    isNearCustomer?: boolean
    freshness?: {
      lastUpdatedAt?: string | null
      ageSeconds?: number | null
      isFresh?: boolean
      isStale?: boolean
      state?: "live" | "stale" | "unavailable"
    }
    currentLocation?: {
      latitude?: number
      longitude?: number
      heading?: number | null
      accuracyMeters?: number | null
    }
  }
}

export type AdminOrdersMonitorItem = {
  id: string
  orderNumber: string
  status: string
  restaurantName: string
  customerName: string
  riderName: string
  riderPhone: string
  assignmentState: "awaiting_owner" | "assigned" | "unassigned" | "picked_up" | "completed"
  ownerAcceptanceState?: "not_applicable" | "awaiting" | "timed_out"
  assignmentAcknowledgementState?: "not_applicable" | "not_assigned" | "awaiting" | "acknowledged" | "timed_out"
  updatedAt: string | null
  createdAt: string | null
  riderTracking?: {
    lastUpdatedAt?: string | null
    freshness?: {
      lastUpdatedAt?: string | null
      ageSeconds?: number | null
      isFresh?: boolean
      isStale?: boolean
      state?: "live" | "stale" | "unavailable"
    }
  }
}

export type AdminOrdersMonitorResponse = {
  summary: {
    total: number
    newOrders: number
    delayedOwnerAcceptance: number
    pickedUp: number
    staleTracking: number
    readyForPickup: number
    unassignedReady: number
    unacknowledgedAssignments: number
    onlineRiders: number
    surgeActive: number
  }
  dispatch: AdminDispatchSettings
  items: AdminOrdersMonitorItem[]
}

export type AdminDispatchSettings = {
  autoAssignmentEnabled: boolean
  autoReassignTimedOutOrders: boolean
  algorithm: "nearest_eligible_balanced" | "least_loaded_first"
  ownerAcceptanceTimeoutMinutes: number
  maxActiveOrdersPerRider: number
  staleLocationCutoffMinutes: number
  assignmentTimeoutMinutes: number
  retryCooldownMinutes: number
  surgeReadyOrderThreshold: number
  surgeUnassignedOrderThreshold: number
  metrics: {
    onlineRiders: number
    readyOrders: number
    unassignedReadyOrders: number
    surgeActive: boolean
    surgeMessage: string
  }
  recentLogs: Array<{
    id: string
    orderId: string
    orderNumber: string
    restaurantName: string
    algorithm: "nearest_eligible_balanced" | "least_loaded_first"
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
  }>
}

export type AdminRiderAssignmentOption = {
  id: string
  fullName: string
  phone: string
  vehicleType: string
  isAvailableForAssignments: boolean
  activeOrders: number
}

export type AdminCustomerStatusUpdate = {
  id: string
  fullName: string
  status: "active" | "suspended" | "locked"
  updatedAt: string | null
}

export type PlatformContent = {
  branding: {
    platformName: string
    tagline: string
  }
  customerApp: {
    homeBanner: {
      isActive: boolean
      title: string
      subtitle: string
      ctaLabel: string
      ctaPath: string
      tone: "sky" | "mint" | "amber" | "rose"
    }
  }
  operations: {
    serviceArea: {
      name: string
      centerLatitude: number
      centerLongitude: number
      radiusKm: number
    }
  }
  supportContact: {
    email: string
    phone: string
    supportHours: string
    reportLabel: string
    directHelpNote: string
  }
  helpCenter: {
    categories: Array<{
      id: string
      name: string
      description: string
      iconKey: string
    }>
    articles: Array<{
      id: string
      categoryId: string
      title: string
      excerpt: string
      readTime: string
      sections: Array<{
        title: string
        paragraphs?: string[]
        bullets?: string[]
        steps?: string[]
      }>
    }>
    faqs: Array<{
      id: string
      categoryId: string
      question: string
      answer: string
    }>
  }
  legal: {
    privacyPolicy: {
      title: string
      label: string
      description: string
      lastUpdated: string
      effectiveDate: string
      overviewTitle: string
      overviewDescription: string
      trustTitle: string
      trustDescription: string
      sections: Array<{
        id: string
        title: string
        body: string[]
      }>
    }
    termsAndConditions: {
      title: string
      label: string
      description: string
      noticeTitle: string
      noticeDescription: string
      sections: Array<{
        id: string
        title: string
        body: string[]
      }>
    }
  }
}

export type PlatformContentEditorResponse = {
  content: PlatformContent
  meta: {
    updatedAt: string | null
    updatedByAdminId: string | null
    updatedByAdminName: string
  }
  history: Array<{
    updatedAt: string
    updatedByAdminId: string | null
    updatedByAdminName: string
    changedSections: string[]
  }>
}

export async function bootstrapAdmin() {
  return adminRequest<{ id: string; email: string }>("/admin/auth/bootstrap", {
    method: "POST",
    skipAuth: true
  })
}

export async function signinAdmin(email: string, password: string) {
  const response = await adminRequest<{
    accessToken: string
    refreshToken: string
    admin: {
      id: string
      fullName: string
      email: string
      role: "admin"
    }
  }>("/admin/auth/signin", {
    method: "POST",
    skipAuth: true,
    headers: {
      "content-type": "application/json"
    },
    body: JSON.stringify({ email, password })
  })

  setAdminSession(response.data)
  return response.data
}

export async function logoutAdmin(refreshToken: string) {
  const response = await adminRequest<{ revoked: boolean }>("/admin/auth/logout", {
    method: "POST",
    skipAuth: true,
    headers: {
      "content-type": "application/json"
    },
    body: JSON.stringify({ refreshToken })
  })

  clearAdminSession()
  return response.data
}

export async function listReviewCases(status?: ReviewCase["status"]) {
  const query = status ? `?status=${status}` : ""
  const response = await adminRequest<ReviewCase[]>(`/admin/review-cases${query}`)
  return response.data
}

export async function startReviewCase(reviewCaseId: string) {
  const response = await adminRequest<ReviewCase>(`/admin/review-cases/${reviewCaseId}/start-review`, {
    method: "POST"
  })
  return response.data
}

export async function approveReviewCase(reviewCaseId: string) {
  const response = await adminRequest<{ reviewCase: ReviewCase }>(
    `/admin/review-cases/${reviewCaseId}/approve`,
    {
      method: "POST"
    }
  )
  return response.data
}

export async function rejectReviewCase(params: {
  reviewCaseId: string
  reviewNote: string
  reviewIssues: ReviewIssue[]
}) {
  const response = await adminRequest<ReviewCase>(
    `/admin/review-cases/${params.reviewCaseId}/reject`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        reviewNote: params.reviewNote,
        reviewIssues: params.reviewIssues
      })
    }
  )
  return response.data
}

export async function listSupportCases(status?: SupportCaseStatus) {
  const query = status ? `?status=${status}` : ""
  const response = await adminRequest<SupportCase[]>(`/admin/support-cases${query}`)
  return response.data
}

export async function replySupportCase(params: {
  supportCaseId: string
  message: string
  status?: SupportCaseStatus
}) {
  const response = await adminRequest<SupportCase>(
    `/admin/support-cases/${params.supportCaseId}/reply`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        message: params.message,
        status: params.status
      })
    }
  )
  return response.data
}

export async function listCustomerAccountRequests(
  params?: {
    status?: "pending" | "cancelled" | "reviewed" | "completed"
    type?: "deactivate" | "delete"
  }
) {
  const searchParams = new URLSearchParams()
  if (params?.status) {
    searchParams.set("status", params.status)
  }
  if (params?.type) {
    searchParams.set("type", params.type)
  }
  const query = searchParams.toString() ? `?${searchParams.toString()}` : ""
  const response = await adminRequest<CustomerAccountRequestCase[]>(
    `/admin/customer-account-requests${query}`
  )
  return response.data
}

export async function reviewCustomerAccountRequest(params: {
  customerId: string
  decision: "approve" | "reject"
  reviewNote?: string
}) {
  const response = await adminRequest<{
    customer: CustomerAccountRequestCase
    reviewedByAdminName: string
  }>(`/admin/customer-account-requests/${params.customerId}/review`, {
    method: "POST",
    headers: {
      "content-type": "application/json"
    },
    body: JSON.stringify({
      decision: params.decision,
      reviewNote: params.reviewNote
    })
  })
  return response.data
}

export async function listAdminRiders(params?: {
  search?: string
  status?: "all" | "active" | "suspended" | "locked"
  availability?: "all" | "available" | "unavailable"
  sortBy?: "newest" | "recentLogin" | "mostActive" | "mostDelivered"
  page?: number
  pageSize?: number
}) {
  const searchParams = new URLSearchParams()
  if (params?.search) searchParams.set("search", params.search)
  if (params?.status && params.status !== "all") searchParams.set("status", params.status)
  if (params?.availability && params.availability !== "all") {
    searchParams.set("availability", params.availability)
  }
  if (params?.sortBy) searchParams.set("sortBy", params.sortBy)
  if (params?.page) searchParams.set("page", `${params.page}`)
  if (params?.pageSize) searchParams.set("pageSize", `${params.pageSize}`)
  const query = searchParams.toString() ? `?${searchParams.toString()}` : ""
  const response = await adminRequest<AdminListResponse<AdminRiderSummary>>(`/admin/riders${query}`)
  return response.data
}

export async function getAdminLiveMap() {
  const response = await adminRequest<AdminLiveMapSnapshot>("/admin/live-map")
  return response.data
}

export async function getAdminRider(riderId: string) {
  const response = await adminRequest<AdminRiderDetails>(`/admin/riders/${riderId}`)
  return response.data
}

export async function listAdminRestaurants(params?: {
  search?: string
  visibility?: "all" | "visible" | "hidden"
  runtime?: "all" | "online" | "offline"
  sortBy?: "newestUpdated" | "mostOrders" | "highestRating" | "completionHigh"
  page?: number
  pageSize?: number
}) {
  const searchParams = new URLSearchParams()
  if (params?.search) {
    searchParams.set("search", params.search)
  }
  if (params?.visibility && params.visibility !== "all") {
    searchParams.set("visibility", params.visibility)
  }
  if (params?.runtime && params.runtime !== "all") {
    searchParams.set("runtime", params.runtime)
  }
  if (params?.sortBy) {
    searchParams.set("sortBy", params.sortBy)
  }
  if (params?.page) {
    searchParams.set("page", `${params.page}`)
  }
  if (params?.pageSize) {
    searchParams.set("pageSize", `${params.pageSize}`)
  }
  const query = searchParams.toString() ? `?${searchParams.toString()}` : ""
  const response = await adminRequest<AdminListResponse<AdminRestaurantSummary>>(
    `/admin/restaurants${query}`
  )
  return response.data
}

export async function listAdminCustomers(params?: {
  search?: string
  status?: "all" | "active" | "suspended" | "locked"
  requestStatus?: "all" | "pending" | "cancelled" | "reviewed" | "completed" | "none"
  sortBy?: "newest" | "recentLogin" | "mostOrders" | "highestSpend"
  page?: number
  pageSize?: number
}) {
  const searchParams = new URLSearchParams()
  if (params?.search) searchParams.set("search", params.search)
  if (params?.status && params.status !== "all") searchParams.set("status", params.status)
  if (params?.requestStatus && params.requestStatus !== "all") {
    searchParams.set("requestStatus", params.requestStatus)
  }
  if (params?.sortBy) searchParams.set("sortBy", params.sortBy)
  if (params?.page) searchParams.set("page", `${params.page}`)
  if (params?.pageSize) searchParams.set("pageSize", `${params.pageSize}`)
  const query = searchParams.toString() ? `?${searchParams.toString()}` : ""
  const response = await adminRequest<AdminListResponse<AdminCustomerSummary>>(
    `/admin/customers${query}`
  )
  return response.data
}

export async function getAdminCustomer(
  customerId: string,
  params?: {
    preset?: AdminRestaurantOrderDateFilterPreset
    from?: string
    to?: string
  }
) {
  const searchParams = new URLSearchParams()
  if (params?.preset) searchParams.set("preset", params.preset)
  if (params?.from) searchParams.set("from", params.from)
  if (params?.to) searchParams.set("to", params.to)
  const query = searchParams.toString() ? `?${searchParams.toString()}` : ""
  const response = await adminRequest<AdminCustomerDetails>(
    `/admin/customers/${customerId}${query}`
  )
  return response.data
}

export async function listAdminCustomerOrders(
  customerId: string,
  params?: {
    preset?: AdminRestaurantOrderDateFilterPreset
    from?: string
    to?: string
    restaurantId?: string
    status?: "all" | "live" | "delivered" | "cancelled"
    search?: string
    sortBy?: "newest" | "oldest" | "highestValue"
    page?: number
    pageSize?: number
  }
) {
  const searchParams = new URLSearchParams()
  if (params?.preset) searchParams.set("preset", params.preset)
  if (params?.from) searchParams.set("from", params.from)
  if (params?.to) searchParams.set("to", params.to)
  if (params?.restaurantId) searchParams.set("restaurantId", params.restaurantId)
  if (params?.status && params.status !== "all") searchParams.set("status", params.status)
  if (params?.search) searchParams.set("search", params.search)
  if (params?.sortBy) searchParams.set("sortBy", params.sortBy)
  if (params?.page) searchParams.set("page", `${params.page}`)
  if (params?.pageSize) searchParams.set("pageSize", `${params.pageSize}`)
  const query = searchParams.toString() ? `?${searchParams.toString()}` : ""
  const response = await adminRequest<{
    items: AdminCustomerOrderHistoryItem[]
    total: number
    page: number
    pageSize: number
    pageCount: number
  }>(`/admin/customers/${customerId}/orders${query}`)
  return response.data
}

export async function getAdminOrder(orderId: string) {
  const response = await adminRequest<AdminOrderDetails>(`/admin/orders/${orderId}`)
  return response.data
}

export async function listAdminOrdersMonitor(params?: {
  scope?: "all" | "live" | "stale"
}) {
  const searchParams = new URLSearchParams()
  if (params?.scope && params.scope !== "all") {
    searchParams.set("scope", params.scope)
  }
  const query = searchParams.toString() ? `?${searchParams.toString()}` : ""
  const response = await adminRequest<AdminOrdersMonitorResponse>(`/admin/orders-monitor${query}`)
  return response.data
}

export async function listAdminRidersAssignmentOptions() {
  const response = await adminRequest<AdminRiderAssignmentOption[]>("/admin/riders-assignment-options")
  return response.data
}

export async function assignAdminOrderRider(params: { orderId: string; riderId: string }) {
  const response = await adminRequest<{
    id: string
    orderNumber: string
    riderId: string
    riderName: string
    assignmentSource?: "manual_admin" | "auto_dispatch"
  }>(`/admin/orders/${params.orderId}/assign-rider`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify({ riderId: params.riderId }),
  })
  return response.data
}

export async function getAdminDispatchSettings() {
  const response = await adminRequest<AdminDispatchSettings>("/admin/dispatch-settings")
  return response.data
}

export async function updateAdminDispatchSettings(
  settings: Omit<AdminDispatchSettings, "metrics" | "recentLogs">
) {
  const response = await adminRequest<AdminDispatchSettings>("/admin/dispatch-settings", {
    method: "PATCH",
    headers: {
      "content-type": "application/json"
    },
    body: JSON.stringify(settings)
  })
  return response.data
}

export async function runAdminAutoDispatch() {
  const response = await adminRequest<{
    assigned: number
    scanned: number
    skipped: number
    reason: string
  }>("/admin/dispatch/run", {
    method: "POST"
  })
  return response.data
}

export async function updateAdminCustomerStatus(params: {
  customerId: string
  status: "active" | "suspended" | "locked"
  note?: string
}) {
  const response = await adminRequest<AdminCustomerStatusUpdate>(
    `/admin/customers/${params.customerId}/status`,
    {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        status: params.status,
        note: params.note,
      }),
    }
  )
  return response.data
}

export async function getAdminRestaurant(
  restaurantId: string,
  params?: {
    preset?: AdminRestaurantOrderDateFilterPreset
    from?: string
    to?: string
  }
) {
  const searchParams = new URLSearchParams()
  if (params?.preset) {
    searchParams.set("preset", params.preset)
  }
  if (params?.from) {
    searchParams.set("from", params.from)
  }
  if (params?.to) {
    searchParams.set("to", params.to)
  }
  const query = searchParams.toString() ? `?${searchParams.toString()}` : ""
  const response = await adminRequest<AdminRestaurantDetails>(
    `/admin/restaurants/${restaurantId}${query}`
  )
  return response.data
}

export async function listAdminRestaurantOrders(
  restaurantId: string,
  params?: {
    preset?: AdminRestaurantOrderDateFilterPreset
    from?: string
    to?: string
    status?: "all" | "live" | "delivered" | "cancelled"
    paymentMethod?: string
    search?: string
    sortBy?: "newest" | "oldest" | "highestValue"
    page?: number
    pageSize?: number
  }
) {
  const searchParams = new URLSearchParams()
  if (params?.preset) searchParams.set("preset", params.preset)
  if (params?.from) searchParams.set("from", params.from)
  if (params?.to) searchParams.set("to", params.to)
  if (params?.status && params.status !== "all") searchParams.set("status", params.status)
  if (params?.paymentMethod && params.paymentMethod !== "all") {
    searchParams.set("paymentMethod", params.paymentMethod)
  }
  if (params?.search) searchParams.set("search", params.search)
  if (params?.sortBy) searchParams.set("sortBy", params.sortBy)
  if (params?.page) searchParams.set("page", `${params.page}`)
  if (params?.pageSize) searchParams.set("pageSize", `${params.pageSize}`)
  const query = searchParams.toString() ? `?${searchParams.toString()}` : ""
  const response = await adminRequest<{
    items: AdminRestaurantOrderHistoryItem[]
    total: number
    page: number
    pageSize: number
    pageCount: number
  }>(`/admin/restaurants/${restaurantId}/orders${query}`)
  return response.data
}

export async function updateAdminRestaurantVisibility(params: {
  restaurantId: string
  isVisible: boolean
}) {
  const response = await adminRequest<AdminRestaurantVisibilityUpdate>(
    `/admin/restaurants/${params.restaurantId}/visibility`,
    {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        isVisible: params.isVisible,
      }),
    }
  )
  return response.data
}

export async function updateAdminRestaurantMerchandising(params: {
  restaurantId: string
  isFeatured: boolean
  featuredPosition: number | null
}) {
  const response = await adminRequest<AdminRestaurantMerchandisingUpdate>(
    `/admin/restaurants/${params.restaurantId}/merchandising`,
    {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        isFeatured: params.isFeatured,
        featuredPosition: params.featuredPosition,
      }),
    }
  )
  return response.data
}

export async function listAdminRiderAssignmentCandidates() {
  const response = await adminRequest<AdminRiderAssignmentCandidate[]>(
    "/admin/orders/assignment-candidates"
  )
  return response.data
}

export async function assignAdminRider(params: { orderId: string; riderId: string }) {
  const response = await adminRequest<{
    id: string
    orderNumber: string
    riderId: string
    riderName: string
  }>(`/admin/orders/${params.orderId}/assign-rider`, {
    method: "POST",
    headers: {
      "content-type": "application/json"
    },
    body: JSON.stringify({ riderId: params.riderId })
  })
  return response.data
}

export async function updateAdminRiderAvailability(params: {
  riderId: string
  isAvailableForAssignments: boolean
}) {
  const response = await adminRequest<{
    id: string
    isAvailableForAssignments: boolean
  }>(`/admin/riders/${params.riderId}/availability`, {
    method: "PATCH",
    headers: {
      "content-type": "application/json"
    },
    body: JSON.stringify({
      isAvailableForAssignments: params.isAvailableForAssignments
    })
  })
  return response.data
}

export async function getPlatformContent() {
  const response = await adminRequest<PlatformContentEditorResponse>("/admin/platform-content")
  return response.data
}

export async function updatePlatformContent(content: PlatformContent) {
  const response = await adminRequest<PlatformContentEditorResponse>("/admin/platform-content", {
    method: "PUT",
    headers: {
      "content-type": "application/json"
    },
    body: JSON.stringify(content)
  })
  return response.data
}

export async function rollbackPlatformContent(updatedAt: string) {
  const response = await adminRequest<PlatformContentEditorResponse>(
    "/admin/platform-content/rollback",
    {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({ updatedAt })
    }
  )
  return response.data
}
