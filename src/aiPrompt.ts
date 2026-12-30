import { TRIP_SCHEMA_VERSION } from './tripFileSchema'

/** Short example embedded in the AI prompt. Kept in sync with public/sample-trip.json in spirit, trimmed for length. */
export const PROMPT_EXAMPLE = {
  schemaVersion: TRIP_SCHEMA_VERSION,
  trip: {
    name: 'Tokyo 5-Day Escape',
    startDate: '2027-01-01',
    endDate: '2027-01-05',
    homeCurrency: 'MYR',
    currencies: ['JPY'],
    budget: 6000,
    dailyCap: 700,
    shoppingBudget: 1500,
    travellers: ['Kuan', 'Alex'],
    bookings: [{ title: 'Hotel (sample)', code: 'DEMO-HOTEL', note: 'Replace with your booking.' }],
    days: [
      {
        date: '2027-01-01',
        title: 'Arrival & Asakusa',
        transit: 'Airport train into the city, then subway.',
        weather: '',
        rainPlan: 'Nakamise arcade and Asakusa indoor shops',
        stops: [
          { time: '15:00', title: 'Check in', place: 'Asakusa, Tokyo', booking: 'Hotel (sample)' },
          { time: '17:00', title: 'Senso-ji Temple', place: 'Senso-ji' },
        ],
      },
    ],
    buyList: [{ name: 'Sunscreen', price: 900, currency: 'JPY', qty: 3, store: 'Drugstore', url: '', taxFree: true, homePrice: 45, homeMarket: 'MY', usualPrice: 1000 }],
    expenses: [],
    packing: [{ category: 'Documents', name: 'Passport' }],
  },
}

export const AI_PROMPT = `You convert a travel itinerary into a JSON file for the TripHelper app. Read my itinerary at the end and reply with ONE JSON object only.

OUTPUT RULES
- Reply with JSON only: no markdown code fences (\`\`\`), no comments, no explanations before or after.
- Use double quotes for all keys and strings. No trailing commas.
- Do not add keys that are not in the schema. Do not include ids.

SCHEMA (types shown for guidance; output real values)
{
  "schemaVersion": ${TRIP_SCHEMA_VERSION},
  "trip": {
    "name": string,
    "startDate": "YYYY-MM-DD",
    "endDate": "YYYY-MM-DD",
    "homeCurrency": "MYR",
    "currencies": ["JPY"],
    "budget": number,
    "dailyCap": number,
    "shoppingBudget": number,
    "travellers": ["Name"],
    "bookings": [{ "title": string, "code": string, "note": string }],
    "days": [{
      "date": "YYYY-MM-DD",
      "title": string,
      "transit": string,
      "weather": string,
      "rainPlan": string,
      "stops": [{ "time": "HH:MM", "title": string, "place": string, "booking": string }]
    }],
    "buyList": [{ "name": string, "price": number, "currency": "JPY", "qty": number, "store": string, "url": string, "taxFree": boolean, "homePrice": number, "homeMarket": "MY" or "SG", "usualPrice": number, "usualCurrency": "JPY" }],
    "expenses": [{ "title": string, "date": "YYYY-MM-DD", "amount": number, "currency": "JPY", "paidBy": "Name", "shares": { "Name": number } }],
    "packing": [{ "category": string, "name": string }]
  }
}

FIELD NOTES
- homeCurrency: the currency I budget in. currencies: destination currencies.
- budget, dailyCap, shoppingBudget: amounts in homeCurrency.
- bookings: flights, hotels, tickets. A stop's "booking" is optional and must exactly match a bookings[].title.
- days: one entry per date from startDate to endDate, in order. transit = transport/pass notes, rainPlan = rainy-day backup.
- stops: in visiting order. time is 24-hour "HH:MM", or "" if there is no time. place is the place name used for the map link.
- buyList[].homePrice, homeMarket, usualPrice, usualCurrency (optional): comparison prices for ONE item.
  - If I compare prices with Singapore, or homeCurrency is SGD and I don't say otherwise, use homeMarket "SG" and write homePrice in SGD. Otherwise use homeMarket "MY" and write homePrice in MYR for Malaysia.
  - homePrice: the typical price of buying the same item in that home market.
  - usualPrice: the typical price in the destination country. It defaults to the first currency in "currencies". Set usualCurrency only if the usual price is in a different destination currency.
  - Fill homePrice and usualPrice with typical prices only when you know them (from my itinerary or your knowledge). If you don't know a price, omit that field or use 0.

FORMAT RULES
- Dates: ISO format YYYY-MM-DD only (e.g. 2027-01-01). Never "1 Jan" or "01/02/2027".
- Times: 24-hour HH:MM only (e.g. "09:00", "18:45"). Never "9am" or "6:45 PM".
- Currencies: 3-letter ISO 4217 codes in uppercase (MYR, JPY, SGD, USD...). Never symbols like "RM" or "¥".
- Money and quantities: plain numbers (900, 12.5), never strings, never with symbols or thousands separators.
- Lists: use [] when there is nothing. Text you don't know: use "".
- days: include every date from startDate to endDate exactly once, even if a day has no plans.
- stops: in visiting order within the day.
- bookings: only include real bookings from my itinerary. Never invent confirmation codes; use "" if unknown.
- expenses: "paidBy" and every key in "shares" must be a name from "travellers". "shares" amounts are in homeCurrency.
- Only use information from my itinerary; don't invent places, prices or bookings. Reasonable guesses for titles are fine. The only exception is the typical comparison prices (homePrice and usualPrice) described above.

EXAMPLE (shortened: the real file lists every day)
${JSON.stringify(PROMPT_EXAMPLE, null, 2)}

MY ITINERARY
<paste your pre-planned itinerary here>
`

/** Prompt for updating an existing trip: instructions, then the current trip as schema v2 JSON. */
export function updatePrompt(tripJson: string): string {
  return `You update a trip for the TripHelper app. Below is my CURRENT trip as JSON, then my CHANGES. Reply with ONE JSON object only: the COMPLETE updated trip in the same format.

OUTPUT RULES
- Reply with JSON only: no markdown code fences (\`\`\`), no comments, no explanations before or after.
- Return the whole trip, including everything that did not change. Keep "schemaVersion": ${TRIP_SCHEMA_VERSION} and the same structure and keys as the current trip.
- Keep existing titles, names and dates exactly as they are unless my changes say otherwise. The app matches items by them (days by date, stops by title and time, everything else by title or name), so renaming an item makes it look like a new one.
- To remove something, leave it out of the result. Only leave out things my changes ask to remove.
- Do not add keys that are not in the current trip. Do not include ids.
- Keep values the app saved for items that stay, such as booking codes and notes, "bought", "packed", receipt flags, comparison prices (homePrice, homeMarket, otherHomePrice, usualPrice, usualCurrency) and expense "paidBy" and "shares".
- If the trip dates change, include one day for every date from startDate to endDate, in order.

FORMAT RULES
- Dates: YYYY-MM-DD. Times: 24-hour HH:MM, or "" if there is no time.
- Currencies: 3-letter uppercase codes (MYR, JPY, SGD...). Money and quantities: plain numbers.
- A stop's "booking" is optional and must exactly match a bookings[].title.
- Expense "paidBy" and every key in "shares" must be a name from "travellers".

CURRENT TRIP
${tripJson.trim()}

MY CHANGES
<write what changed or what to add here, e.g. "flight moved to 9am" or "add day 3 dinner at Ichiran 19:00">
`
}
