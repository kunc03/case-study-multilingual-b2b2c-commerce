import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { calculateEarliestDeliveryDate } from '../src/jstCutoffEngine.ts'
import {
  calculateBundlePricing,
  transitionSubscription,
} from '../src/subscriptionLifecycle.ts'
import { AdminTabManager } from '../src/tabWorkspaceManager.ts'
import type { CutoffScheduleConfig, SubscriptionRecord } from '../src/types.ts'

const SAMPLE_CONFIG: CutoffScheduleConfig = {
  cutoffHourJst: 14,
  cutoffMinuteJst: 0,
  leadBusinessDays: 2,
  skipWeekends: true,
  holidaysJst: ['2026-05-04', '2026-05-05', '2026-05-06'], // Golden Week example
}

describe('jstCutoffEngine', () => {
  it('processes before 14:00 JST on same business day and skips Golden Week holidays', () => {
    // 2026-05-01 13:59 JST == 2026-05-01 04:59 UTC (Friday before Golden Week)
    const beforeCutoffMs = Date.parse('2026-05-01T04:59:00Z')
    const estimate = calculateEarliestDeliveryDate(beforeCutoffMs, SAMPLE_CONFIG)

    assert.equal(estimate.orderDateJst, '2026-05-01')
    assert.equal(estimate.orderTimeJst, '13:59')
    assert.equal(estimate.afterCutoff, false)
    assert.equal(estimate.dispatchBusinessDateJst, '2026-05-01')
    // +1 business day skips Sat/Sun (May 2-3) & holidays (May 4-6) -> May 7; +2 -> May 8
    assert.equal(estimate.earliestDeliveryDateJst, '2026-05-08')
  })

  it('rolls orders at or after 14:00 JST to next business day', () => {
    // 2026-05-01 14:00 JST == 2026-05-01 05:00 UTC
    const atCutoffMs = Date.parse('2026-05-01T05:00:00Z')
    const estimate = calculateEarliestDeliveryDate(atCutoffMs, SAMPLE_CONFIG)

    assert.equal(estimate.afterCutoff, true)
    assert.equal(estimate.dispatchBusinessDateJst, '2026-05-07')
    assert.equal(estimate.earliestDeliveryDateJst, '2026-05-11')
  })
})

describe('subscriptionLifecycle & pricing', () => {
  it('supports mid-cycle cancellation, reactivation before period end, and final expiration', () => {
    const active: SubscriptionRecord = {
      id: 'sub-1',
      customerId: 'cust-1',
      status: 'active',
      currentPeriodEndIso: '2026-06-30T23:59:59Z',
      cancelRequestedAtIso: null,
      canceledAtIso: null,
    }

    const scheduledCancel = transitionSubscription(
      active,
      { type: 'REQUEST_MID_CYCLE_CANCEL' },
      '2026-06-10T10:00:00Z',
    )
    assert.equal(scheduledCancel.status, 'cancel_at_period_end')

    const reactivated = transitionSubscription(
      scheduledCancel,
      { type: 'REACTIVATE_BEFORE_END' },
      '2026-06-15T10:00:00Z',
    )
    assert.equal(reactivated.status, 'active')
    assert.equal(reactivated.cancelRequestedAtIso, null)

    const scheduledAgain = transitionSubscription(
      reactivated,
      { type: 'REQUEST_MID_CYCLE_CANCEL' },
      '2026-06-20T10:00:00Z',
    )
    const ended = transitionSubscription(
      scheduledAgain,
      { type: 'PERIOD_ENDED' },
      '2026-07-01T00:00:00Z',
    )
    assert.equal(ended.status, 'canceled')
  })

  it('computes exact integer Yen totals, threshold shipping, and QR-agent commission', () => {
    const quote = calculateBundlePricing({
      items: [
        { sku: 'BUNDLE-A', quantity: 2, unitPriceYen: 3_500 },
        { sku: 'ADDON-B', quantity: 1, unitPriceYen: 1_200 },
      ],
      taxRateBps: 1_000, // 10%
      shippingFeeYen: 800,
      freeShippingThresholdYen: 10_000,
      qrAgentCommissionBps: 500, // 5%
    })

    assert.equal(quote.subtotalYen, 8_200)
    assert.equal(quote.taxYen, 820)
    assert.equal(quote.shippingYen, 800)
    assert.equal(quote.totalYen, 9_820)
    assert.equal(quote.agentCommissionYen, 410)
  })
})

describe('AdminTabManager', () => {
  it('deduplicates route tabs and protects dirty tabs unless forced', () => {
    const manager = new AdminTabManager()
    manager.openTab({ id: 't1', routeKey: '/orders', title: 'Orders', pinned: true })
    manager.openTab({ id: 't2', routeKey: '/agents/42', title: 'Agent #42', pinned: false })

    // Reopening existing route focuses it instead of duplicating
    const reopened = manager.openTab({
      id: 't3',
      routeKey: '/orders',
      title: 'Orders',
      pinned: true,
    })
    assert.equal(reopened.id, 't1')
    assert.equal(manager.listTabs().length, 2)

    manager.setDirty('t2', true)
    const blockedDirty = manager.closeTab('t2')
    assert.equal(blockedDirty.closed, false)
    assert.equal(blockedDirty.reason, 'DIRTY_CONFIRMATION_REQUIRED')

    const blockedPinned = manager.closeTab('t1', true)
    assert.equal(blockedPinned.closed, false)
    assert.equal(blockedPinned.reason, 'PINNED')

    const forced = manager.closeTab('t2', true)
    assert.equal(forced.closed, true)
    assert.equal(forced.nextActiveTabId, 't1')
  })
})
