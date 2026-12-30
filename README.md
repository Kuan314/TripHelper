# TripHelper

Offline-first trip planner PWA (React, Vite, TypeScript, Tailwind). Ships with a sample Tokyo 5-day trip, MYR home currency.

## Run

    npm install
    npm run dev
    npm run build   # static site in dist/
    npm test        # validation / import tests (vitest)

## Features

What's-next Today view, daily itinerary with automatic Open-Meteo weather, buy list with Tax-Free estimate, currency converter with offline-cached rates,
quick-add expenses and minimum-transfer Settle up, full-screen Bookings wallet, packing list, JSON import, in-app Ask AI and copy-paste AI trip updates, and optional shared trips.

## Notes

- Data is stored in the browser, or in your account for shared trips. Export a trip now and then with **Share this trip**.
- Booking screenshots of trips saved on this device stay on that device. Screenshots of shared trips are shared with the trip members (see below).
- Tax-Free figures are estimates. The buy list removes the 10% tax from a tax-inclusive price (about 9.1%). Check Japan's current refund rules before you travel.
- Exchange rates: https://www.exchangerate-api.com. All conversions use these rates (cached for offline use).
- The FX page lists your home currency and all added currencies together. Tap any currency and use the keypad to enter an amount such as `1200 + 850 × 2` (× and ÷ are calculated before + and −); every currency updates as you type. **C** clears the input and **=** finishes the calculation. **Refresh** at the top right updates the rates; offline, the saved rates are used.
- The Buy page compares each item's price with buying it in Malaysia (MYR) or Singapore (SGD), which you can choose, and with its usual price in the destination country. Switching between Malaysia and Singapore changes the comparison for every item and keeps any prices saved for either market. Add these prices when adding an item or with **Add prices** on an existing item. Comparison prices are per item.

## Trip JSON format (schemaVersion 2)

TripHelper keeps all trips together in the browser (`localStorage` key `th.data`) as one flat database:
separate lists for `trips`, `travellers`, `days`, `stops`, `buys`, `expenses`, `bookings` and `packing`,
linked by internal ids (`tripId`, `dayId`, `bookingId`, traveller ids in `paidBy`/`shares`) and stamped with
sync fields (`updatedAt`, `deletedAt`). That is fine for storage and sync, but it is hard to write by hand or
ask an AI to produce, and the old "Export .json" only produced this whole-database backup.

Files that describe **one trip** now use a nested, versioned format instead:

```json
{
  "schemaVersion": 2,
  "trip": {
    "name": "Tokyo 5-Day Escape",
    "startDate": "2027-01-01",
    "endDate": "2027-01-05",
    "homeCurrency": "MYR",
    "currencies": [
      "JPY",
      "USD"
    ],
    "budget": 6000,
    "dailyCap": 700,
    "shoppingBudget": 1500,
    "travellers": [
      "Kuan",
      "Alex"
    ],
    "bookings": [
      {
        "title": "Flight (sample)",
        "code": "DEMO-FLIGHT",
        "note": "Replace with your booking."
      },
      {
        "title": "Hotel (sample)",
        "code": "DEMO-HOTEL",
        "note": "Replace with your booking."
      }
    ],
    "days": [
      {
        "date": "2027-01-01",
        "title": "Arrival & Asakusa",
        "transit": "Airport train into the city, then subway.",
        "weather": "Early January is cold and usually dry. Check the forecast.",
        "rainPlan": "Nakamise arcade and Asakusa indoor shops",
        "stops": [
          {
            "time": "09:00",
            "title": "Land at Haneda",
            "place": "Haneda Airport",
            "booking": "Flight (sample)"
          },
          {
            "time": "15:00",
            "title": "Check in",
            "place": "Asakusa, Tokyo",
            "booking": "Hotel (sample)"
          },
          {
            "time": "17:00",
            "title": "Senso-ji Temple",
            "place": "Senso-ji"
          }
        ]
      },
      {
        "date": "2027-01-02",
        "title": "Shibuya & Harajuku",
        "transit": "JR Yamanote line.",
        "weather": "Early January is cold and usually dry. Check the forecast.",
        "rainPlan": "Shibuya department stores",
        "stops": [
          {
            "time": "10:00",
            "title": "Meiji Jingu",
            "place": "Meiji Jingu"
          },
          {
            "time": "14:00",
            "title": "Shibuya Crossing",
            "place": "Shibuya Scramble Crossing"
          }
        ]
      },
      {
        "date": "2027-01-03",
        "title": "Ueno & Akihabara",
        "transit": "Subway day pass may be worth it.",
        "weather": "Early January is cold and usually dry. Check the forecast.",
        "rainPlan": "Tokyo National Museum",
        "stops": [
          {
            "time": "10:00",
            "title": "Ueno Park",
            "place": "Ueno Park"
          },
          {
            "time": "14:00",
            "title": "Akihabara",
            "place": "Akihabara Station"
          }
        ]
      },
      {
        "date": "2027-01-04",
        "title": "Odaiba",
        "transit": "Yurikamome line.",
        "weather": "Early January is cold and usually dry. Check the forecast.",
        "rainPlan": "teamLab or indoor malls",
        "stops": [
          {
            "time": "11:00",
            "title": "Odaiba waterfront",
            "place": "Odaiba Seaside Park"
          }
        ]
      },
      {
        "date": "2027-01-05",
        "title": "Ginza & departure",
        "transit": "Leave luggage at the hotel or station lockers.",
        "weather": "Early January is cold and usually dry. Check the forecast.",
        "rainPlan": "Tokyo Station underground",
        "stops": [
          {
            "time": "10:00",
            "title": "Ginza shopping",
            "place": "Ginza"
          }
        ]
      }
    ],
    "buyList": [
      {
        "name": "Sunscreen",
        "price": 900,
        "currency": "JPY",
        "qty": 3,
        "store": "Drugstore",
        "url": "",
        "taxFree": true,
        "bought": false,
        "needsReceipt": false,
        "hasReceipt": false,
        "homePrice": 45,
        "homeMarket": "MY",
        "usualPrice": 1000,
        "usualCurrency": "JPY"
      },
      {
        "name": "Headphones",
        "price": 10000,
        "currency": "JPY",
        "qty": 1,
        "store": "Akihabara",
        "url": "",
        "taxFree": true,
        "bought": false,
        "needsReceipt": true,
        "hasReceipt": false,
        "homePrice": 350,
        "homeMarket": "MY",
        "usualPrice": 11000,
        "usualCurrency": "JPY"
      }
    ],
    "expenses": [],
    "packing": [
      {
        "category": "Documents",
        "name": "Passport",
        "packed": false
      },
      {
        "category": "Documents",
        "name": "Travel insurance",
        "packed": false
      },
      {
        "category": "Electronics",
        "name": "Phone charger",
        "packed": false
      },
      {
        "category": "Electronics",
        "name": "Power bank (cabin bag)",
        "packed": false
      },
      {
        "category": "Clothes",
        "name": "Warm jacket",
        "packed": false
      },
      {
        "category": "Clothes",
        "name": "Walking shoes",
        "packed": false
      }
    ]
  }
}
```

(This is [`public/sample-trip.json`](public/sample-trip.json), the sample Tokyo trip in the new format.)

| Field | Meaning |
| --- | --- |
| `schemaVersion` | `2` for this format. A higher version is rejected with a message to update the app. |
| `trip.name` | Trip name (required). |
| `trip.startDate`, `trip.endDate` | `YYYY-MM-DD`. End must not be before start; at most 60 days. |
| `trip.homeCurrency` | 3-letter ISO 4217 code of your budgeting currency, e.g. `MYR`. Defaults to `MYR`. |
| `trip.homeMarket` | Optional default home market for Buy comparisons: `MY` (Malaysia, MYR) or `SG` (Singapore, SGD). Defaults to `SG` when `homeCurrency` is SGD, otherwise `MY`. |
| `trip.currencies` | Destination currency codes, e.g. `["JPY"]`. |
| `trip.budget`, `trip.dailyCap`, `trip.shoppingBudget` | Numbers in `homeCurrency`. `dailyCap` defaults to budget ÷ days. |
| `trip.travellers` | Names. Defaults to `["Me"]`. |
| `trip.bookings` | `{ title, code, note }`. Screenshots stay on the device and are never exported. |
| `trip.days` | One entry per date: `{ date, title, transit, weather, rainPlan, stops }`. Missing dates are added as empty days. |
| `trip.days[].stops` | In visiting order: `{ time, title, place, booking }`. `time` is 24-hour `HH:MM` or `""`; `booking` is a booking **title**. |
| `trip.buyList` | `{ name, price, currency, qty, store, url, taxFree, bought, needsReceipt, hasReceipt }`. `price` is the actual price per item. Optional comparison fields: `homePrice` (price per item at home), `homeMarket` (`MY` = MYR, `SG` = SGD; defaults to the trip's home market), `otherHomePrice` (price per item in the other home market, kept when you switch between Malaysia and Singapore), `usualPrice` (usual price per item in the destination country), and `usualCurrency` (defaults to the first destination currency). Omit unknown comparison prices or use `0`; older files without these fields still load. |
| `trip.expenses` | `{ title, date, amount, currency, homeAmount, paidBy, shares }`. `paidBy` and `shares` keys are traveller **names**; `shares` are in `homeCurrency`. |
| `trip.packing` | `{ category, name, packed }`. |

Only `trip.name`, `trip.startDate` and `trip.endDate` are required; everything else has a default.

### Importing a trip

Tap **+ Trip → Import JSON / AI**. Paste the JSON or upload a `.json` file, press **Check JSON**, review the preview, then **Add as new trip**.

- Markdown code fences, text before or after the JSON, trailing commas and comments are ignored.
- Common variations are accepted with a note in the preview: `9:00` or `5:30 PM` times, `2027/01/02` dates, lowercase currency codes, numbers written as text, old field names (`start`, `end`, `home`), and a flat `stops` list with a `date` on each stop.
- Errors name the field, e.g. `trip.days[0].stops[1].time`.
- Every import gets new ids, so it always becomes a new trip and never overwrites an existing one.
- Old all-trips backup files can be imported here too; each trip in them is added as a new trip.

**More → Share and backup → Share this trip** writes the current trip in this same format, so exported files can be imported again as a new trip.
The old all-trips backup export and the Import & merge option in Settings were removed. Old all-trips backup files can still be imported with **+ Trip → Import JSON / AI**, which adds each trip as a new trip.

### Existing data

Trips already saved on a device (storage version 1) load as before. On load, saved data and backups are passed through a migration
that fills in fields or lists that are missing and drops records that cannot be used, instead of discarding everything.
The internal storage format is unchanged, so older versions of the app can still read backups.

## Sample AI prompt

The same prompt is in the app under **+ Trip → Import JSON / AI → Sample prompt**, with a copy button.
Copy it into ChatGPT, Claude, Gemini, Grok or another AI, replace the last line with your itinerary, then paste the reply into the import box.

````text
You convert a travel itinerary into a JSON file for the TripHelper app. Read my itinerary at the end and reply with ONE JSON object only.

OUTPUT RULES
- Reply with JSON only: no markdown code fences (```), no comments, no explanations before or after.
- Use double quotes for all keys and strings. No trailing commas.
- Do not add keys that are not in the schema. Do not include ids.

SCHEMA (types shown for guidance; output real values)
{
  "schemaVersion": 2,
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
{
  "schemaVersion": 2,
  "trip": {
    "name": "Tokyo 5-Day Escape",
    "startDate": "2027-01-01",
    "endDate": "2027-01-05",
    "homeCurrency": "MYR",
    "currencies": [
      "JPY"
    ],
    "budget": 6000,
    "dailyCap": 700,
    "shoppingBudget": 1500,
    "travellers": [
      "Kuan",
      "Alex"
    ],
    "bookings": [
      {
        "title": "Hotel (sample)",
        "code": "DEMO-HOTEL",
        "note": "Replace with your booking."
      }
    ],
    "days": [
      {
        "date": "2027-01-01",
        "title": "Arrival & Asakusa",
        "transit": "Airport train into the city, then subway.",
        "weather": "",
        "rainPlan": "Nakamise arcade and Asakusa indoor shops",
        "stops": [
          {
            "time": "15:00",
            "title": "Check in",
            "place": "Asakusa, Tokyo",
            "booking": "Hotel (sample)"
          },
          {
            "time": "17:00",
            "title": "Senso-ji Temple",
            "place": "Senso-ji"
          }
        ]
      }
    ],
    "buyList": [
      {
        "name": "Sunscreen",
        "price": 900,
        "currency": "JPY",
        "qty": 3,
        "store": "Drugstore",
        "url": "",
        "taxFree": true,
        "homePrice": 45,
        "homeMarket": "MY",
        "usualPrice": 1000
      }
    ],
    "expenses": [],
    "packing": [
      {
        "category": "Documents",
        "name": "Passport"
      }
    ]
  }
}

MY ITINERARY
<paste your pre-planned itinerary here>
````

## Shared trips (Firebase)

Trips are stored on the device by default. Signing in with Google (optional) adds shared trips:

1. Open **More → Shared trips** and tap **Sign in with Google**. Without signing in, the app works as before and nothing is sent to Firebase.
2. While signed in, new trips and imported trips are saved privately in your account. A trip that is only on this device can be moved with **Move to my account to share**.
3. The owner creates an invite link and chooses **Can edit** or **View only**, then sends it (for example to 5 friends). Each link looks like `https://kuan314.github.io/TripHelper/?invite=<tripId>.<token>`.
4. Someone opening the link signs in with Google once and taps **Join trip**. No one has to be added in the Firebase console.
5. The owner sees the member list in **Shared trips**, can switch a member between **Can edit** and **View only**, remove members, and revoke invite links. Revoking a link stops new people from joining with it; people who already joined keep their access until removed.
6. Changes by the owner and editors appear for everyone live. Changes made offline are saved on the device and sent when the connection returns. Viewers see the trip without add, edit or delete controls.
7. Members can **Leave this trip**. The owner can **Delete this shared trip** for everyone (Danger zone).

Notes:

- Anyone who signs in can create their own private trips and invite others. All shared trips use the free Firebase Spark allowance of the `triphelper-b1fc3` project.
- Signing out hides shared trips on that device until the next sign-in. Trips saved only on the device are not affected.
- Each record of a trip is one Firestore document, so two people editing different items do not overwrite each other. If two people edit the same item, the last write wins.
- Booking screenshots of shared trips are shared with the trip members. In the browser they are resized to a 1600px long edge (smaller if needed) and saved as WebP or JPEG, lowering the quality until the image is about 300 KB or less. Each screenshot is stored as its own document at `trips/{tripId}/images/{bookingId}`, so booking records stay small. Members see screenshots live, and they are cached for offline use. The owner and editors can add, replace or delete them; viewers can only see them. A copy is also kept on the device that added the screenshot.
- When a trip on this device is moved to the account, its existing screenshots are compressed and uploaded too. If one fails, the app says which booking was affected.
- Shared trips created before screenshot sharing: when the owner or an editor opens the app on the device that holds a screenshot, and the trip has no shared copy of it yet, that screenshot is uploaded automatically.
- Limits: Firestore documents must be under 1 MB. The rules accept a screenshot of up to 900,000 base64 characters (about 675 KB of image data). Screenshots are normally about 300 KB or less (about 400 KB as base64). Very detailed photos may stay a little above 300 KB if they cannot be reduced further, but still within the limit. Deleting a booking also deletes its shared screenshot. Deleting a shared trip only marks the trip as deleted; its screenshot documents stay stored but can no longer be read by anyone.
- The Firebase web config in `src/cloud/firebase.ts` is public by design. Access is controlled by `firestore.rules`.
- The Firebase SDK is loaded only when sharing is used (after signing in, or when an invite link is opened).

### Firestore data and rules

```
trips/{tripId}                     { ownerUid, createdAt, name, deleted }
trips/{tripId}/records/{coll__id}  { coll, tripId, rec }  one document per app record
trips/{tripId}/members/{uid}       { uid, role: owner|editor|viewer, name, email, photo, inviteToken, joinedAt }
trips/{tripId}/invites/{token}     { role: editor|viewer, revoked, createdAt, createdBy }
users/{uid}/trips/{tripId}         the trips a user belongs to
```

`firestore.rules` lets only members read a trip, only the owner and editors write trip records, and only the owner manage members and invites. A new member document must name an existing invite that is not revoked and gives the same role. Everything else is denied.

Deploy the rules after changing them: paste `firestore.rules` into Firebase console → Firestore → Rules → Publish, or run `npx firebase deploy --only firestore:rules` after `npx firebase login`.

Test the rules with the Firestore emulator (needs Java 21 or newer):

    npm run test:rules

## Update this trip from AI

**More → Share and backup → Update this trip from AI** updates the current trip in place, instead of creating a new one.

1. Tap **Copy for AI**. This copies instructions plus the current trip as schema v2 JSON.
2. Paste it into ChatGPT, Claude, Gemini, Grok or another AI, and write your changes at the end, e.g. “flight moved to 9am” or “add day 3 dinner at Ichiran 19:00”. The AI replies with the complete updated trip.
3. Paste the reply into **AI result**, or upload the `.json` file, and tap **Check update**. Code fences and surrounding text are ignored, and errors name the field.
4. The preview lists what will be added, changed and removed, grouped by trip details, days and stops, bookings, buy list, expenses, packing and travellers.
   - **Remove items not in the AI result** is ticked by default. Untick it to keep items the AI left out.
   - **Also remove expenses not in the AI result** is off by default, so logged expenses are kept unless you tick it.
5. Tap **Apply to this trip**. Items are matched to existing records so their ids stay the same: days by date; stops by title and time on the same day, then title on the same day, then title and time on another day, then title anywhere; bookings, buy items, packing items and travellers by title or name; expenses by title and date, then title. Booking screenshots stay attached to bookings that still match.
6. Before applying, the trip is saved on this device. **Restore previous version** puts it back.

This works for shared trips too: the changes are written record by record and sync live to other members. Viewers cannot use it. The saved previous version is kept only on the device that applied the update.

## On-trip convenience features

### Ask AI inside the app

Tap **Ask AI** on **Today** or **Plan** to use the built-in AI assistant (powered by Firebase AI Logic with `GoogleAIBackend` and `gemini-3.5-flash-lite` on the free Spark tier, protected by Firebase App Check with reCAPTCHA Enterprise).

- Requires signing in with Google. Both AI Logic and App Check are lazy-loaded only when used, so local-only users pay zero cost.
- **Change trip:** describe changes (e.g. “flight moved to 9am”) or paste a booking confirmation email. The AI returns the updated trip JSON, which goes through the exact same **Review update** preview, removal checkboxes, and **Restore previous version** undo flow as copy-paste updates. Viewers cannot apply changes.
- **Ask a question:** ask lightweight questions like “what's tomorrow's plan?” or “where's my hotel booking code?” answered directly from your trip data with no edits.
- **Limits:** free Gemini Developer API usage has daily and per-minute rate limits; if hit, the app shows “Free AI limit reached, try again later.” The copy-paste flow in **More → Share and backup** always remains available as a fallback.

### “What's next” Today screen

- Shows the next upcoming stop with a live countdown, a one-tap **Directions** button (Google Maps directions URL, iOS-friendly), the linked booking's readable code and quick tap target for its full-screen pass, today's weather, and the rest of today's stops.
- Handles before-trip, during-trip, between-days, and after-trip states.

### Quick-add expenses & Settle up

- A floating **+** button on **Today** and **Money** opens a minimal sheet with the amount auto-focused, currency defaulting to the last used or local trip currency, payer defaulting to the last used traveller, optional note, and equal split across everyone (saves in ~2 taps).
- **Money → Settle up** shows who owes whom in the home currency using the minimum number of transfers, alongside each traveller's paid, share, and net totals.

### Scan receipts

Tap **Scan receipt** in the **Quick expense** sheet or on **Money → Expenses** to take a photo with the back camera, or tap **Choose photo** to pick an existing image. The browser shrinks the photo and sends it to the same free Firebase AI Logic model as Ask AI. This requires Google sign-in and internet. Each scan counts as one AI request, and nothing is saved until you review the details and tap **Save expense**.

- The merchant, final total paid, currency and date are filled in. Split and payer keep their usual defaults. Expand **Items** to see item names translated into English next to the original text, with quantities, prices and tax. The receipt note holds a short, editable summary.
- A missing date, or a date outside the trip, defaults to today with a note. An unknown currency defaults to the trip's local currency. If the total cannot be read, enter it yourself; the other details are kept.
- **Keep receipt photo** optionally attaches the compressed image. Local trips store it in IndexedDB on this device. Shared trips store it alongside booking screenshots in Firestore, so all members can see it. Untick it to save without the photo. Deleting the expense deletes its attached photo.
- Viewers of shared trips cannot scan receipts.

### Bookings wallet

- **Lists → Bookings** displays bookings as wallet cards sorted chronologically by linked stop date, with today's bookings highlighted and confirmation codes shown large and readable.
- Tapping a booking opens a full-screen, high-contrast white view of the confirmation code and screenshot with pinch-zoom and tap-to-zoom, and uses the Screen Wake Lock API (where supported) to keep the screen awake at counters and gates.

### Automatic weather

- Uses the free [Open-Meteo](https://open-meteo.com/) geocoding and forecast APIs (no API key) to show daily min/max temperature, condition, and precipitation probability for each day's location on **Today** and **Plan**.
- Cached locally and refreshed at most every 3 hours; falls back to cached forecasts offline.
- Forecasts cover 16 days ahead; days further out show “Forecast not yet available.”
- When rain probability is 60% or higher, a rain hint links to that day's rain backup plan. Manual weather notes on a day still override automatic weather.

### Packing list

Open **Lists → Packing**. Items are grouped by category under collapsible headers, each showing how many items in that group are packed.

- **Auto group with AI:** uses the same free, lazy-loaded Firebase AI Logic model as Ask AI. It sends only the packing item names and current categories (with item ids) and suggests one of: Documents & money, Clothes, Toiletries, Electronics, Health & medicine, Travel gear, Snacks, Other. The AI can keep an existing custom category when it fits.
- **Preview:** review the moves grouped by new category, untick any you don't want, then tap **Apply**. Only categories change; items keep their ids, packed state and order. Items deleted, renamed or moved by someone else since the preview are skipped.
- **Undo:** restores the categories from the last grouping on this device. Items that were deleted or moved to another category afterwards are left alone.
- **New items:** as you type an item name, the app instantly suggests a category using a built-in keyword list (English, Malay, Chinese, Japanese and some Korean). This works offline without signing in and makes no AI call. Choose another category or type your own to override it. Unrecognized items go to Other.
- **Access:** AI grouping needs Google sign-in and internet, and counts toward the same free AI limits. It works for local and shared trips. Only the owner and editors of a shared trip can group, apply or undo; viewers can still open and close category groups.

### Translator

Open **Translate** next to **Ask AI** on **Today**, or go to **Lists → Translate**.

- **Languages:** *My language* starts as English. *Their language* starts from the trip's local currency (JPY → Japanese, KRW → Korean, THB → Thai, TWD → Traditional Chinese, CNY → Simplified Chinese, VND → Vietnamese, IDR → Indonesian, MYR → Malay, and so on). For currencies used in several countries, such as EUR, the app suggests one language and asks you to pick. Use **⇄** to swap. Choices are saved per trip on this device.
- **Text:** type anything and translate it with the same free, lazy-loaded Firebase AI Logic model as Ask AI (`gemini-3.5-flash-lite`, `GoogleAIBackend`, App Check). Replies are structured JSON. For Japanese, Korean, Chinese, Thai, Khmer, and Burmese, a romanization / pronunciation line is shown too.
- **Talk:** conversation mode with big **Me** and **Them** buttons. Each side can type, or speak with the browser's speech recognition (the mic is hidden if the browser doesn't support it). The history appears as chat bubbles showing both the original and the translation.
- **Speak aloud** uses the device's speech voices and matches the target language. The button is hidden if the device has no voice for that language.
- **Show to staff** opens the translation full screen in large text. **Flip 180°** turns it around so the person opposite can read it, and the screen stays awake (Wake Lock, as in the Bookings wallet).
- **Photo:** take or choose a photo of a menu, sign, or label. The browser shrinks it (same compressor as booking screenshots) and sends it to Gemini. You get the translated text back, and for menus a list of dishes with translations, short descriptions, and prices.
- **Phrases:** 16 built-in essentials (thank you, how much, where is the toilet, halal / no pork, allergy, the bill please, and so on). Translate them one at a time or all at once. They are cached on the device, so after the first time they work offline. **☆ Save** keeps any translation in **Saved**, also stored locally.
- **Requirements:** translating needs Google sign-in and internet, with the same friendly messages as Ask AI when you're offline or the free limit is reached. Cached phrases and saved translations work offline and without signing in.
- **Limits:** speech recognition support varies. Chrome on Android supports it; Safari on iOS supports it from recent versions but may need a network connection and can be unreliable. Firefox doesn't support it, so the mic is hidden there. Available speech voices depend on the device.
