import type {
  BundleQuote,
  BundleQuoteInput,
  SubscriptionEvent,
  SubscriptionRecord,
} from './types.ts'

/**
 * Deterministic finite-state transition guard for subscription lifecycles,
 * including mid-cycle cancellations and payment retry recovery.
 */
export function transitionSubscription(
  current: SubscriptionRecord,
  event: SubscriptionEvent,
  nowIso: string,
): SubscriptionRecord {
  if (current.status === 'canceled') {
    throw new Error(`Subscription "${current.id}" is already permanently canceled`)
  }

  switch (event.type) {
    case 'INVOICE_PAID':
      return {
        ...current,
        status: 'active',
        currentPeriodEndIso: event.newPeriodEndIso,
        cancelRequestedAtIso: null,
      }

    case 'PAYMENT_FAILED':
      if (current.status !== 'active' && current.status !== 'trialing') {
        throw new Error(`Cannot mark status "${current.status}" as past_due`)
      }
      return {
        ...current,
        status: 'past_due',
      }

    case 'REQUEST_MID_CYCLE_CANCEL':
      if (current.status === 'trialing') {
        return {
          ...current,
          status: 'canceled',
          cancelRequestedAtIso: nowIso,
          canceledAtIso: nowIso,
        }
      }
      if (current.status === 'active' || current.status === 'cancel_at_period_end') {
        return {
          ...current,
          status: 'cancel_at_period_end',
          cancelRequestedAtIso: current.cancelRequestedAtIso ?? nowIso,
        }
      }
      throw new Error(`Mid-cycle cancel is invalid from status "${current.status}"`)

    case 'REACTIVATE_BEFORE_END':
      if (current.status !== 'cancel_at_period_end') {
        throw new Error(`Cannot reactivate subscription from status "${current.status}"`)
      }
      if (Date.parse(nowIso) >= Date.parse(current.currentPeriodEndIso)) {
        throw new Error('Cannot reactivate after current billing period has elapsed')
      }
      return {
        ...current,
        status: 'active',
        cancelRequestedAtIso: null,
      }

    case 'PERIOD_ENDED':
      if (current.status === 'cancel_at_period_end' || current.status === 'past_due') {
        return {
          ...current,
          status: 'canceled',
          canceledAtIso: nowIso,
        }
      }
      throw new Error(`Unexpected PERIOD_ENDED transition from "${current.status}"`)
  }
}

/**
 * Computes integer JPY bundle totals, consumption tax, threshold shipping waiver,
 * and QR-agent attribution commission using basis points (100 bps = 1%).
 */
export function calculateBundlePricing(input: BundleQuoteInput): BundleQuote {
  let subtotalYen = 0
  for (const item of input.items) {
    if (item.quantity < 0 || item.unitPriceYen < 0) {
      throw new Error(`Invalid negative quantity or price for SKU "${item.sku}"`)
    }
    subtotalYen += item.quantity * item.unitPriceYen
  }

  const taxYen = Math.floor((subtotalYen * input.taxRateBps) / 10_000)
  const shippingYen =
    subtotalYen === 0 || subtotalYen >= input.freeShippingThresholdYen
      ? 0
      : input.shippingFeeYen
  const totalYen = subtotalYen + taxYen + shippingYen
  const agentCommissionYen = Math.floor(
    (subtotalYen * input.qrAgentCommissionBps) / 10_000,
  )

  return {
    subtotalYen,
    taxYen,
    shippingYen,
    totalYen,
    agentCommissionYen,
  }
}
