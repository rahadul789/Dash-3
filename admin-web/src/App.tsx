import { useEffect, useMemo, useRef, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  BadgeAlert,
  Bell,
  CircleAlert,
  Eye,
  Loader2,
  LogOut,
  Radio,
  RefreshCw,
  ShieldCheck,
  ShieldX,
  Truck,
} from "lucide-react"
import { io, type Socket } from "socket.io-client"

import {
  assignAdminOrderRider,
  bootstrapAdmin,
  getPlatformContent,
  listCustomerAccountRequests,
  listAdminOrdersMonitor,
  listAdminRidersAssignmentOptions,
  listReviewCases,
  listSupportCases,
  logoutAdmin,
  rejectReviewCase,
  replySupportCase,
  reviewCustomerAccountRequest,
  startReviewCase,
  approveReviewCase,
  getAdminOrder,
  getAdminDispatchSettings,
  type ReviewCase,
  type SupportCaseStatus,
  runAdminAutoDispatch,
  updateAdminDispatchSettings,
  updatePlatformContent,
  type PlatformContent,
} from "@/lib/admin-api"
import {
  clearAdminSession,
  getAdminProfile,
  getAdminRefreshToken,
  setAdminSession,
  type AdminProfile,
} from "@/lib/admin-session"
import { adminRequest, getApiBaseUrl } from "@/lib/api"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

type StatusFilter = "all" | ReviewCase["status"]
type SupportFilter = "all" | SupportCaseStatus
type AccountRequestStatusFilter = "all" | "pending" | "cancelled" | "reviewed" | "completed"
type AccountRequestTypeFilter = "all" | "deactivate" | "delete"
type OrdersMonitorFilter = "all" | "live" | "stale"
type AdminNotificationTone = "success" | "warning" | "error" | "info"
type AdminNotificationItem = {
  id: string
  title: string
  description: string
  tone: AdminNotificationTone
  createdAt: string
  read: boolean
}

function formatDate(value?: string | null) {
  if (!value) return "—"
  return new Date(value).toLocaleString()
}

function formatRelativeTime(value: string) {
  const timestamp = new Date(value).getTime()
  if (Number.isNaN(timestamp)) return "Just now"
  const deltaSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000))
  if (deltaSeconds < 60) return "Just now"
  if (deltaSeconds < 3600) return `${Math.floor(deltaSeconds / 60)}m ago`
  if (deltaSeconds < 86400) return `${Math.floor(deltaSeconds / 3600)}h ago`
  return `${Math.floor(deltaSeconds / 86400)}d ago`
}

function notificationToneClass(tone: AdminNotificationTone) {
  switch (tone) {
    case "success":
      return "bg-emerald-50 text-emerald-700 ring-emerald-200"
    case "warning":
      return "bg-amber-50 text-amber-700 ring-amber-200"
    case "error":
      return "bg-rose-50 text-rose-700 ring-rose-200"
    default:
      return "bg-sky-50 text-sky-700 ring-sky-200"
  }
}

function reviewBadgeClass(status: ReviewCase["status"]) {
  switch (status) {
    case "approved":
      return "border-emerald-200 bg-emerald-50 text-emerald-700"
    case "rejected":
      return "border-rose-200 bg-rose-50 text-rose-700"
    case "under_review":
      return "border-sky-200 bg-sky-50 text-sky-700"
    default:
      return "border-amber-200 bg-amber-50 text-amber-700"
  }
}

function requestBadgeClass(status?: string | null) {
  switch (status) {
    case "completed":
    case "reviewed":
      return "border-emerald-200 bg-emerald-50 text-emerald-700"
    case "cancelled":
      return "border-slate-200 bg-slate-100 text-slate-700"
    default:
      return "border-amber-200 bg-amber-50 text-amber-700"
  }
}

function trackingBadgeClass(state?: "live" | "stale" | "unavailable") {
  switch (state) {
    case "live":
      return "border-emerald-200 bg-emerald-50 text-emerald-700"
    case "stale":
      return "border-amber-200 bg-amber-50 text-amber-700"
    default:
      return "border-slate-200 bg-slate-100 text-slate-700"
  }
}

function dispatchOutcomeBadgeClass(outcome?: "assigned" | "reassigned" | "no_match" | "skipped") {
  switch (outcome) {
    case "assigned":
    case "reassigned":
      return "border-emerald-200 bg-emerald-50 text-emerald-700"
    case "no_match":
      return "border-rose-200 bg-rose-50 text-rose-700"
    default:
      return "border-slate-200 bg-slate-100 text-slate-700"
  }
}

function assignmentAckBadgeClass(
  state?: "not_applicable" | "not_assigned" | "awaiting" | "acknowledged" | "timed_out"
) {
  switch (state) {
    case "timed_out":
      return "border-rose-200 bg-rose-50 text-rose-700"
    case "awaiting":
      return "border-amber-200 bg-amber-50 text-amber-700"
    case "acknowledged":
      return "border-emerald-200 bg-emerald-50 text-emerald-700"
    default:
      return "border-slate-200 bg-slate-100 text-slate-700"
  }
}

function ownerAcceptanceBadgeClass(state?: "not_applicable" | "awaiting" | "timed_out") {
  switch (state) {
    case "timed_out":
      return "border-rose-200 bg-rose-50 text-rose-700"
    case "awaiting":
      return "border-amber-200 bg-amber-50 text-amber-700"
    default:
      return "border-slate-200 bg-slate-100 text-slate-700"
  }
}

export default function App() {
  const queryClient = useQueryClient()
  const supportSocketRef = useRef<Socket | null>(null)
  const supportTypingTimeoutsRef = useRef<Record<string, number>>({})
  const [adminProfile, setAdminProfile] = useState<AdminProfile | null>(() => getAdminProfile())
  const [email, setEmail] = useState("admin@example.com")
  const [password, setPassword] = useState("")
  const [authError, setAuthError] = useState("")

  const [reviewFilter, setReviewFilter] = useState<StatusFilter>("all")
  const [supportFilter, setSupportFilter] = useState<SupportFilter>("all")
  const [accountRequestStatusFilter, setAccountRequestStatusFilter] =
    useState<AccountRequestStatusFilter>("pending")
  const [accountRequestTypeFilter, setAccountRequestTypeFilter] =
    useState<AccountRequestTypeFilter>("all")
  const [ordersMonitorFilter, setOrdersMonitorFilter] = useState<OrdersMonitorFilter>("all")

  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({})
  const [supportReplies, setSupportReplies] = useState<Record<string, string>>({})
  const [supportReplyStatuses, setSupportReplyStatuses] = useState<Record<string, SupportCaseStatus>>({})
  const [requestNotes, setRequestNotes] = useState<Record<string, string>>({})
  const [selectedRidersByOrder, setSelectedRidersByOrder] = useState<Record<string, string>>({})
  const [selectedOrderId, setSelectedOrderId] = useState("")
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [notifications, setNotifications] = useState<AdminNotificationItem[]>([])
  const [dispatchDraft, setDispatchDraft] = useState<null | {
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
  }>(null)
  const [platformContentDraft, setPlatformContentDraft] = useState<PlatformContent | null>(null)
  const previousSummaryRef = useRef<{
    delayedOwnerAcceptance: number
    staleTrips: number
    surgeTrips: number
    unacknowledgedAssignments: number
  } | null>(null)

  const pushNotification = (notification: Omit<AdminNotificationItem, "id" | "createdAt" | "read">) => {
    setNotifications((current) => [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        createdAt: new Date().toISOString(),
        read: false,
        ...notification,
      },
      ...current,
    ].slice(0, 24))
  }

  useEffect(() => {
    if (!adminProfile) {
      supportSocketRef.current?.disconnect()
      supportSocketRef.current = null
      return
    }

    const socketUrl = getApiBaseUrl().replace(/\/api\/v1\/?$/, "")
    const socket = io(socketUrl, {
      transports: ["websocket"],
      withCredentials: true,
    })
    socket.on("connect", () => {
      socket.emit("admin:join", "ops")
    })
    supportSocketRef.current = socket

    return () => {
      socket.disconnect()
      supportSocketRef.current = null
      Object.values(supportTypingTimeoutsRef.current).forEach((timeoutId) => {
        window.clearTimeout(timeoutId)
      })
      supportTypingTimeoutsRef.current = {}
    }
  }, [adminProfile])

  function emitSupportTyping(caseId: string, customerId: string, isTyping: boolean) {
    supportSocketRef.current?.emit("admin:support-typing", {
      caseId,
      customerId,
      isTyping,
      adminName: adminProfile?.fullName || "Support team",
    })
  }

  const signInMutation = useMutation({
    mutationFn: async () => {
      const response = await adminRequest<{
        accessToken: string
        refreshToken: string
        admin: AdminProfile
      }>("/admin/auth/signin", {
        method: "POST",
        skipAuth: true,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      })
      return response.data
    },
    onSuccess: (data) => {
      setAdminSession(data)
      setAdminProfile(data.admin)
      setAuthError("")
    },
    onError: (error) => {
      setAuthError(error instanceof Error ? error.message : "Sign in failed")
    },
  })

  const bootstrapMutation = useMutation({
    mutationFn: bootstrapAdmin,
  })

  const logoutMutation = useMutation({
    mutationFn: async () => {
      const refreshToken = getAdminRefreshToken()
      if (!refreshToken) return
      await logoutAdmin(refreshToken)
    },
    onSettled: () => {
      clearAdminSession()
      setAdminProfile(null)
    },
  })

  const reviewCasesQuery = useQuery({
    queryKey: ["admin-review-cases", reviewFilter],
    queryFn: () => listReviewCases(reviewFilter === "all" ? undefined : reviewFilter),
    enabled: Boolean(adminProfile),
  })

  const supportCasesQuery = useQuery({
    queryKey: ["admin-support-cases", supportFilter],
    queryFn: () => listSupportCases(supportFilter === "all" ? undefined : supportFilter),
    enabled: Boolean(adminProfile),
  })

  const accountRequestsQuery = useQuery({
    queryKey: ["admin-account-requests", accountRequestStatusFilter, accountRequestTypeFilter],
    queryFn: () =>
      listCustomerAccountRequests({
        status: accountRequestStatusFilter === "all" ? undefined : accountRequestStatusFilter,
        type: accountRequestTypeFilter === "all" ? undefined : accountRequestTypeFilter,
      }),
    enabled: Boolean(adminProfile),
  })

  const ordersMonitorQuery = useQuery({
    queryKey: ["admin-orders-monitor", ordersMonitorFilter],
    queryFn: () => listAdminOrdersMonitor({ scope: ordersMonitorFilter }),
    enabled: Boolean(adminProfile),
  })

  const dispatchSettingsQuery = useQuery({
    queryKey: ["admin-dispatch-settings"],
    queryFn: getAdminDispatchSettings,
    enabled: Boolean(adminProfile),
  })

  const platformContentQuery = useQuery({
    queryKey: ["admin-platform-content"],
    queryFn: getPlatformContent,
    enabled: Boolean(adminProfile),
  })

  const riderAssignmentOptionsQuery = useQuery({
    queryKey: ["admin-rider-assignment-options"],
    queryFn: listAdminRidersAssignmentOptions,
    enabled: Boolean(adminProfile),
  })

  const selectedOrderQuery = useQuery({
    queryKey: ["admin-order-monitor-detail", selectedOrderId],
    queryFn: () => getAdminOrder(selectedOrderId),
    enabled: Boolean(adminProfile && selectedOrderId),
  })

  const refreshAll = () => {
    void Promise.all([
      reviewCasesQuery.refetch(),
      supportCasesQuery.refetch(),
      accountRequestsQuery.refetch(),
      ordersMonitorQuery.refetch(),
      riderAssignmentOptionsQuery.refetch(),
      dispatchSettingsQuery.refetch(),
      platformContentQuery.refetch(),
    ])
  }

  const startReviewMutation = useMutation({
    mutationFn: startReviewCase,
    onSuccess: () => void reviewCasesQuery.refetch(),
  })

  const approveReviewMutation = useMutation({
    mutationFn: approveReviewCase,
    onSuccess: () => void reviewCasesQuery.refetch(),
  })

  const rejectReviewMutation = useMutation({
    mutationFn: async (reviewCaseId: string) =>
      rejectReviewCase({
        reviewCaseId,
        reviewNote: rejectNotes[reviewCaseId]?.trim() || "Rejected by admin",
        reviewIssues: [],
      }),
    onSuccess: (_data, reviewCaseId) => {
      setRejectNotes((current) => ({ ...current, [reviewCaseId]: "" }))
      void reviewCasesQuery.refetch()
    },
  })

  const supportReplyMutation = useMutation({
    mutationFn: async (supportCaseId: string) =>
      replySupportCase({
        supportCaseId,
        message: supportReplies[supportCaseId]?.trim() || "Updated by admin",
        status: supportReplyStatuses[supportCaseId] ?? "in_progress",
      }),
    onSuccess: (_data, supportCaseId) => {
      setSupportReplies((current) => ({ ...current, [supportCaseId]: "" }))
      void supportCasesQuery.refetch()
    },
  })

  const reviewAccountRequestMutation = useMutation({
    mutationFn: async (params: { customerId: string; decision: "approve" | "reject" }) =>
      reviewCustomerAccountRequest({
        customerId: params.customerId,
        decision: params.decision,
        reviewNote: requestNotes[params.customerId]?.trim() || undefined,
      }),
    onSuccess: (_data, params) => {
      setRequestNotes((current) => ({ ...current, [params.customerId]: "" }))
      void accountRequestsQuery.refetch()
      void queryClient.invalidateQueries({ queryKey: ["admin-account-requests"] })
    },
  })

  const assignRiderMutation = useMutation({
    mutationFn: assignAdminOrderRider,
    onSuccess: (data, params) => {
      setSelectedRidersByOrder((current) => ({ ...current, [params.orderId]: "" }))
      pushNotification({
        title: params.orderId === selectedOrderId ? "Order assignment updated" : "Rider assigned",
        description: `${data.riderName} is now handling ${data.orderNumber}.`,
        tone: "success",
      })
      void ordersMonitorQuery.refetch()
      void riderAssignmentOptionsQuery.refetch()
    },
    onError: (error) => {
      pushNotification({
        title: "Assignment failed",
        description: error instanceof Error ? error.message : "Could not assign rider right now.",
        tone: "error",
      })
    },
  })

  const updateDispatchMutation = useMutation({
    mutationFn: updateAdminDispatchSettings,
    onSuccess: () => {
      setDispatchDraft(null)
      pushNotification({
        title: "Dispatch settings updated",
        description: "Automatic assignment rules were saved successfully.",
        tone: "success",
      })
      void dispatchSettingsQuery.refetch()
      void ordersMonitorQuery.refetch()
    },
    onError: (error) => {
      pushNotification({
        title: "Dispatch settings failed",
        description: error instanceof Error ? error.message : "Could not update dispatch settings.",
        tone: "error",
      })
    }
  })

  const updatePlatformContentMutation = useMutation({
    mutationFn: updatePlatformContent,
    onSuccess: (data) => {
      setPlatformContentDraft(data.content)
      void queryClient.invalidateQueries({ queryKey: ["admin-platform-content"] })
      pushNotification({
        title: "Customer home updated",
        description: "Home banner settings were saved successfully.",
        tone: "success",
      })
    },
    onError: (error) => {
      pushNotification({
        title: "Banner update failed",
        description: error instanceof Error ? error.message : "Could not save customer home settings.",
        tone: "error",
      })
    },
  })

  const runAutoDispatchMutation = useMutation({
    mutationFn: runAdminAutoDispatch,
    onSuccess: (data) => {
      pushNotification({
        title: "Auto dispatch completed",
        description:
          data.assigned > 0
            ? `Assigned ${data.assigned} order${data.assigned === 1 ? "" : "s"} automatically.`
            : "No eligible order needed a fresh auto assignment right now.",
        tone: data.assigned > 0 ? "success" : "info",
      })
      void ordersMonitorQuery.refetch()
      void riderAssignmentOptionsQuery.refetch()
      void dispatchSettingsQuery.refetch()
    },
    onError: (error) => {
      pushNotification({
        title: "Auto dispatch failed",
        description: error instanceof Error ? error.message : "Auto dispatch could not run right now.",
        tone: "error",
      })
    }
  })

  const dispatchForm = dispatchDraft ?? {
    autoAssignmentEnabled: dispatchSettingsQuery.data?.autoAssignmentEnabled ?? true,
    autoReassignTimedOutOrders: dispatchSettingsQuery.data?.autoReassignTimedOutOrders ?? true,
    algorithm: dispatchSettingsQuery.data?.algorithm ?? "nearest_eligible_balanced",
    ownerAcceptanceTimeoutMinutes: dispatchSettingsQuery.data?.ownerAcceptanceTimeoutMinutes ?? 5,
    maxActiveOrdersPerRider: dispatchSettingsQuery.data?.maxActiveOrdersPerRider ?? 3,
    staleLocationCutoffMinutes: dispatchSettingsQuery.data?.staleLocationCutoffMinutes ?? 20,
    assignmentTimeoutMinutes: dispatchSettingsQuery.data?.assignmentTimeoutMinutes ?? 8,
    retryCooldownMinutes: dispatchSettingsQuery.data?.retryCooldownMinutes ?? 3,
    surgeReadyOrderThreshold: dispatchSettingsQuery.data?.surgeReadyOrderThreshold ?? 4,
    surgeUnassignedOrderThreshold: dispatchSettingsQuery.data?.surgeUnassignedOrderThreshold ?? 2,
  }
  const platformContentForm = platformContentDraft ?? platformContentQuery.data?.content ?? null

  const summary = useMemo(
    () => ({
      reviewCases: reviewCasesQuery.data?.length ?? 0,
      supportCases: supportCasesQuery.data?.length ?? 0,
      accountRequests: accountRequestsQuery.data?.length ?? 0,
      delayedOwnerAcceptance: ordersMonitorQuery.data?.summary.delayedOwnerAcceptance ?? 0,
      staleTrips: ordersMonitorQuery.data?.summary.staleTracking ?? 0,
      surgeTrips: ordersMonitorQuery.data?.summary.unassignedReady ?? 0,
      unacknowledgedAssignments: ordersMonitorQuery.data?.summary.unacknowledgedAssignments ?? 0,
    }),
    [
      accountRequestsQuery.data?.length,
      ordersMonitorQuery.data?.summary.delayedOwnerAcceptance,
      ordersMonitorQuery.data?.summary.staleTracking,
      ordersMonitorQuery.data?.summary.unassignedReady,
      ordersMonitorQuery.data?.summary.unacknowledgedAssignments,
      reviewCasesQuery.data?.length,
      supportCasesQuery.data?.length,
    ]
  )

  const unreadNotifications = useMemo(
    () => notifications.filter((item) => !item.read),
    [notifications]
  )

  useEffect(() => {
    if (!adminProfile || !ordersMonitorQuery.data) return

    const previous = previousSummaryRef.current
    const nextNotifications: Array<Omit<AdminNotificationItem, "id" | "createdAt" | "read">> = []
    if (previous) {
      if (summary.delayedOwnerAcceptance > previous.delayedOwnerAcceptance) {
        nextNotifications.push({
          title: "Restaurant response delayed",
          description: `${summary.delayedOwnerAcceptance} order${summary.delayedOwnerAcceptance === 1 ? " is" : "s are"} still waiting for restaurant confirmation.`,
          tone: "warning",
        })
      }

      if (summary.unacknowledgedAssignments > previous.unacknowledgedAssignments) {
        nextNotifications.push({
          title: "Rider response overdue",
          description: `${summary.unacknowledgedAssignments} order${summary.unacknowledgedAssignments === 1 ? " is" : "s are"} waiting for rider acknowledgement.`,
          tone: "warning",
        })
      }

      if (summary.staleTrips > previous.staleTrips) {
        nextNotifications.push({
          title: "Tracking needs attention",
          description: `${summary.staleTrips} trip${summary.staleTrips === 1 ? " has" : "s have"} stale rider tracking.`,
          tone: "warning",
        })
      }

      if (summary.surgeTrips > previous.surgeTrips) {
        nextNotifications.push({
          title: "Dispatch pressure increased",
          description: `${summary.surgeTrips} ready order${summary.surgeTrips === 1 ? " is" : "s are"} still unassigned.`,
          tone: "error",
        })
      }
    }

    previousSummaryRef.current = {
      delayedOwnerAcceptance: summary.delayedOwnerAcceptance,
      staleTrips: summary.staleTrips,
      surgeTrips: summary.surgeTrips,
      unacknowledgedAssignments: summary.unacknowledgedAssignments,
    }

    if (!nextNotifications.length) return

    const timeoutId = window.setTimeout(() => {
      setNotifications((current) => [
        ...nextNotifications.map((notification, index) => ({
          id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`,
          createdAt: new Date().toISOString(),
          read: false,
          ...notification,
        })),
        ...current,
      ].slice(0, 24))
    }, 0)

    return () => window.clearTimeout(timeoutId)
  }, [
    adminProfile,
    ordersMonitorQuery.data,
    summary.delayedOwnerAcceptance,
    summary.staleTrips,
    summary.surgeTrips,
    summary.unacknowledgedAssignments,
  ])

  const markAllNotificationsRead = () => {
    setNotifications((current) => current.map((item) => ({ ...item, read: true })))
  }

  const handleNotificationClick = (notificationId: string) => {
    setNotificationsOpen(false)
    setNotifications((current) =>
      current.map((item) =>
        item.id === notificationId
          ? {
              ...item,
              read: true,
            }
          : item
      )
    )
  }

  if (!adminProfile) {
    return (
      <div className="min-h-screen bg-slate-50 p-6">
        <div className="mx-auto max-w-md">
          <Card className="rounded-3xl border-slate-200 shadow-sm">
            <CardHeader>
              <CardTitle className="text-2xl">Admin Sign In</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Email</label>
                <Input value={email} onChange={(event) => setEmail(event.target.value)} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Password</label>
                <Input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </div>
              {authError ? <p className="text-sm text-rose-600">{authError}</p> : null}
              <div className="flex gap-3">
                <Button
                  className="flex-1"
                  disabled={signInMutation.isPending}
                  onClick={() => signInMutation.mutate()}
                >
                  {signInMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : "Sign in"}
                </Button>
                <Button
                  variant="outline"
                  disabled={bootstrapMutation.isPending}
                  onClick={() => bootstrapMutation.mutate()}
                >
                  {bootstrapMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : "Bootstrap"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold text-slate-900">Admin Console</h1>
            <p className="text-sm text-slate-600">
              Minimal admin base kept for reviews, support, and customer account requests.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Popover open={notificationsOpen} onOpenChange={setNotificationsOpen}>
              <PopoverTrigger asChild>
                <button className="relative flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50">
                  <Bell className="size-4" />
                  {unreadNotifications.length > 0 ? (
                    <span className="absolute -top-1 -right-1 inline-flex min-w-5 items-center justify-center rounded-full bg-sky-600 px-1 text-[10px] font-semibold text-white">
                      {unreadNotifications.length > 9 ? "9+" : unreadNotifications.length}
                    </span>
                  ) : null}
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-[380px] p-0">
                <div className="border-b px-4 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="font-medium text-slate-900">Notifications</div>
                      <div className="text-xs text-slate-500">
                        {unreadNotifications.length} unread
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={markAllNotificationsRead}
                      disabled={unreadNotifications.length === 0}
                    >
                      Read all
                    </Button>
                  </div>
                </div>
                <ScrollArea className="h-[360px]">
                  <div className="space-y-3 p-4">
                    {notifications.length > 0 ? (
                      notifications.map((notification) => (
                        <button
                          key={notification.id}
                          type="button"
                          onClick={() => handleNotificationClick(notification.id)}
                          className="flex w-full items-start gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-left transition hover:bg-slate-50"
                        >
                          <div
                            className={`mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl ring-1 ${notificationToneClass(
                              notification.tone
                            )}`}
                          >
                            {notification.tone === "success" ? (
                              <ShieldCheck className="size-4" />
                            ) : notification.tone === "error" ? (
                              <ShieldX className="size-4" />
                            ) : notification.tone === "warning" ? (
                              <BadgeAlert className="size-4" />
                            ) : (
                              <CircleAlert className="size-4" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="font-medium text-slate-900">{notification.title}</div>
                              {!notification.read ? (
                                <span className="mt-1 inline-block h-2 w-2 rounded-full bg-sky-500" />
                              ) : null}
                            </div>
                            <div className="mt-1 text-sm text-slate-600">{notification.description}</div>
                            <div className="mt-2 text-xs text-slate-500">
                              {formatRelativeTime(notification.createdAt)}
                            </div>
                          </div>
                        </button>
                      ))
                    ) : (
                      <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">
                        No notifications yet. Dispatch events and workflow updates will appear here.
                      </div>
                    )}
                  </div>
                </ScrollArea>
              </PopoverContent>
            </Popover>
            <Button variant="outline" onClick={refreshAll}>
              <RefreshCw className="size-4" />
              Refresh
            </Button>
            <Button variant="outline" onClick={() => logoutMutation.mutate()}>
              <LogOut className="size-4" />
              Log out
            </Button>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-7">
          <Card className="rounded-3xl">
            <CardContent className="p-6">
              <div className="text-sm text-slate-500">Review cases</div>
              <div className="mt-2 text-3xl font-semibold text-slate-900">{summary.reviewCases}</div>
            </CardContent>
          </Card>
          <Card className="rounded-3xl">
            <CardContent className="p-6">
              <div className="text-sm text-slate-500">Support cases</div>
              <div className="mt-2 text-3xl font-semibold text-slate-900">{summary.supportCases}</div>
            </CardContent>
          </Card>
          <Card className="rounded-3xl">
            <CardContent className="p-6">
              <div className="text-sm text-slate-500">Customer requests</div>
              <div className="mt-2 text-3xl font-semibold text-slate-900">{summary.accountRequests}</div>
            </CardContent>
          </Card>
          <Card className="rounded-3xl">
            <CardContent className="p-6">
              <div className="text-sm text-slate-500">Stale tracking trips</div>
              <div className="mt-2 text-3xl font-semibold text-slate-900">{summary.staleTrips}</div>
            </CardContent>
          </Card>
          <Card className="rounded-3xl border-amber-200 bg-amber-50">
            <CardContent className="p-6">
              <div className="text-sm text-amber-700">Restaurant delayed</div>
              <div className="mt-2 text-3xl font-semibold text-amber-900">
                {summary.delayedOwnerAcceptance}
              </div>
            </CardContent>
          </Card>
          <Card className="rounded-3xl border-rose-200 bg-rose-50">
            <CardContent className="p-6">
              <div className="text-sm text-rose-700">Dispatch pressure</div>
              <div className="mt-2 text-3xl font-semibold text-rose-900">{summary.surgeTrips}</div>
            </CardContent>
          </Card>
          <Card className="rounded-3xl border-amber-200 bg-amber-50">
            <CardContent className="p-6">
              <div className="text-sm text-amber-700">No rider response</div>
              <div className="mt-2 text-3xl font-semibold text-amber-900">
                {summary.unacknowledgedAssignments}
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="rounded-3xl">
          <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <CardTitle className="flex items-center gap-2 text-xl">
              <BadgeAlert className="size-5 text-rose-600" />
              Auto Dispatch
            </CardTitle>
            <div className="flex items-center gap-2">
              {dispatchSettingsQuery.data?.metrics.surgeActive ? (
                <Badge variant="outline" className="border-rose-200 bg-rose-50 text-rose-700">
                  Surge active
                </Badge>
              ) : (
                <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700">
                  Stable
                </Badge>
              )}
              <Button variant="outline" onClick={() => runAutoDispatchMutation.mutate()} disabled={runAutoDispatchMutation.isPending}>
                {runAutoDispatchMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <Truck className="size-4" />}
                Run now
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {dispatchSettingsQuery.data?.metrics.surgeMessage ? (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {dispatchSettingsQuery.data.metrics.surgeMessage}
              </div>
            ) : null}
            <div className="grid gap-4 md:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-xs uppercase tracking-wide text-slate-500">Online riders</div>
                <div className="mt-2 text-2xl font-semibold text-slate-900">
                  {dispatchSettingsQuery.data?.metrics.onlineRiders ?? 0}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-xs uppercase tracking-wide text-slate-500">Ready orders</div>
                <div className="mt-2 text-2xl font-semibold text-slate-900">
                  {dispatchSettingsQuery.data?.metrics.readyOrders ?? 0}
                </div>
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
                <div className="text-xs uppercase tracking-wide text-amber-700">Waiting unassigned</div>
                <div className="mt-2 text-2xl font-semibold text-amber-900">
                  {dispatchSettingsQuery.data?.metrics.unassignedReadyOrders ?? 0}
                </div>
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
                <div className="text-xs uppercase tracking-wide text-amber-700">No rider response</div>
                <div className="mt-2 text-2xl font-semibold text-amber-900">
                  {ordersMonitorQuery.data?.summary.unacknowledgedAssignments ?? 0}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-xs uppercase tracking-wide text-slate-500">Algorithm</div>
                <div className="mt-2 text-sm font-semibold capitalize text-slate-900">
                  {dispatchForm.algorithm.replaceAll("_", " ")}
                </div>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-4">
              <label className="space-y-2 text-sm font-medium text-slate-700">
                <span>Auto assignment</span>
                <select
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  value={dispatchForm.autoAssignmentEnabled ? "enabled" : "disabled"}
                  onChange={(event) =>
                    setDispatchDraft({
                      ...dispatchForm,
                      autoAssignmentEnabled: event.target.value === "enabled",
                    })
                  }
                >
                  <option value="enabled">Enabled</option>
                  <option value="disabled">Disabled</option>
                </select>
              </label>
              <label className="space-y-2 text-sm font-medium text-slate-700">
                <span>Timed-out reassignment</span>
                <select
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  value={dispatchForm.autoReassignTimedOutOrders ? "enabled" : "disabled"}
                  onChange={(event) =>
                    setDispatchDraft({
                      ...dispatchForm,
                      autoReassignTimedOutOrders: event.target.value === "enabled",
                    })
                  }
                >
                  <option value="enabled">Enabled</option>
                  <option value="disabled">Disabled</option>
                </select>
              </label>
              <label className="space-y-2 text-sm font-medium text-slate-700">
                <span>Algorithm</span>
                <select
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  value={dispatchForm.algorithm}
                  onChange={(event) =>
                    setDispatchDraft({
                      ...dispatchForm,
                      algorithm: event.target.value as "nearest_eligible_balanced" | "least_loaded_first",
                    })
                  }
                >
                  <option value="nearest_eligible_balanced">Nearest eligible balanced</option>
                  <option value="least_loaded_first">Least loaded first</option>
                </select>
              </label>
              <label className="space-y-2 text-sm font-medium text-slate-700">
                <span>Max active orders per rider</span>
                <Input
                  type="number"
                  min={1}
                  max={20}
                  value={dispatchForm.maxActiveOrdersPerRider}
                  onChange={(event) =>
                    setDispatchDraft({
                      ...dispatchForm,
                      maxActiveOrdersPerRider: Number(event.target.value || 1),
                    })
                  }
                />
              </label>
              <label className="space-y-2 text-sm font-medium text-slate-700">
                <span>Owner acceptance timeout (minutes)</span>
                <Input
                  type="number"
                  min={1}
                  max={180}
                  value={dispatchForm.ownerAcceptanceTimeoutMinutes}
                  onChange={(event) =>
                    setDispatchDraft({
                      ...dispatchForm,
                      ownerAcceptanceTimeoutMinutes: Number(event.target.value || 1),
                    })
                  }
                />
              </label>
              <label className="space-y-2 text-sm font-medium text-slate-700">
                <span>Stale location cutoff (minutes)</span>
                <Input
                  type="number"
                  min={1}
                  max={180}
                  value={dispatchForm.staleLocationCutoffMinutes}
                  onChange={(event) =>
                    setDispatchDraft({
                      ...dispatchForm,
                      staleLocationCutoffMinutes: Number(event.target.value || 1),
                    })
                  }
                />
              </label>
              <label className="space-y-2 text-sm font-medium text-slate-700">
                <span>Assignment timeout (minutes)</span>
                <Input
                  type="number"
                  min={1}
                  max={180}
                  value={dispatchForm.assignmentTimeoutMinutes}
                  onChange={(event) =>
                    setDispatchDraft({
                      ...dispatchForm,
                      assignmentTimeoutMinutes: Number(event.target.value || 1),
                    })
                  }
                />
              </label>
              <label className="space-y-2 text-sm font-medium text-slate-700">
                <span>Retry cooldown (minutes)</span>
                <Input
                  type="number"
                  min={1}
                  max={60}
                  value={dispatchForm.retryCooldownMinutes}
                  onChange={(event) =>
                    setDispatchDraft({
                      ...dispatchForm,
                      retryCooldownMinutes: Number(event.target.value || 1),
                    })
                  }
                />
              </label>
              <label className="space-y-2 text-sm font-medium text-slate-700">
                <span>Surge threshold: ready orders</span>
                <Input
                  type="number"
                  min={1}
                  max={100}
                  value={dispatchForm.surgeReadyOrderThreshold}
                  onChange={(event) =>
                    setDispatchDraft({
                      ...dispatchForm,
                      surgeReadyOrderThreshold: Number(event.target.value || 1),
                    })
                  }
                />
              </label>
              <label className="space-y-2 text-sm font-medium text-slate-700">
                <span>Surge threshold: unassigned</span>
                <Input
                  type="number"
                  min={1}
                  max={100}
                  value={dispatchForm.surgeUnassignedOrderThreshold}
                  onChange={(event) =>
                    setDispatchDraft({
                      ...dispatchForm,
                      surgeUnassignedOrderThreshold: Number(event.target.value || 1),
                    })
                  }
                />
              </label>
            </div>

            <div className="flex justify-end">
              <Button onClick={() => updateDispatchMutation.mutate(dispatchForm)} disabled={updateDispatchMutation.isPending}>
                {updateDispatchMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
                Save dispatch settings
              </Button>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900">Recent dispatch decisions</div>
                  <div className="text-xs text-slate-500">Auto and manual assignment reasoning for quick audit.</div>
                </div>
                <Badge variant="outline">{dispatchSettingsQuery.data?.recentLogs.length ?? 0} logs</Badge>
              </div>
              <div className="space-y-3">
                {(dispatchSettingsQuery.data?.recentLogs ?? []).map((log) => (
                  <div key={log.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="font-medium text-slate-900">
                          {log.orderNumber} · {log.restaurantName || "Restaurant"}
                        </div>
                        <div className="mt-1 text-xs text-slate-500">
                          {formatDate(log.createdAt)} · {log.assignmentSource === "auto_dispatch" ? "Auto dispatch" : "Manual admin"}
                        </div>
                      </div>
                      <Badge variant="outline" className={dispatchOutcomeBadgeClass(log.outcome)}>
                        {log.outcome.replaceAll("_", " ")}
                      </Badge>
                    </div>
                    <div className="mt-2 text-sm text-slate-600">
                      {log.selectedRiderName ? `Selected: ${log.selectedRiderName}. ` : ""}
                      {log.reason}
                    </div>
                    <div className="mt-2 text-xs text-slate-500">
                      Algorithm: {log.algorithm.replaceAll("_", " ")} · Candidates: {log.candidateCount}
                    </div>
                    {log.candidates.length ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {log.candidates.map((candidate) => (
                          <Badge key={`${log.id}-${candidate.riderId}`} variant="outline" className="border-slate-200 bg-white text-slate-700">
                            {candidate.riderName}
                            {typeof candidate.distanceKm === "number"
                              ? ` · ${candidate.distanceKm.toFixed(1)} km`
                              : ""}
                            {` · ${candidate.activeOrders} active`}
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ))}
                {(dispatchSettingsQuery.data?.recentLogs ?? []).length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-500">
                    Dispatch decisions will appear here after auto or manual assignment runs.
                  </div>
                ) : null}
              </div>
            </div>
          </CardContent>
        </Card>

        {platformContentQuery.isError ? (
          <Card className="rounded-3xl">
            <CardHeader className="flex flex-col gap-2">
              <CardTitle className="flex items-center gap-2 text-xl">
                <Bell className="size-5 text-sky-600" />
                Customer Home Banner
              </CardTitle>
              <p className="text-sm text-slate-600">
                We could not load the customer home banner settings right now.
              </p>
            </CardHeader>
            <CardContent>
              <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {platformContentQuery.error instanceof Error
                  ? platformContentQuery.error.message
                  : "Could not load platform content."}
              </div>
            </CardContent>
          </Card>
        ) : platformContentForm ? (
          <Card className="rounded-3xl">
            <CardHeader className="flex flex-col gap-2">
              <CardTitle className="flex items-center gap-2 text-xl">
                <Bell className="size-5 text-sky-600" />
                Customer Home Banner
              </CardTitle>
              <p className="text-sm text-slate-600">
                Control the banner shown under search on the customer home screen.
              </p>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 md:grid-cols-2">
                <label className="space-y-2 text-sm font-medium text-slate-700">
                  <span>Banner title</span>
                  <Input
                    value={platformContentForm.customerApp.homeBanner.title}
                    onChange={(event) =>
                      setPlatformContentDraft({
                        ...platformContentForm,
                        customerApp: {
                          ...platformContentForm.customerApp,
                          homeBanner: {
                            ...platformContentForm.customerApp.homeBanner,
                            title: event.target.value,
                          },
                        },
                      })
                    }
                  />
                </label>
                <label className="space-y-2 text-sm font-medium text-slate-700">
                  <span>CTA label</span>
                  <Input
                    value={platformContentForm.customerApp.homeBanner.ctaLabel}
                    onChange={(event) =>
                      setPlatformContentDraft({
                        ...platformContentForm,
                        customerApp: {
                          ...platformContentForm.customerApp,
                          homeBanner: {
                            ...platformContentForm.customerApp.homeBanner,
                            ctaLabel: event.target.value,
                          },
                        },
                      })
                    }
                  />
                </label>
                <label className="space-y-2 text-sm font-medium text-slate-700 md:col-span-2">
                  <span>Banner subtitle</span>
                  <Input
                    value={platformContentForm.customerApp.homeBanner.subtitle}
                    onChange={(event) =>
                      setPlatformContentDraft({
                        ...platformContentForm,
                        customerApp: {
                          ...platformContentForm.customerApp,
                          homeBanner: {
                            ...platformContentForm.customerApp.homeBanner,
                            subtitle: event.target.value,
                          },
                        },
                      })
                    }
                  />
                </label>
                <label className="space-y-2 text-sm font-medium text-slate-700">
                  <span>CTA path</span>
                  <Input
                    value={platformContentForm.customerApp.homeBanner.ctaPath}
                    onChange={(event) =>
                      setPlatformContentDraft({
                        ...platformContentForm,
                        customerApp: {
                          ...platformContentForm.customerApp,
                          homeBanner: {
                            ...platformContentForm.customerApp.homeBanner,
                            ctaPath: event.target.value,
                          },
                        },
                      })
                    }
                  />
                </label>
                <label className="space-y-2 text-sm font-medium text-slate-700">
                  <span>Tone</span>
                  <select
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                    value={platformContentForm.customerApp.homeBanner.tone}
                    onChange={(event) =>
                      setPlatformContentDraft({
                        ...platformContentForm,
                        customerApp: {
                          ...platformContentForm.customerApp,
                          homeBanner: {
                            ...platformContentForm.customerApp.homeBanner,
                            tone: event.target.value as "sky" | "mint" | "amber" | "rose",
                          },
                        },
                      })
                    }
                  >
                    <option value="sky">Sky</option>
                    <option value="mint">Mint</option>
                    <option value="amber">Amber</option>
                    <option value="rose">Rose</option>
                  </select>
                </label>
              </div>

              <label className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={platformContentForm.customerApp.homeBanner.isActive}
                  onChange={(event) =>
                    setPlatformContentDraft({
                      ...platformContentForm,
                      customerApp: {
                        ...platformContentForm.customerApp,
                        homeBanner: {
                          ...platformContentForm.customerApp.homeBanner,
                          isActive: event.target.checked,
                        },
                      },
                    })
                  }
                />
                Enable banner on customer home
              </label>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="mb-2 text-sm font-semibold text-slate-900">Preview</div>
                <div className="rounded-2xl bg-sky-50 p-4">
                  <div className="mb-2 inline-flex rounded-full bg-white/80 px-3 py-1 text-xs font-semibold text-sky-700">
                    Featured update
                  </div>
                  <div className="text-base font-semibold text-slate-900">
                    {platformContentForm.customerApp.homeBanner.title}
                  </div>
                  <div className="mt-1 text-sm text-slate-600">
                    {platformContentForm.customerApp.homeBanner.subtitle}
                  </div>
                  <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-sky-600 px-3 py-2 text-xs font-semibold text-white">
                    {platformContentForm.customerApp.homeBanner.ctaLabel}
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  onClick={() => updatePlatformContentMutation.mutate(platformContentForm)}
                  disabled={updatePlatformContentMutation.isPending}
                >
                  {updatePlatformContentMutation.isPending ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : null}
                  Save home banner
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : null}

        <Card className="rounded-3xl">
          <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <CardTitle className="flex items-center gap-2 text-xl">
              <Truck className="size-5 text-sky-600" />
              Orders Monitor
            </CardTitle>
            <div className="flex items-center gap-2">
              <select
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                value={ordersMonitorFilter}
                onChange={(event) => setOrdersMonitorFilter(event.target.value as OrdersMonitorFilter)}
              >
                <option value="all">All</option>
                <option value="live">Live tracking only</option>
                <option value="stale">Stale tracking only</option>
              </select>
              <Button variant="outline" onClick={() => void ordersMonitorQuery.refetch()}>
                <Radio className="size-4" />
                Refresh monitor
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="mb-4 grid gap-4 md:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-xs font-medium uppercase tracking-wide text-slate-500">New orders</div>
                <div className="mt-2 text-2xl font-semibold text-slate-900">
                  {ordersMonitorQuery.data?.summary.newOrders ?? 0}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-xs font-medium uppercase tracking-wide text-slate-500">Visible orders</div>
                <div className="mt-2 text-2xl font-semibold text-slate-900">
                  {ordersMonitorQuery.data?.summary.total ?? 0}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-xs font-medium uppercase tracking-wide text-slate-500">Picked up</div>
                <div className="mt-2 text-2xl font-semibold text-slate-900">
                  {ordersMonitorQuery.data?.summary.pickedUp ?? 0}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-xs font-medium uppercase tracking-wide text-slate-500">Ready for pickup</div>
                <div className="mt-2 text-2xl font-semibold text-slate-900">
                  {ordersMonitorQuery.data?.summary.readyForPickup ?? 0}
                </div>
              </div>
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4">
                <div className="text-xs font-medium uppercase tracking-wide text-rose-700">Unassigned ready</div>
                <div className="mt-2 text-2xl font-semibold text-rose-900">
                  {ordersMonitorQuery.data?.summary.unassignedReady ?? 0}
                </div>
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
                <div className="text-xs font-medium uppercase tracking-wide text-amber-700">Restaurant delayed</div>
                <div className="mt-2 text-2xl font-semibold text-amber-900">
                  {ordersMonitorQuery.data?.summary.delayedOwnerAcceptance ?? 0}
                </div>
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
                <div className="text-xs font-medium uppercase tracking-wide text-amber-700">Stale tracking</div>
                <div className="mt-2 text-2xl font-semibold text-amber-900">
                  {ordersMonitorQuery.data?.summary.staleTracking ?? 0}
                </div>
              </div>
            </div>

            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Restaurant</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Rider</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Owner action</TableHead>
                  <TableHead>Response</TableHead>
                  <TableHead>Tracking</TableHead>
                  <TableHead>Last signal</TableHead>
                  <TableHead className="text-right">Assign rider</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(ordersMonitorQuery.data?.items ?? []).map((item) => (
                  <TableRow
                    key={item.id}
                    className={
                      item.assignmentAcknowledgementState === "timed_out"
                        ? "bg-rose-50/80"
                        : item.ownerAcceptanceState === "timed_out"
                        ? "bg-amber-50/70"
                        : item.riderTracking?.freshness?.state === "stale"
                        ? "bg-amber-50/70"
                        : undefined
                    }
                  >
                    <TableCell>
                      <div className="font-medium text-slate-900">{item.orderNumber}</div>
                      <div className="text-xs text-slate-500">{formatDate(item.createdAt)}</div>
                    </TableCell>
                    <TableCell>{item.restaurantName}</TableCell>
                    <TableCell>{item.customerName}</TableCell>
                    <TableCell>
                      <div>{item.riderName || "Unassigned"}</div>
                      <div className="text-xs text-slate-500">{item.riderPhone || item.assignmentState}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{item.status}</Badge>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={ownerAcceptanceBadgeClass(item.ownerAcceptanceState)}
                      >
                        {item.ownerAcceptanceState === "timed_out"
                          ? "Restaurant delayed"
                          : item.ownerAcceptanceState === "awaiting"
                            ? "Awaiting restaurant"
                            : "—"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={assignmentAckBadgeClass(item.assignmentAcknowledgementState)}
                      >
                        {item.assignmentAcknowledgementState === "timed_out"
                          ? "No response"
                          : item.assignmentAcknowledgementState === "awaiting"
                            ? "Awaiting"
                            : item.assignmentAcknowledgementState === "acknowledged"
                              ? "Acknowledged"
                              : "—"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={trackingBadgeClass(item.riderTracking?.freshness?.state)}
                      >
                        {item.riderTracking?.freshness?.state ?? "unavailable"}
                      </Badge>
                    </TableCell>
                    <TableCell>{formatDate(item.riderTracking?.freshness?.lastUpdatedAt ?? item.updatedAt)}</TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="outline" onClick={() => setSelectedOrderId(item.id)}>
                          <Eye className="size-4" />
                          View
                        </Button>
                        {item.status === "ReadyForPickup" ? (
                          <>
                            <select
                              className="min-w-44 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                              value={selectedRidersByOrder[item.id] ?? ""}
                              onChange={(event) =>
                                setSelectedRidersByOrder((current) => ({
                                  ...current,
                                  [item.id]: event.target.value,
                                }))
                              }
                            >
                              <option value="">Select rider</option>
                              {(riderAssignmentOptionsQuery.data ?? []).map((rider) => (
                                <option
                                  key={rider.id}
                                  value={rider.id}
                                  disabled={!rider.isAvailableForAssignments}
                                >
                                  {rider.fullName} · {rider.activeOrders} active
                                </option>
                              ))}
                            </select>
                            <Button
                              size="sm"
                              disabled={assignRiderMutation.isPending || !selectedRidersByOrder[item.id]}
                              onClick={() =>
                                assignRiderMutation.mutate({
                                  orderId: item.id,
                                  riderId: selectedRidersByOrder[item.id],
                                })
                              }
                            >
                              {item.riderName ? "Reassign" : "Assign"}
                            </Button>
                          </>
                        ) : (
                          <div className="text-right text-xs text-slate-500">Only ready orders</div>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Sheet open={Boolean(selectedOrderId)} onOpenChange={(open) => !open && setSelectedOrderId("")}>
          <SheetContent className="w-full max-w-2xl overflow-y-auto sm:max-w-2xl">
            <SheetHeader>
              <SheetTitle>
                {selectedOrderQuery.data?.orderNumber ?? "Order details"}
              </SheetTitle>
              <SheetDescription>
                Tracking state, timeline, pricing, and assignment context for this order.
              </SheetDescription>
            </SheetHeader>
            {selectedOrderQuery.isLoading ? (
              <div className="p-4 text-sm text-slate-500">Loading order details...</div>
            ) : selectedOrderQuery.data ? (
              <div className="space-y-4 p-4">
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <div className="text-xs uppercase tracking-wide text-slate-500">Status</div>
                    <div className="mt-2 flex items-center gap-2">
                      <Badge variant="outline">{selectedOrderQuery.data.status}</Badge>
                      <Badge
                        variant="outline"
                        className={trackingBadgeClass(selectedOrderQuery.data.riderTracking?.freshness?.state)}
                      >
                        {selectedOrderQuery.data.riderTracking?.freshness?.state ?? "unavailable"}
                      </Badge>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <div className="text-xs uppercase tracking-wide text-slate-500">Last rider signal</div>
                    <div className="mt-2 text-sm font-medium text-slate-900">
                      {formatDate(
                        selectedOrderQuery.data.riderTracking?.freshness?.lastUpdatedAt ??
                          selectedOrderQuery.data.riderTracking?.lastUpdatedAt
                      )}
                    </div>
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="text-sm font-semibold text-slate-900">Assignment</div>
                  <div className="mt-2 text-sm text-slate-600">
                    Rider: {selectedOrderQuery.data.riderName || "Unassigned"}
                  </div>
                  <div className="text-sm text-slate-600">
                    Customer: {selectedOrderQuery.data.customerName} · {selectedOrderQuery.data.customerPhone}
                  </div>
                  <div className="text-sm text-slate-600">
                    Restaurant: {selectedOrderQuery.data.restaurantName}
                  </div>
                  <div className="text-sm text-slate-600">
                    Address: {selectedOrderQuery.data.deliveryAddress}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="text-sm font-semibold text-slate-900">Pricing</div>
                  <div className="mt-2 grid gap-2 text-sm text-slate-600">
                    <div>Subtotal: Tk {Math.round(selectedOrderQuery.data.pricing.subtotal).toLocaleString()}</div>
                    <div>Delivery fee: Tk {Math.round(selectedOrderQuery.data.pricing.deliveryFee).toLocaleString()}</div>
                    <div>Discount: Tk {Math.round(selectedOrderQuery.data.pricing.discount).toLocaleString()}</div>
                    <div className="font-semibold text-slate-900">
                      Total: Tk {Math.round(selectedOrderQuery.data.pricing.total).toLocaleString()}
                    </div>
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="text-sm font-semibold text-slate-900">Items</div>
                  <div className="mt-2 space-y-2">
                    {selectedOrderQuery.data.items.map((item) => (
                      <div key={item.id} className="flex items-center justify-between text-sm text-slate-600">
                        <span>{item.quantity} × {item.name}</span>
                        <span>Tk {Math.round(item.lineTotal).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="text-sm font-semibold text-slate-900">Timeline</div>
                  <div className="mt-2 space-y-2">
                    {selectedOrderQuery.data.history.map((entry, index) => (
                      <div key={`${entry.status}-${index}`} className="text-sm text-slate-600">
                        {entry.status} · {entry.actor} · {formatDate(entry.createdAt)}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 text-sm text-slate-500">Order details are not available.</div>
            )}
          </SheetContent>
        </Sheet>

        <Card className="rounded-3xl">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-xl">
              <ShieldCheck className="size-5 text-sky-600" />
              Review Cases
            </CardTitle>
            <select
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              value={reviewFilter}
              onChange={(event) => setReviewFilter(event.target.value as StatusFilter)}
            >
              <option value="all">All</option>
              <option value="submitted">Submitted</option>
              <option value="under_review">Under review</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </select>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Restaurant</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Submitted</TableHead>
                  <TableHead>Note</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(reviewCasesQuery.data ?? []).map((item) => {
                  const draft = item.submittedSnapshot as { basicInfo?: { restaurantName?: string } }
                  return (
                    <TableRow key={item._id}>
                      <TableCell>{draft.basicInfo?.restaurantName ?? "Unnamed restaurant"}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className={reviewBadgeClass(item.status)}>
                          {item.status}
                        </Badge>
                      </TableCell>
                      <TableCell>{formatDate(item.submittedAt)}</TableCell>
                      <TableCell className="max-w-xs">
                        <div className="space-y-2">
                          <Input
                            value={rejectNotes[item._id] ?? ""}
                            onChange={(event) =>
                              setRejectNotes((current) => ({ ...current, [item._id]: event.target.value }))
                            }
                            placeholder="Reject note if needed"
                          />
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-2">
                          {item.status === "submitted" ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={startReviewMutation.isPending}
                              onClick={() => startReviewMutation.mutate(item._id)}
                            >
                              Start
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            disabled={approveReviewMutation.isPending}
                            onClick={() => approveReviewMutation.mutate(item._id)}
                          >
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={rejectReviewMutation.isPending}
                            onClick={() => rejectReviewMutation.mutate(item._id)}
                          >
                            Reject
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card className="rounded-3xl">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-xl">
              <CircleAlert className="size-5 text-amber-600" />
              Support Cases
            </CardTitle>
            <select
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              value={supportFilter}
              onChange={(event) => setSupportFilter(event.target.value as SupportFilter)}
            >
              <option value="all">All</option>
              <option value="open">Open</option>
              <option value="in_progress">In progress</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
            </select>
          </CardHeader>
          <CardContent className="space-y-4">
            {(supportCasesQuery.data ?? []).map((item) => (
              <div key={item._id} className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-medium text-slate-900">{item.subject}</div>
                    <div className="text-sm text-slate-500">
                      {(item.source ?? "owner") === "customer" ? "customer live chat" : item.kind} · {item.priority} · {item.status}
                    </div>
                    {item.source === "customer" ? (
                      <div className="mt-1 text-sm text-slate-500">
                        {item.customerSnapshot?.fullName || "Customer"} · {item.customerSnapshot?.phone || "No phone"}
                      </div>
                    ) : null}
                  </div>
                  <div className="text-sm text-slate-500">{formatDate(item.createdAt)}</div>
                </div>
                <p className="mt-3 text-sm text-slate-700">{item.message}</p>
                {item.attachments?.length ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {item.attachments.map((attachment, index) => (
                      <a
                        key={`${item._id}-attachment-${index}`}
                        href={attachment.url || "#"}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600"
                      >
                        {attachment.fileName || `Attachment ${index + 1}`}
                      </a>
                    ))}
                  </div>
                ) : null}
                {item.replies?.length ? (
                  <div className="mt-4 space-y-2 rounded-2xl bg-slate-50 p-3">
                    {item.replies.map((reply, index) => (
                      <div key={`${item._id}-reply-${index}`} className="rounded-xl bg-white p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                            {reply.senderType === "customer"
                              ? reply.senderName || "Customer"
                              : reply.senderName || "Support team"}
                          </div>
                          <div className="text-xs text-slate-400">{formatDate(reply.createdAt)}</div>
                        </div>
                        <div className="mt-2 text-sm text-slate-700">{reply.message}</div>
                        {reply.attachments?.length ? (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {reply.attachments.map((attachment, attachmentIndex) => (
                              <a
                                key={`${item._id}-reply-${index}-attachment-${attachmentIndex}`}
                                href={attachment.url || "#"}
                                target="_blank"
                                rel="noreferrer"
                                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600"
                              >
                                {attachment.fileName || `Attachment ${attachmentIndex + 1}`}
                              </a>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}
                <div className="mt-4 grid gap-3 md:grid-cols-[1fr_180px_120px]">
                  <Input
                    value={supportReplies[item._id] ?? ""}
                    onChange={(event) => {
                      const nextValue = event.target.value
                      setSupportReplies((current) => ({ ...current, [item._id]: nextValue }))

                      if (item.source === "customer" && item.customerId) {
                        emitSupportTyping(item._id, item.customerId, nextValue.trim().length > 0)

                        const existingTimeout = supportTypingTimeoutsRef.current[item._id]
                        if (existingTimeout) {
                          window.clearTimeout(existingTimeout)
                        }

                        supportTypingTimeoutsRef.current[item._id] = window.setTimeout(() => {
                          emitSupportTyping(item._id, item.customerId!, false)
                          delete supportTypingTimeoutsRef.current[item._id]
                        }, 1400)
                      }
                    }}
                    placeholder="Reply message"
                  />
                  <select
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                    value={supportReplyStatuses[item._id] ?? item.status}
                    onChange={(event) =>
                      setSupportReplyStatuses((current) => ({
                        ...current,
                        [item._id]: event.target.value as SupportCaseStatus,
                      }))
                    }
                  >
                    <option value="open">Open</option>
                    <option value="in_progress">In progress</option>
                    <option value="resolved">Resolved</option>
                    <option value="closed">Closed</option>
                  </select>
                  <Button
                    disabled={supportReplyMutation.isPending}
                    onClick={() => {
                      if (item.source === "customer" && item.customerId) {
                        const existingTimeout = supportTypingTimeoutsRef.current[item._id]
                        if (existingTimeout) {
                          window.clearTimeout(existingTimeout)
                          delete supportTypingTimeoutsRef.current[item._id]
                        }
                        emitSupportTyping(item._id, item.customerId, false)
                      }

                      supportReplyMutation.mutate(item._id)
                    }}
                  >
                    Reply
                  </Button>
                </div>
              </div>
            ))}
            {(supportCasesQuery.data ?? []).length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-500">
                No support cases match this filter yet.
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card className="rounded-3xl">
          <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <CardTitle className="flex items-center gap-2 text-xl">
              <ShieldX className="size-5 text-rose-600" />
              Customer Account Requests
            </CardTitle>
            <div className="flex flex-wrap gap-2">
              <select
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                value={accountRequestStatusFilter}
                onChange={(event) =>
                  setAccountRequestStatusFilter(event.target.value as AccountRequestStatusFilter)
                }
              >
                <option value="all">All statuses</option>
                <option value="pending">Pending</option>
                <option value="cancelled">Cancelled</option>
                <option value="reviewed">Reviewed</option>
                <option value="completed">Completed</option>
              </select>
              <select
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                value={accountRequestTypeFilter}
                onChange={(event) =>
                  setAccountRequestTypeFilter(event.target.value as AccountRequestTypeFilter)
                }
              >
                <option value="all">All types</option>
                <option value="deactivate">Deactivate</option>
                <option value="delete">Delete</option>
              </select>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {(accountRequestsQuery.data ?? []).map((item) => (
              <div key={item._id} className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-medium text-slate-900">{item.fullName}</div>
                    <div className="text-sm text-slate-500">
                      {item.phone} · {item.email || "No email"}
                    </div>
                  </div>
                  <Badge variant="outline" className={requestBadgeClass(item.accountRequest?.status)}>
                    {item.accountRequest?.status ?? "none"}
                  </Badge>
                </div>
                <div className="mt-2 text-sm text-slate-600">
                  Request: {item.accountRequest?.type ?? "—"} · Requested at{" "}
                  {formatDate(item.accountRequest?.requestedAt)}
                </div>
                <div className="mt-4 grid gap-3 md:grid-cols-[1fr_120px_120px]">
                  <Input
                    value={requestNotes[item._id] ?? ""}
                    onChange={(event) =>
                      setRequestNotes((current) => ({ ...current, [item._id]: event.target.value }))
                    }
                    placeholder="Optional admin note"
                  />
                  <Button
                    disabled={reviewAccountRequestMutation.isPending}
                    onClick={() =>
                      reviewAccountRequestMutation.mutate({
                        customerId: item._id,
                        decision: "approve",
                      })
                    }
                  >
                    Approve
                  </Button>
                  <Button
                    variant="outline"
                    disabled={reviewAccountRequestMutation.isPending}
                    onClick={() =>
                      reviewAccountRequestMutation.mutate({
                        customerId: item._id,
                        decision: "reject",
                      })
                    }
                  >
                    Reject
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
