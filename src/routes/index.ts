import partnerIncidentReports from "../features/admin/partner-incident-report/partner-incident-report.routes";

import { Router } from "express";
import interestRoutes from "../features/admin/onboarding/interestedIn/interestedIn.routes";
import sexualOrientationRoutes from "../features/admin/onboarding/sexualorientations/sexualorientations.routes";
import lifestyleRoutes from "../features/admin/onboarding/lifestyle/lifestyle.routes";
import realYouMattersRoutes from "../features/admin/onboarding/realYouMatters/realYouMatters.routes";
import lookingForRoutes from "../features/admin/onboarding/lookingFor/lookingFor.route";
import thingsYouLoveRoutes from "../features/admin/onboarding/thingsYouLove/thingsYouLove.routes";
import mobileAuthRoutes from "../features/user/mobile-auth/auth.routes";
import googleAuthRoutes from "../features/user/google-auth/google-auth.routes";
import userManageRoutes from "../features/user/management/user.route";
import profileRoutes from "../features/user/profile/profile.routes";
// import messageRoutes from "../features/user/messages/message.route";
import religionRoutes from "../features/admin/onboarding/religion/religion.route";
import educationRoutes from "../features/admin/onboarding/education/education.routes";
import workDetailsRoutes from "../features/admin/onboarding/workDetails/workDetails.routes";
import interestHobbiesRoutes from "../features/admin/onboarding/interestHobbies/interestHobbies.routes";
import dreamsFutureRoutes from "../features/admin/onboarding/dreamsFuture/dreamsFuture.routes";
import packageRoutes from "../features/admin/package/package.routes";
import questionRoutes from "../features/admin/onboarding/questionAnswer/question.route";
import blockRoutes from "../features/user/block/block.routes";
import reportRoutes from "../features/user/report/report.routes";
import feedRoutes from "../features/user/feed/feed.routes";
import detailsRoutes from "../features/user/details/details.routes";
import lastActivityRoutes from "../features/lastActivity/lastActivity.routes";
import boostRoutes from "../features/admin/boost/boost.routes";
import swipeRoutes from "../features/swipe/swipe.routes";
import dateNowAdminRoutes from "../features/admin/dateNow/dateNow.routes";
import dateNowRoutes from "../features/dateNow/dateNow.routes";
import myPlanRoutes from "../features/dateNow/myPlan/datePlanMyPlans.route";
import intentionRoutes from "../features/admin/onboarding/intention/intention.routes";
import professionRoutes from "../features/admin/onboarding/profession/profession.route";
import employmentTypeRoutes from "../features/admin/onboarding/employmentType/employmentType.route";
import ExperienceRoutes from "../features/admin/onboarding/experience/experience.routes";
import ambitionRoutes from "../features/admin/onboarding/ambition/ambition.routes";
import salaryRangeRoutes from "../features/admin/onboarding/salaryRange/salaryRange.routes";
import promptRoutes from "../features/admin/onboarding/prompt/prompt.routes";
import familyProfileRoutes from "../features/admin/onboarding/familyProfile/familyProfile.routes";
import languageRoutes from "../features/admin/onboarding/language/language.routes";
import waitlistRoutes from "../features/admin/waitlist/waitlist.routes";
import referralRoutes from "../features/user/referral/referral.routes"
import referEarnRoute from "../features/admin/revenue/referEarn/referEarn.routes"
import userWaitlistRoutes from "../features/waitlist/waitlist.routes"
import paymentRoutes from "../features/payment/payment.routes";
import giftsRoutes from "../features/admin/revenue/gifts/gifts.routes"
import complimentRoutes from "../features/admin/revenue/compliment/compliment.routes"
import employeeRoutes from "../features/admin/employee/roles-permissions/employee.routes"
import employeesRoutes from "../features/admin/employee/registration-login/employees.routes"
import roseRoutes from "../features/rose/rose.routes"
import compliRoutes from "../features/compliment/compliment.routes"
import editProfileRoutes from "../features/user/profile/edit-profile/editProfile.routes"
import purchaseRoutes from "../features/admin/purchaseStore/purchaseStore.routes"
import purchaseStoreRoutes from "../features/purchaseStore/purchaseStore.routes"
import giftRoutes from "../features/gift/gift.routes"
import chatRoutes from "../features/chat/chat.routes";
import mediaRoutes from "../features/chat/media/media.routes"
import newMatchesRoutes from "../features/chat/match/match.routes"
import eventsBookingRoutes from "../features/event/event.routes"
import admirersRoutes from "../features/admirer/admirer.routes"
import userRoutes from "../features/user/management/user.route"
import engagementtRoutes from "../features/engagement/engagement.route"
import notificationRoutes from "../features/notification/notification.routes";
import onboardingRoutes from "../features/user/onboarding/onboarding.routes";
import legalRoutes from "../features/legal/legal.routes";
import datePlanBoostRoutes from "../features/admin/dateNow/datePlanBoost/datePlanBoost.routes";
import datePlanUserBoostRoutes from "../features/dateNow/datePlanUserBoost/datePlanUserBoost.routes";
import relationshipTagRoutes from "../features/relationshipTag/relationshipTag.routes";
import myBalanceRoutes from "../features/user/my-balance/myBalance.routes";
import walletRoutes from "../features/wallet/wallet.route";
import membershipRoutes from "../features/package/membership/membership.routes";
import unmatchRoutes from "../features/match/match.routes"
import supportRoutes from "../features/support/support.routes"
import globalAmountsRoutes from "../features/admin/setiings/global-amount/globalAmount.routes"
import globalNotificationRoutes from "../features/notification/globalNotification/globalNotification.route"
import userNotificationRoutes from "../features/notification/userNotification/userNotificationMute.route"
import userBoostRoutes from "../features/boost/boost.routes"
import payoutMethodRoutes from "../features/accountSettings/payout-method/payout-method.routes"
import privacyControlsRoutes from "../features/accountSettings/privacy-controls/privacy-controls.routes"
import accountRoutes from "../features/accountSettings/account/account.routes"
import boostAnalyticsRoutes from "../features/boost/boostAnalytics/boostAnalytics.routes"
import governmentIdVerifcationRoute from "../features/verification/government_id/government-id.routes"
import criminalBackgroundVerification from "../features/verification/criminal_background/ccrv.routes"
import faceMatchVerification from "../features/verification/face_match/face-verification.routes"
import roseTopUpRoutes from "../features/rose/rose-purchase/rose-purchase.routes"
import complimentTopUpRoutes from "../features/compliment/compliment-purchase/compliment-purchase.routes"
import datePlanTopUpRoutes from "../features/dateNow/date-plan-purchase/date-plan-purchase.routes"
import employementVerificationRoutes from "../features/verification/employment-verification/employment.routes"
import employementAdminVerificationRoutes from "../features/verification/employment-verification/employmentadmin.route"
import boostPurchaseWallet from "../features/boost/boost-purchase/boost-purchase.routes"
import trustVerifyRoutes from "../features/verification/verification.routes"
import trustScoreRoutes from "../features/verification/trust-score/trust-score.routes"
import packageTopUpRoutes from "../features/package/package-purchase/package-purchase.routes"
import matchAnalysisRoutes from "../features/match/match-analysis/match-analysis.routes"
import videoVerification from "../features/verification/video-verification/video-verification.routes"
import educationAdminVefication from "../features/verification/education/educationadmin.routes"
import educationVefication from "../features/verification/education/education.routes"
import manualAadhaarAdminRoutes from "../features/verification/manual-government-id/manual-government-id.admin.routes";
import manualAadhaarRoutes from "../features/verification/manual-government-id/manual-government-id.user.routes";
import incomeVerificationRoutes from "../features/verification/income-verification/income.user.routes";
import incomeVerificationAdminRoutes from "../features/verification/income-verification/income.admin.routes";
import conversationPromtRoutes from "../features/admin/conversation/conversationPrompt/conversationPrompt.routes"
import razorpayRoutes from "../features/payment/razorpayPayment/razorpay.routes"
import inAppPurchaseRoutes from "../features/payment/inAppPurchase/purchaseVerification.route"
import purchaseHistoryRoutes from "../features/purchase-history/purchase-history.routes"
import packageProgram from "../features/admin/package/package-programs/packagePrograms.routes"
import usersRoutes from "../features/admin/onboarding/users/users.route"
import activityRoutes from "../features/user/activity/activity.routes"
import eventCancellationRoutes from "../features/event-partner/events/eventCancellation/eventCancellation.routes"
import supportContactRoutes from "../features/event-partner/support-contact/partnerSupportContact.routes"


import withdrawalRoutes from "../features/wallet/withdrawal/withdrawal.routes";
import adminWithdrawalRoutes from "../features/admin/withdrawal/withdrawal.routes";

import organizerReportRoutes from "../features/user/organizer-report/organizerReport.routes";

import eventCancellationPolicyRoutes from "../features/admin/event-cancellation-policy/eventCancellationPolicy.routes";

const router = Router();
router.use("/admin/event-cancellation-policy", eventCancellationPolicyRoutes);
router.use(organizerReportRoutes);
router.use("/user/wallet/withdrawal", withdrawalRoutes);
router.use("/admin/wallet-withdrawals", adminWithdrawalRoutes);

router.use("/interested-in", interestRoutes);
router.use("/sexual-orientation", sexualOrientationRoutes)
router.use("/lifestyle", lifestyleRoutes)
router.use("/lookingFor", lookingForRoutes)
router.use("/realYouMatters", realYouMattersRoutes)
router.use("/thingsYouLove", thingsYouLoveRoutes)
router.use("/religion", religionRoutes);
router.use("/education", educationRoutes);
router.use("/workDetails", workDetailsRoutes);
router.use("/interestHobbies", interestHobbiesRoutes);
router.use("/dreamsFuture", dreamsFutureRoutes);
router.use("/question", questionRoutes);
router.use("/package", packageRoutes)
router.use("/intention", intentionRoutes)
router.use("/admin", professionRoutes, employmentTypeRoutes, ExperienceRoutes, ambitionRoutes, salaryRangeRoutes, promptRoutes, familyProfileRoutes, languageRoutes, waitlistRoutes, referEarnRoute, giftsRoutes, complimentRoutes,  employeeRoutes, employeesRoutes, purchaseRoutes, boostRoutes, reportRoutes, supportRoutes, globalAmountsRoutes,employementAdminVerificationRoutes,educationAdminVefication, manualAadhaarAdminRoutes,incomeVerificationAdminRoutes,conversationPromtRoutes,packageProgram,usersRoutes, supportContactRoutes);



router.use("/onboarding", professionRoutes, employmentTypeRoutes, ExperienceRoutes, intentionRoutes, interestRoutes, ambitionRoutes, salaryRangeRoutes, languageRoutes, promptRoutes, referEarnRoute, );
router.use("/admin/partner-incident-reports", partnerIncidentReports);
router.use("/user", waitlistRoutes, userRoutes,employementVerificationRoutes,incomeVerificationRoutes,purchaseHistoryRoutes)
router.use("/legal", legalRoutes);
router.use("/chat", conversationPromtRoutes);
router.use("/payment", razorpayRoutes);



// router.use("/users",usersRoutes)

router.use("/user", mobileAuthRoutes, googleAuthRoutes, userManageRoutes, profileRoutes, referralRoutes, userWaitlistRoutes, roseRoutes, editProfileRoutes, giftRoutes, datePlanUserBoostRoutes, compliRoutes,  privacyControlsRoutes, accountRoutes,boostPurchaseWallet,educationVefication,manualAadhaarRoutes)

router.use("/user", mobileAuthRoutes, googleAuthRoutes, userManageRoutes, profileRoutes, referralRoutes, userWaitlistRoutes, roseRoutes, editProfileRoutes, compliRoutes,  payoutMethodRoutes)
router.use("/user", blockRoutes)
router.use("/user", reportRoutes)
router.use("/user-report", reportRoutes)
router.use("/user", feedRoutes)
router.use("/user", detailsRoutes,eventsBookingRoutes)



//last seen & online status 
router.use("/user", lastActivityRoutes)
router.use("/user", activityRoutes)
//end of presence handling

//swipe routes
router.use("/user", swipeRoutes, supportRoutes);
//
router.use("/user", userBoostRoutes);
//gift , compliment, rose NEW MATCHES
router.use("/user", newMatchesRoutes)
//

router.use("/user", dateNowRoutes, myPlanRoutes);

router.use("/user", purchaseStoreRoutes);

router.use(
  "/admin/date-now",
  dateNowAdminRoutes, datePlanBoostRoutes
);
router.use("/user/date-now", dateNowAdminRoutes);

router.use('/payments', paymentRoutes);
router.use('/revenue', giftsRoutes, complimentRoutes);

router.use("/user/chat", chatRoutes);

router.use("/chat/media", mediaRoutes);

//ADMIRERS
router.use("/user", admirersRoutes);
//

//ENGAGEMENT
router.use("/user", engagementtRoutes);
//

//NOTIFICATIONS
router.use("/user", notificationRoutes);
router.use("/user", globalNotificationRoutes)
router.use("/user", userNotificationRoutes)
//

//ONBOARDING - DETAILS
router.use("/user", onboardingRoutes);
//

//RELATIONSHIP TAG
router.use("/user", relationshipTagRoutes);
//

//MY BALANCE
router.use("/user", myBalanceRoutes);
//

//WALLET
router.use("/user", walletRoutes);
//

//MEMBERSHIP
router.use("/user", membershipRoutes);
//

//UNMATCH 
router.use("/user", unmatchRoutes)
//

//BOOST ANALYTICS
router.use("/user", boostAnalyticsRoutes)
//

//USER VERIFICATION
router.use("/user", criminalBackgroundVerification, faceMatchVerification, videoVerification)
router.use("/verification/user", governmentIdVerifcationRoute)
router.use("/user", trustVerifyRoutes)
router.use("/user", trustScoreRoutes)
//

//ROSE , COMPLIMENT TOP UP BY WALLET
router.use("/user", roseTopUpRoutes, complimentTopUpRoutes,datePlanTopUpRoutes, packageTopUpRoutes)
//

//MATCH ANALYSIS
router.use("/user", matchAnalysisRoutes)

//IN APP PURCHASE
router.use("/user", inAppPurchaseRoutes)

//EVENT CANCELLATION

// -------------------------
router.use("/user-event", eventCancellationRoutes)









//EVENT-PARTNER 

import partnerAuthRoutes from "../features/event-partner/auth/partnerAuth.routes"
import emailVerificationRoutes from "../features/email-verification/email-verification.routes"

import organizerRoutes from "../features/event-partner/onboarding/organizer/organizer.routes"
import createHostRoutes from "../features/event-partner/host-management/host.routes"
import hostOnboardingRoutes from "../features/event-partner/onboarding/host-invitation/host-invitation.routes"
import scopedHostOnboardingRoutes from "../features/event-partner/onboarding/host-onboarding/host-onboarding.routes";
import orgnizerPanVerificationRoutes from "../features/event-partner/verification/orgnizer/pan/pan-verification.routes"
import orgnizerGSTVerificationRoutes from "../features/event-partner/verification/orgnizer/gst/gst-verification.routes"
import eventCategoryRoutes from "../features/event-partner/event-category/event-category.routes"
import eventsRoutes from "../features/event-partner/events/event.routes"
import guestMessageRoutes from "../features/event-partner/guest-messages/guest-messages.routes"
import incidentReportRoutes from "../features/event-partner/user-report/user-report.routes"
import eventChatRoutes from "../features/event-partner/chat/eventChat.routes"
import partnerEventReviewRoutes from "../features/event-partner/events/review/event-review.routes"
import organizerAccountRoutes from "../features/event-partner/organizer-management/account/account.routes";
import organizerBankAccountRoutes from "../features/event-partner/organizer-management/bank-account.routes"
import organizerBrandPageRoutes from "../features/event-partner/organizer-management/brand-page.routes"
import { admin } from "googleapis/build/src/apis/admin";
import organizerTeamRoutes from "../features/event-partner/organizer-management/team.routes"
import organizerVenueRoutes from "../features/event-partner/organizer-management/venue.routes"

import adminEventRoutes from "../features/admin/events/adminEvent.routes"
import adminEventReactivationRoutes from "../features/admin/events/adminEventReactivation.routes"
import calculateRevenueRoutes from "../features/event-partner/events/revenue/revenue.routes"
import invoicesRoutes from "../features/event-partner/organizer-management/invoices/invoice.routes"
import guestRoutes from "../features/event-partner/organizer-management/guests/guest.routes"
import eventCheckoutRoute from "../features/event-partner/events/event.routes"
import userEventRoutes from "../features/user/events/userEvent.routes"
import userEventReviewRoutes from "../features/user/events/reviews/user-event-review.routes"
import myTicketsRoutes from "../features/user/events/my-tickets/my-tickets.routes"
import eventLikeRoutes from "../features/user/events/likes/event-like.routes"
import organizerFollowRoutes from "../features/user/events/follows/organizer-follow.routes"
import { hostReviewRoutes, userHostReviewRoutes } from "../features/event-partner/host-management/review-rating/host-review.routes"
import hostEventRoutes from "../features/event-partner/host-management/host-events/host-event.routes"
import payoutRoutes from "../features/event-partner/events/payout/eventPayout.routes"
import organizerPayoutRoutes from "../features/event-partner/organizer-management/payouts/payout.routes"
import organizerProfileSummaryRoutes from "../features/event-partner/organizer-management/profile-summary/profile-summary.routes"
import organizerNotificationRoutes from "../features/event-partner/organizer-management/notifications/notification.routes"
import checkInRoutes from "../features/event-partner/organizer-management/check-in/check-in.routes" 
import organizerProfileRoutes from "../features/event-partner/organizer-management/profile-summary/organizer-profile.routes"
import userEventReortRoutes from "../features/user/event-reports/eventReport.routes"
import adminEventReportRoutes from "../features/admin/event-reports/adminEventReport.routes"
import profileSummaryRoutes from "../features/event-partner/host-management/host-summary/hostSummary.route"
import hostProfileRoutes from "../features/event-partner/host-management/host-profile/hostProfile.routes"
import adminEventAfterRoutes from "../features/admin/events/event-after/adminEventAfter.routes"
import organizerAdminRoutes from "../features/admin/organizer/organizer.routes"

import businessRegistrationRoutes from "../features/event-partner/business-registration/businessRegistration.routes"
import partnerAgreementRoutes from "../features/admin/partnerAgreement/partnerAgreement.routes"

import organizerAttentionRoutes from "../features/event-partner/organizer-management/organizer-attention/organizerAttention.routes"
import organizerReviewRoutes from "../features/event-partner/organizer-management/review/organizer-review.routes"
import adminBusinessRegistrationRoutes from "../features/admin/business-registration/adminBusinessRegistration.routes"
import organizerAgreementRoutes from "../features/admin/organizer-agreement/organizerAgreement.routes"
import agreementRoutes from "../features/event-partner/agreement/agreement.routes"
import commitmentRoutes from "../features/admin/commitment/commitment.routes"
import accountsRoutes from "../features/event-partner/organizer-management/account/account.routes";


router.use("/event-partner/chat", eventChatRoutes)
router.use("/event-partner",partnerAuthRoutes,emailVerificationRoutes,organizerRoutes,businessRegistrationRoutes,accountsRoutes)
router.use("/event-partner/organizer-management/account", organizerAccountRoutes);
router.use("/event-partner/organizer-management/bank-account", organizerBankAccountRoutes);
router.use("/event-partner/organizer-management/brand-page", organizerBrandPageRoutes);
router.use("/event-partner/organizer-management/team", organizerTeamRoutes);
router.use("/event-partner/organizer-management/venues", organizerVenueRoutes);
router.use("/event-partner/hosts", createHostRoutes)
router.use("/event/hosts", hostOnboardingRoutes)
router.use("/event/hosts/onboarding", scopedHostOnboardingRoutes);
router.use("/event-partner", orgnizerPanVerificationRoutes , orgnizerGSTVerificationRoutes)

router.use("/event-partner/host-management", hostReviewRoutes, hostEventRoutes, profileSummaryRoutes, hostProfileRoutes)
router.use("/event-partner", incidentReportRoutes, guestMessageRoutes)
router.use("/event-partner",eventCategoryRoutes,eventsRoutes,partnerEventReviewRoutes,agreementRoutes)
router.use("/event-partner",calculateRevenueRoutes)

router.use("/admin/",adminEventRoutes,adminEventReactivationRoutes,adminEventReportRoutes,adminEventAfterRoutes,organizerAdminRoutes,adminBusinessRegistrationRoutes,partnerAgreementRoutes,organizerAgreementRoutes,commitmentRoutes)
router.use("/event-partner/organizer-management/", invoicesRoutes, guestRoutes, payoutRoutes, checkInRoutes, organizerPayoutRoutes, organizerProfileSummaryRoutes, organizerNotificationRoutes)
router.use("/admin/",adminEventRoutes,adminEventReactivationRoutes,adminEventReportRoutes,adminEventAfterRoutes)
router.use("/event-partner/organizer-management/", invoicesRoutes, guestRoutes, payoutRoutes, checkInRoutes, organizerPayoutRoutes, organizerProfileSummaryRoutes, organizerNotificationRoutes, organizerAttentionRoutes, organizerReviewRoutes)
router.use("/event-partner/host-management", createHostRoutes)

router.use("/users/", userHostReviewRoutes, myTicketsRoutes, eventLikeRoutes, userEventReviewRoutes, eventCheckoutRoute,userEventRoutes)


router.use("/users-event/", userEventRoutes, organizerProfileRoutes, organizerFollowRoutes)
router.use("/users-event/",userEventRoutes,userEventReortRoutes)

//===================================================
//-----------------HOST ONBOARDING-------------------
//====================================================



export default router;
