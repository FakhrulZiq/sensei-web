# SenSei Web

Browser workspace for SenSei accounts. The phone authorizes a browser with the existing QR key handoff. Financial records stay end-to-end encrypted on the server and are decrypted in this browser with `sensei-crypto`.

## Configure

1. Copy `.env.example` to `.env.local`.
2. Set the Firebase web app values from the same Firebase project used by `sensei-be` and `sensei-rn`.
3. Set `NEXT_PUBLIC_API_URL` to the backend origin. The default local backend port is `3000`; the web dev server uses `3001`.
4. Add the web origin to the backend `CORS_ORIGINS` setting and enable Firebase Authentication and Storage for the project.

The optional emulator URL values connect the web client to Auth and Storage emulators. Firestore access is through the backend API only.

```sh
npm install
npm run dev
```

Open `http://localhost:3001`, choose **Show QR code**, then scan the code from SenSei → Backup → Link a browser. The phone asks for confirmation before it shares the data key. QR sessions expire after two minutes. The browser Firebase login and data key are stored in browser persistent storage until sign-out; a phone can revoke the browser from Backup → Manage linked browsers.

## Data and privacy

- The QR carries the existing `sensei://link` payload: one-time session ID and ephemeral browser X25519 public key. The private key is generated and kept in the browser while linking.
- After phone approval, the backend returns the wrapped key approval and a Firebase custom token. The browser opens the key locally, signs in, then decrypts `/sync/pull` records locally.
- Edits are encrypted with the shared `sensei-crypto` package before `/sync/push`. The backend never receives plaintext finance records.
- The browser stores the data key and decrypted cache in IndexedDB. Use **Sign out** to clear both. Removing site data also clears the local browser key.
- Receipt images already kept in cloud storage can be viewed after local decryption. New receipt capture and upload remain in the phone app.

## Budget workspace

- **Plan** opens Budget Review. Select a cycle, compare it with another one, inspect the qualifying transactions for a category, and export the totals and source rows. Save a snapshot to preserve the limits and dates for that cycle.
- **Insights** shares date, account, category, merchant, and transaction-type filters across reports. Saved filters, budget snapshots, and Planning Records sync as encrypted settings.
- **Forecast** uses recorded balances and scheduled obligations. Scenario changes stay in the forecast. Planning Records supports manually entered statement lines, pot movements, loan terms, allocations, household budgets, and approval notes within the signed-in account.
- **Spending map** uses locations already saved on transactions. Pins and the heat layer are drawn in the browser. The basemap uses OpenFreeMap and Esri tiles. A basic map with OpenStreetMap street tiles or Esri satellite tiles is available if the WebGL map cannot load. Development and production build scripts prepare the matching MapLibre worker automatically.

## Shared crypto updates

The package uses the built `sensei-crypto` archive already produced for the mobile app. After changing shared crypto, run `npm run build` in `../sensei-crypto`, refresh the app archive with `npm run pack:app`, then reinstall the web package from `../sensei-rn/vendor/sensei-crypto-0.1.0.tgz`.
