import type { CutoffScheduleConfig, DeliveryEstimate } from './types.ts'

const JST_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tokyo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

interface JstParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
}

function getJstParts(timestampMs: number): JstParts {
  const parts = JST_FORMATTER.formatToParts(new Date(timestampMs))
  const readPart = (type: Intl.DateTimeFormatPartTypes): number => {
    const found = parts.find((p) => p.type === type)?.value
    if (!found) {
      throw new Error(`Missing JST date part: ${type}`)
    }
    return Number.parseInt(found, 10)
  }

  return {
    year: readPart('year'),
    month: readPart('month'),
    day: readPart('day'),
    hour: readPart('hour') % 24,
    minute: readPart('minute'),
  }
}

function formatYmd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function addCalendarDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map((n) => Number.parseInt(n, 10))
  const utc = Date.UTC(y!, m! - 1, d! + days)
  const dt = new Date(utc)
  return formatYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())
}

function getDayOfWeekUtc(ymd: string): number {
  const [y, m, d] = ymd.split('-').map((n) => Number.parseInt(n, 10))
  return new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay()
}

function isBusinessDay(
  ymd: string,
  skipWeekends: boolean,
  holidaySet: ReadonlySet<string>,
): boolean {
  if (holidaySet.has(ymd)) {
    return false
  }
  if (skipWeekends) {
    const dow = getDayOfWeekUtc(ymd)
    if (dow === 0 || dow === 6) {
      return false
    }
  }
  return true
}

function nextBusinessDay(
  startYmd: string,
  inclusive: boolean,
  skipWeekends: boolean,
  holidaySet: ReadonlySet<string>,
): string {
  let cursor = inclusive ? startYmd : addCalendarDays(startYmd, 1)
  while (!isBusinessDay(cursor, skipWeekends, holidaySet)) {
    cursor = addCalendarDays(cursor, 1)
  }
  return cursor
}

/**
 * Computes JST-normalized dispatch and earliest delivery dates regardless of
 * the caller's system timezone.
 */
export function calculateEarliestDeliveryDate(
  orderTimestampMs: number,
  config: CutoffScheduleConfig,
): DeliveryEstimate {
  if (config.leadBusinessDays < 0) {
    throw new Error('leadBusinessDays must be >= 0')
  }

  const jst = getJstParts(orderTimestampMs)
  const orderDateJst = formatYmd(jst.year, jst.month, jst.day)
  const orderTimeJst = `${String(jst.hour).padStart(2, '0')}:${String(jst.minute).padStart(2, '0')}`

  const afterCutoff =
    jst.hour > config.cutoffHourJst ||
    (jst.hour === config.cutoffHourJst && jst.minute >= config.cutoffMinuteJst)

  const holidaySet = new Set(config.holidaysJst)

  // If ordered before cutoff on a business day, dispatch begins that day; otherwise next business day.
  const dispatchBusinessDateJst = nextBusinessDay(
    orderDateJst,
    !afterCutoff,
    config.skipWeekends,
    holidaySet,
  )

  let deliveryDate = dispatchBusinessDateJst
  for (let i = 0; i < config.leadBusinessDays; i += 1) {
    deliveryDate = nextBusinessDay(deliveryDate, false, config.skipWeekends, holidaySet)
  }

  return {
    orderDateJst,
    orderTimeJst,
    afterCutoff,
    dispatchBusinessDateJst,
    earliestDeliveryDateJst: deliveryDate,
  }
}
