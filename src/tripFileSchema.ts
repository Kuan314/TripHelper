// Portable, versioned trip file format ("TripHelper trip file", schemaVersion 2).
//
// The app stores all trips together in one flat, id-linked database (see types.ts). That shape is
// fine internally but awkward to write by hand or ask an AI for, so files that describe ONE trip
// use this nested format instead. tripFile.ts converts between the two.

export const TRIP_SCHEMA_VERSION = 2

export interface TripFileStop {
  time: string // "HH:MM" 24-hour, or "" when untimed
  title: string
  place: string // used for the Maps link
  booking?: string // title of a booking in this trip's bookings list
}

export interface TripFileDay {
  date: string // "YYYY-MM-DD"
  title: string
  transit: string
  weather: string
  rainPlan: string
  stops: TripFileStop[]
}

export interface TripFileBooking { title: string; code: string; note: string }

export interface TripFileBuyItem {
  name: string
  price: number // price for one item, in `currency`
  currency: string
  qty: number
  store: string
  url: string
  homePrice?: number // optional price for one item at home: MYR for Malaysia, SGD for Singapore
  homeMarket?: 'MY' | 'SG' // omitted = trip.homeMarket, or the default from homeCurrency
  otherHomePrice?: number // optional price for one item in the other home market; preserves both when switching
  usualPrice?: number // optional usual price for one item in the destination country
  usualCurrency?: string // optional; omitted = first destination currency in trip.currencies
  taxFree: boolean
  bought: boolean
  needsReceipt: boolean
  hasReceipt: boolean
}

export interface TripFileExpense {
  title: string
  date: string
  amount: number
  currency: string
  homeAmount?: number // amount in homeCurrency; estimated on import when omitted
  paidBy: string // traveller name
  shares?: Record<string, number> // traveller name -> share in homeCurrency; split equally when omitted
}

export interface TripFilePackItem { category: string; name: string; packed: boolean }

export interface TripFile {
  schemaVersion: typeof TRIP_SCHEMA_VERSION
  trip: {
    name: string
    startDate: string
    endDate: string
    homeCurrency: string
    homeMarket?: 'MY' | 'SG' // default home market for Buy comparisons
    currencies: string[] // destination currencies
    budget: number // in homeCurrency
    dailyCap: number
    shoppingBudget: number
    travellers: string[]
    bookings: TripFileBooking[]
    days: TripFileDay[]
    buyList: TripFileBuyItem[]
    expenses: TripFileExpense[]
    packing: TripFilePackItem[]
  }
}
