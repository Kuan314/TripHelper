import type { Data } from './types'

export function seed(): Data {
  const t = 'tokyo-demo'
  const u = 1 // any real edit is newer than seed data
  const r = <T extends object>(id: string, v: T) => ({ id, tripId: t, updatedAt: u, ...v })
  const day = (n: number, title: string, transit: string, rainPlan: string) =>
    r(`day${n}`, { date: `2027-01-0${n}`, title, transit, weather: 'Early January is cold and usually dry. Check the forecast.', rainPlan })
  const stop = (id: string, d: number, order: number, time: string, title: string, place: string, bookingId = '') =>
    r(id, { dayId: `day${d}`, order, time, title, place, bookingId })
  const pack = (id: string, category: string, name: string) => r(id, { category, name, packed: false })
  return {
    version: 1,
    trips: [{ id: t, updatedAt: u, name: 'Tokyo 5-Day Escape', start: '2027-01-01', end: '2027-01-05', home: 'MYR', currencies: ['JPY', 'USD'], budget: 6000, dailyCap: 700, shoppingBudget: 1500 }],
    travellers: [r('kuan', { name: 'Kuan' }), r('alex', { name: 'Alex' })],
    days: [
      day(1, 'Arrival & Asakusa', 'Airport train into the city, then subway.', 'Nakamise arcade and Asakusa indoor shops'),
      day(2, 'Shibuya & Harajuku', 'JR Yamanote line.', 'Shibuya department stores'),
      day(3, 'Ueno & Akihabara', 'Subway day pass may be worth it.', 'Tokyo National Museum'),
      day(4, 'Odaiba', 'Yurikamome line.', 'teamLab or indoor malls'),
      day(5, 'Ginza & departure', 'Leave luggage at the hotel or station lockers.', 'Tokyo Station underground'),
    ],
    stops: [
      stop('s1', 1, 0, '09:00', 'Land at Haneda', 'Haneda Airport', 'b1'),
      stop('s2', 1, 1, '15:00', 'Check in', 'Asakusa, Tokyo', 'b2'),
      stop('s3', 1, 2, '17:00', 'Senso-ji Temple', 'Senso-ji'),
      stop('s4', 2, 0, '10:00', 'Meiji Jingu', 'Meiji Jingu'),
      stop('s5', 2, 1, '14:00', 'Shibuya Crossing', 'Shibuya Scramble Crossing'),
      stop('s6', 3, 0, '10:00', 'Ueno Park', 'Ueno Park'),
      stop('s7', 3, 1, '14:00', 'Akihabara', 'Akihabara Station'),
      stop('s8', 4, 0, '11:00', 'Odaiba waterfront', 'Odaiba Seaside Park'),
      stop('s9', 5, 0, '10:00', 'Ginza shopping', 'Ginza'),
    ],
    buys: [
      r('i1', { name: 'Sunscreen', price: 900, homePrice: 45, homeMarket: 'MY', usualPrice: 1000, usualCurrency: 'JPY', currency: 'JPY', qty: 3, store: 'Drugstore', url: '', taxFree: true, bought: false, needsReceipt: false, hasReceipt: false, expenseId: '' }),
      r('i2', { name: 'Headphones', price: 10000, homePrice: 350, homeMarket: 'MY', usualPrice: 11000, usualCurrency: 'JPY', currency: 'JPY', qty: 1, store: 'Akihabara', url: '', taxFree: true, bought: false, needsReceipt: true, hasReceipt: false, expenseId: '' }),
    ],
    expenses: [],
    bookings: [
      r('b1', { title: 'Flight (sample)', code: 'DEMO-FLIGHT', note: 'Replace with your booking.', hasImage: false }),
      r('b2', { title: 'Hotel (sample)', code: 'DEMO-HOTEL', note: 'Replace with your booking.', hasImage: false }),
    ],
    packing: [pack('p1', 'Documents', 'Passport'), pack('p2', 'Documents', 'Travel insurance'), pack('p3', 'Electronics', 'Phone charger'), pack('p4', 'Electronics', 'Power bank (cabin bag)'), pack('p5', 'Clothes', 'Warm jacket'), pack('p6', 'Clothes', 'Walking shoes')],
  }
}
