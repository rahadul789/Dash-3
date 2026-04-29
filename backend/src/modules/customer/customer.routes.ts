import { Router } from "express"

import { requireAuth, requireRole } from "../../common/middleware/auth"
import {
  getCustomerOrder,
  getCustomerOrders,
  getCustomerProfileSummary,
  getCustomerLocations,
  getCustomerNotifications,
  deleteCustomerAccountRequest,
  deleteCustomerPushToken,
  getCustomerDiscovery,
  getCustomerDiscoveryHomePage,
  getCustomerFavoriteRestaurants,
  getCustomerFavoriteRestaurantCards,
  getCustomerRestaurant,
  getCustomerSupportCaseController,
  getCustomerLatestSupportCaseController,
  getBkashReturnPage,
  getBkashCallback,
  logoutCustomerAuth,
  startCustomerPhoneChangeOtp,
  postBkashInitiate,
  deleteCustomerLocation,
  patchCustomerLocation,
  patchCustomerLocationDefault,
  patchCustomerLocationTouch,
  postCustomerFavoriteToggle,
  patchCustomerProfile,
  patchCustomerNotificationRead,
  patchCustomerNotificationsReadAll,
  postCustomerLocation,
  postCustomerPushToken,
  postCustomerCartQuote,
  postCustomerAccountRequest,
  postCustomerOrder,
  postCustomerOrderCancel,
  postCustomerReview,
  postCustomerSupportCaseController,
  postCustomerSupportCaseMessageController,
  refreshCustomerAuth,
  signinCustomerGoogle,
  signinCustomerWithPasswordController,
  startCustomerPhoneAuth,
  verifyCustomerPhoneOtpCode,
  verifyCustomerPhoneChangeOtp,
  verifyCustomerPhoneAuth
} from "./customer.controller"

export const customerRouter = Router()

customerRouter.post("/auth/phone/start", startCustomerPhoneAuth)
customerRouter.post("/auth/phone/password", signinCustomerWithPasswordController)
customerRouter.post("/auth/phone/otp/verify", verifyCustomerPhoneOtpCode)
customerRouter.post("/auth/phone/verify", verifyCustomerPhoneAuth)
customerRouter.post(
  "/auth/phone-change/start",
  requireAuth,
  requireRole("customer"),
  startCustomerPhoneChangeOtp
)
customerRouter.post(
  "/auth/phone-change/verify",
  requireAuth,
  requireRole("customer"),
  verifyCustomerPhoneChangeOtp
)
customerRouter.post("/auth/google", signinCustomerGoogle)
customerRouter.get("/profile", requireAuth, requireRole("customer"), getCustomerProfileSummary)
customerRouter.patch("/profile", requireAuth, requireRole("customer"), patchCustomerProfile)
customerRouter.post("/account-request", requireAuth, requireRole("customer"), postCustomerAccountRequest)
customerRouter.delete(
  "/account-request",
  requireAuth,
  requireRole("customer"),
  deleteCustomerAccountRequest
)
customerRouter.get(
  "/support-cases/latest",
  requireAuth,
  requireRole("customer"),
  getCustomerLatestSupportCaseController
)
customerRouter.get(
  "/support-cases/:supportCaseId",
  requireAuth,
  requireRole("customer"),
  getCustomerSupportCaseController
)
customerRouter.post(
  "/support-cases",
  requireAuth,
  requireRole("customer"),
  postCustomerSupportCaseController
)
customerRouter.post(
  "/support-cases/:supportCaseId/messages",
  requireAuth,
  requireRole("customer"),
  postCustomerSupportCaseMessageController
)
customerRouter.post("/auth/refresh", refreshCustomerAuth)
customerRouter.post("/auth/logout", logoutCustomerAuth)
customerRouter.get("/discovery/home", getCustomerDiscoveryHomePage)
customerRouter.get("/restaurants", getCustomerDiscovery)
customerRouter.get("/restaurants/:restaurantId", getCustomerRestaurant)
customerRouter.post("/cart/quote", postCustomerCartQuote)
customerRouter.get("/payments/bkash/callback", getBkashCallback)
customerRouter.get("/payments/bkash/return", getBkashReturnPage)
customerRouter.post(
  "/payments/bkash/initiate",
  requireAuth,
  requireRole("customer"),
  postBkashInitiate
)
customerRouter.get(
  "/favorites/restaurants",
  requireAuth,
  requireRole("customer"),
  getCustomerFavoriteRestaurants
)
customerRouter.get(
  "/favorites/restaurants/cards",
  requireAuth,
  requireRole("customer"),
  getCustomerFavoriteRestaurantCards
)
customerRouter.post(
  "/favorites/restaurants/:restaurantId/toggle",
  requireAuth,
  requireRole("customer"),
  postCustomerFavoriteToggle
)
customerRouter.get("/locations", requireAuth, requireRole("customer"), getCustomerLocations)
customerRouter.post("/locations", requireAuth, requireRole("customer"), postCustomerLocation)
customerRouter.patch("/locations/:locationId", requireAuth, requireRole("customer"), patchCustomerLocation)
customerRouter.patch(
  "/locations/:locationId/default",
  requireAuth,
  requireRole("customer"),
  patchCustomerLocationDefault
)
customerRouter.patch(
  "/locations/:locationId/touch",
  requireAuth,
  requireRole("customer"),
  patchCustomerLocationTouch
)
customerRouter.post(
  "/push-tokens",
  requireAuth,
  requireRole("customer"),
  postCustomerPushToken
)
customerRouter.get("/notifications", requireAuth, requireRole("customer"), getCustomerNotifications)
customerRouter.patch(
  "/notifications/:notificationId/read",
  requireAuth,
  requireRole("customer"),
  patchCustomerNotificationRead
)
customerRouter.patch(
  "/notifications/read-all",
  requireAuth,
  requireRole("customer"),
  patchCustomerNotificationsReadAll
)
customerRouter.delete(
  "/push-tokens",
  requireAuth,
  requireRole("customer"),
  deleteCustomerPushToken
)
customerRouter.delete(
  "/locations/:locationId",
  requireAuth,
  requireRole("customer"),
  deleteCustomerLocation
)
customerRouter.get("/orders", requireAuth, requireRole("customer"), getCustomerOrders)
customerRouter.get("/orders/:orderId", requireAuth, requireRole("customer"), getCustomerOrder)
customerRouter.post("/orders", requireAuth, requireRole("customer"), postCustomerOrder)
customerRouter.post(
  "/orders/:orderId/cancel",
  requireAuth,
  requireRole("customer"),
  postCustomerOrderCancel
)
customerRouter.post(
  "/orders/:orderId/review",
  requireAuth,
  requireRole("customer"),
  postCustomerReview
)
