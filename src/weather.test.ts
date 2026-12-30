import { describe, expect, it } from 'vitest'
import { guessDayPlace, isForecastable, needsRainHint, parseForecastResponse, weatherLabel } from './weather'
import type { Day, Stop, Trip } from './types'

describe('weather helpers', () => {
  it('maps WMO weather codes to labels and icons', () => {
    expect(weatherLabel(0).label).toBe('Clear')
    expect(weatherLabel(63).label).toBe('Rain')
    expect(weatherLabel(95).label).toBe('Thunderstorm')
    expect(weatherLabel(71).label).toBe('Snow')
  })

  it('checks the 16-day forecast window', () => {
    expect(isForecastable('2027-01-01', '2027-01-01')).toBe(true)
    expect(isForecastable('2027-01-16', '2027-01-01')).toBe(true)
    expect(isForecastable('2027-01-17', '2027-01-01')).toBe(false)
    expect(isForecastable('2026-12-31', '2027-01-01')).toBe(false)
  })

  it('triggers rain hint at 60% or higher', () => {
    expect(needsRainHint(59)).toBe(false)
    expect(needsRainHint(60)).toBe(true)
    expect(needsRainHint(85)).toBe(true)
    expect(needsRainHint(undefined)).toBe(false)
  })

  it('guesses day place from stops or cleaned trip name', () => {
    const trip: Trip = { id: 't1', updatedAt: 1, name: 'Tokyo 5-Day Escape', start: '2027-01-01', end: '2027-01-05', home: 'MYR', currencies: ['JPY'], budget: 0, dailyCap: 0, shoppingBudget: 0 }
    const day: Day = { id: 'd1', tripId: 't1', updatedAt: 1, date: '2027-01-01', title: 'Day 1', transit: '', weather: '', rainPlan: '' }
    const stops: Stop[] = [{ id: 's1', tripId: 't1', updatedAt: 1, dayId: 'd1', order: 0, time: '09:00', title: 'Hotel', place: 'Asakusa, Tokyo', bookingId: '' }]
    expect(guessDayPlace(day, stops, trip)).toBe('Tokyo')
    expect(guessDayPlace(day, [], trip)).toBe('Tokyo')
  })

  it('parses Open-Meteo daily forecast JSON', () => {
    const parsed = parseForecastResponse({
      daily: {
        time: ['2027-01-01', '2027-01-02'],
        temperature_2m_max: [12.4, 15.6],
        temperature_2m_min: [3.2, 6.8],
        precipitation_probability_max: [10, 75],
        weather_code: [0, 61],
      },
    }, 'Tokyo')
    expect(parsed['2027-01-01']).toEqual({ date: '2027-01-01', maxTemp: 12, minTemp: 3, precipProb: 10, code: 0, place: 'Tokyo' })
    expect(parsed['2027-01-02']).toEqual({ date: '2027-01-02', maxTemp: 16, minTemp: 7, precipProb: 75, code: 61, place: 'Tokyo' })
  })
})
