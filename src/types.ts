export type StoreLocale = 'en' | 'ja' | 'id' | 'ko' | 'zh'

export interface CutoffScheduleConfig {
  /** Daily cutoff hour in Asia/Tokyo (0-23), e.g., 14 for 14:00 JST. */
  cutoffHourJst: number
  /** Daily cutoff minute (0-59). */
  cutoffMinuteJst: number
  /** Number of business days required after dispatch start date. */
  leadBusinessDays: number
  /** Whether Saturday and Sunday are skipped. */
  skipWeekends: boolean
  /** Explicit holiday dates in YYYY-MM-DD (JST). */
  holidaysJst: readonly string[]
}

export interface DeliveryEstimate {
  orderDateJst: string
  orderTimeJst: string
  afterCutoff: boolean
  dispatchBusinessDateJst: string
  earliestDeliveryDateJst: string
}

export type SubscriptionStatus =
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'cancel_at_period_end'
  | 'canceled'

export type SubscriptionEvent =
  | { type: 'INVOICE_PAID'; newPeriodEndIso: string }
  | { type: 'PAYMENT_FAILED' }
  | { type: 'REQUEST_MID_CYCLE_CANCEL' }
  | { type: 'REACTIVATE_BEFORE_END' }
  | { type: 'PERIOD_ENDED' }

export interface SubscriptionRecord {
  id: string
  customerId: string
  status: SubscriptionStatus
  currentPeriodEndIso: string
  cancelRequestedAtIso: string | null
  canceledAtIso: string | null
}

export interface BundleLineItem {
  sku: string
  quantity: number
  unitPriceYen: number
}

export interface BundleQuoteInput {
  items: readonly BundleLineItem[]
  taxRateBps: number
  shippingFeeYen: number
  freeShippingThresholdYen: number
  qrAgentCommissionBps: number
}

export interface BundleQuote {
  subtotalYen: number
  taxYen: number
  shippingYen: number
  totalYen: number
  agentCommissionYen: number
}

export interface WorkspaceTab {
  id: string
  routeKey: string
  title: string
  pinned: boolean
  dirty: boolean
}
