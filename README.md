# TripHelper

Offline-first trip planner PWA (React, Vite, TypeScript, Tailwind). Ships with a sample Tokyo 5-day trip, MYR home currency.

## Run

    npm install
    npm run dev
    npm run build   # static site in dist/

## Features

Overview, daily itinerary, buy list with Tax-Free estimate, currency converter with offline-cached rates,
expenses and splits, booking vault, packing list, JSON/XML merge and optional Google Drive sync.

## Notes

- Data is stored in the browser. Export a backup now and then.
- Booking screenshots stay on the device that added them.
- Merge is last-write-wins per record, based on each device's clock.
- Tax-Free figures are estimates. The converter's toggle takes 10% off; the buy list removes the 10% tax from a tax-inclusive price (about 9.1%). Check Japan's current refund rules before you travel.
- Drive sync uses the `drive.file` scope, so it sees only files this app created for the signed-in account.
  For two people with different Google accounts, use file export/import.
- Exchange rates: https://www.exchangerate-api.com
