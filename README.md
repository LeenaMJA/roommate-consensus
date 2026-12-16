# Roommate Consensus

A public apartment shortlist with private households. Visitors land on **Maple House**, a hands-on fictional demo. With Supabase configured, **Sign up** creates an independent account. A member can belong to several households and switch between them through the household name.

The app uses Next.js App Router, React, TypeScript, Supabase Auth and PostgreSQL. It runs as a Node application. No existing rental account, contacts, scraped data, payments, email invitations or landlord integrations are used.

## Run the demo

Use Node.js 22.12+ and npm. The development and browser checks used Node 24. From this directory run

```sh
npm ci
npm run dev -- --hostname 127.0.0.1
```

Open [the local app](http://127.0.0.1:3000). No keys or database are required. Leave `.env.local` absent for this mode. If you set `APP_ORIGIN`, open that exact address instead.

### 60-second demo

1. **0–15 seconds** — Select **Maple House → Create household**. Enter **Seabreeze**, display name **Clover**, location **Stockport** and currency **GBP**. Create the household.
2. **15–25 seconds** — Choose **Invite → Create demo invite**. Enter **Fern** and select **Simulate joining**. You remain the owner. No link leaves this browser.
3. **25–40 seconds** — Choose **Add listing → Use example → Save listing** twice. The two examples are **Juniper Flat** and **Birch Loft**. Their links use reserved fictional domains.
4. **40–50 seconds** — Check **Compare** on both cards and choose **Compare now**. Compare total rent, individual room prices, beds, baths, furnishing and commute. The default verdict is **Shared facts only**.
5. **50–60 seconds** — Open **Preferences**, enter a fictional cap of **1200**, check **Opt into group fit** and save. The demo simulates the other member’s consent. Birch Loft shows **Group match** and Juniper Flat shows **Needs discussion**. Neither verdict explains anyone’s preferences.

For a quick look at missing data, return to **Maple House**, opt in there with the same fictional cap and inspect **Willow Place**. Try the heart to vote, the comment bubble to discuss a home, or **Filters** to narrow the list. **Demo → Reset demo** restores the original household and removes this browser’s changes.

### Search by address or university

1. On **Maple House**, type **UofT** or **27 King's College Circle** in **Address or university**. Check the city and pick **University of Toronto – St. George Campus**. You can use **Up** and **Down** to review choices, **Enter** to choose and **Escape** to cancel an edit.
2. The map opens with **Radius** focused. The initial **3 km** circle includes **Linden House** and **Sage Studios**. Press **Right** twice for **4 km** to include **Canvas Lofts**. Choose **Nearest first**, open a price pin, or use **Show 3 listings** and compare two cards to see distances side by side.
3. For another place, type its name or street address with the city. The new center keeps your chosen distance. The slider runs from 0.5 to 20 km in 0.5 km steps. Remove the filter chip or use **Reset area and radius** to clear it.

**Local suggestions** come from a [small catalog of Canadian campuses and public landmarks](lib/campuses.ts). No network lookup happens while you type. For other locations, enter at least three characters and choose **Search online**. Check the address before choosing a result. Online coverage varies and a university may have several campuses, buildings or entrances. A result can represent a whole street. Adjust the center manually when needed.

**Online search privacy** — Only the explicit button sends your query to the [Photon](https://github.com/komoot/photon) provider. Your browser sends the text and result limit directly to that provider, which sees your IP and the site origin and may log searches. No credentials, referrer, household details, listing data or private preferences are attached. Avoid entering personal information. Search centers and radii stay in page memory. Reloading clears them.

### Other map controls

- Choose **Map & radius** (**Map** on narrow screens) to use a neighborhood, the city center when recognized, or a dropped pin. With the map focused, use the arrow keys to pan and **Enter** to set the center. Use **Shift** with the arrows for larger steps. Dragging and zooming only change the view. **Escape** closes the map panel and keeps the filter.
- For neighborhood and manual map searches the slider also has a zero position for the exact neighborhood or all areas. A neighborhood radius uses the average position of its pinned listings as its center and includes nearby homes across neighborhood boundaries.
- Under **Add listing → Add map pin**, search for a place, tap the map or enter coordinates. A pin is optional. Saving shares the coordinates with the household. The app discards the lookup text. Choose a nearby public landmark to avoid sharing an exact location. Unpinned listings remain searchable by neighborhood and are excluded from radius searches. Saved listings currently have no edit screen.
- Distances use [great-circle calculations](lib/geo.ts) with full precision for inclusion and rounding for display. The radius circle is a local approximation on a Web Mercator map, which is limited to about 85 degrees latitude. Pins are entered by members. Travel times remain separate.

**Street map privacy** — Maps never request device location and do not read private preferences or affect the group verdict. The default map uses a bundled Toronto basemap and a pin grid elsewhere. **Online street map → Load streets** opts into requesting visible tiles for that open map from OpenStreetMap. The provider receives your IP address, the site origin and the approximate area visible on screen. The application sends no listing records, precise pin fields, search text, account details or preference data to the provider. Turn the layer off or close the map to end requests. If loading fails, the local view remains usable.

### Keyboard and small screens

- Press **Tab** at the top for **Skip to main content**. Search by name or neighborhood. Remove one filter at a time, or use **Clear all**. Your comparison stays selected across filters.
- Use **Space** on a Compare checkbox. After choosing two or three homes, press **Tab** from a checked box for **Open comparison**, then **Enter**. You can also use **Compare now**. Remove a selected name to free a slot.
- With three homes on a narrow screen, use the previous and next buttons, swipe the table, or focus the comparison region and press **Left** or **Right**. Row labels stay visible.
- Open the comment button to focus the composer directly. **Escape** closes an idle dialog and returns to its opener. Invalid listing fields have individual descriptions. If a write succeeds but the board refresh fails, **Retry refresh** only rereads the board.

## Enable accounts and permanent households

Use a new, isolated Supabase project. A disposable [local Supabase stack](https://supabase.com/docs/guides/local-development/cli/getting-started) is suitable for development with the CLI and a container runtime. If using that path, initialize with `supabase init` from this directory, configure the Auth URLs, run `supabase start` and use `supabase status` for the local URLs, key and mail catcher. For a hosted test project, configure Auth in its dashboard. Keep real mail disabled during tests.

### Migration

As the trusted project database owner, apply [the initial migration](supabase/migrations/20261215000100_households.sql), then [the listing pin migration](supabase/migrations/20261215000200_listing_points.sql), each **once**. On a database that already has the initial schema, apply only the second migration. It adds a nullable coordinate pair with range checks and replaces the board projection and RPC in place. Existing rows retain their original JSON shape.

The initial schema relies on Supabase’s built-in `auth.users`, `auth.uid()`, `anon` and `authenticated`. The local CLI applies files in `supabase/migrations` when it initializes an empty database. For a fresh project without the CLI, run both complete SQL files in the SQL editor. Check the migration history first to avoid reapplying it. Apply future migrations in filename order.

Keep the public schema available to the Data API for the authenticated `public.household_api` function. Keep `household_private` out of exposed schemas. No seed SQL is needed. [Fictional listings](lib/seed.ts) exist only in the temporary demo. The test fixture in `tests/db-fixture.mjs` creates mock roles and identities only in an in-memory PostgreSQL instance. Never run that fixture against a Supabase project.

### Environment and authentication

Copy `.env.example` to `.env.local` and set these server-only variables. Restart Next.js after changes.

| Variable | Example or source |
| --- | --- |
| `APP_ORIGIN` | Exact scheme, host and port, e.g. `http://localhost:3000`. Use HTTPS for a public site. |
| `SUPABASE_URL` | Project API URL, e.g. `http://127.0.0.1:54321` for a default local stack. |
| `SUPABASE_PUBLISHABLE_KEY` | The project’s [publishable key](https://supabase.com/docs/guides/getting-started/api-keys) or legacy anon key. Secret and service-role keys are rejected. |

The separate optional public build variable `NEXT_PUBLIC_PHOTON_ORIGIN` defaults to `https://photon.komoot.io`. Set it to `off` for local suggestions only, or to a bare HTTPS origin serving a Photon-compatible `/api/` with CORS enabled for your site. Never include a key or credentials. Rebuild so the browser and Content Security Policy use the same value. This setting is independent of the optional street map.

Set the Supabase Auth site URL to the same origin and [allow the exact redirect](https://supabase.com/docs/guides/auth/redirect-urls) `http://localhost:3000/auth/callback` for the example above. If using the CLI, use `auth.site_url` and `auth.additional_redirect_urls` in its config. Enable email/password signups. For confirmation use the standard Supabase confirmation link that returns a [PKCE code](https://supabase.com/docs/guides/auth/sessions/pkce-flow) to the callback. Open it in the browser that started signup. With local confirmation enabled, use the development mail catcher.

**Joining** — Owners create a link in **Invite** and can revoke it there. The link is displayed once. The recipient opens it, signs in or signs up, chooses a display name and confirms joining. If email confirmation opens another tab, return to the original tab and use **Continue after confirming**. The original invite can also be reopened after login. **Account → Join with a link** accepts a pasted link. The site sends no roommate emails or messages.

## How it works

| Area | Responsibility |
| --- | --- |
| [App and components](app/workspace.tsx) | Public entry, onboarding, household switcher, forms, grid/list, [map view](components/area-panel.tsx), search, filters, favorites and comparison of two or three homes. **Refresh** reads changes from other members. |
| [Auth routes](app/api/auth/route.ts) | Server-side Supabase client, HttpOnly SameSite cookies, secure cookies on HTTPS, confirmation callback and local sign-out. No admin key. |
| [Household service](lib/server/household.ts) | Verifies the caller with Supabase Auth, checks membership, owner actions and nested IDs, then forwards the user’s own JWT. Responses are explicitly allowlisted. |
| [HTTP and validation](lib/server/http.ts) | Same-origin JSON POST, 32 KiB body limit, strict [command schemas](lib/validation.ts), static errors and private no-store responses. No request-body or preference logging. |
| [PostgreSQL](supabase/migrations/20261215000100_households.sql) | Households, memberships, invitations, listings, preferences, favorites and comments. Composite foreign keys keep the listing and author in the same household. All seven private tables use default-deny RLS with direct grants revoked. |
| [Demo server](lib/demo-server.ts) | Separate in-memory store selected by a random HttpOnly cookie. The fictional profiles and [demo fit calculation](lib/demo-fit.ts) stay on the server. |

The single authenticated SQL entry point is a security-definer function with an empty search path and explicit object references. It derives identity from `auth.uid()` and repeats authorization and validation independently of Next.js. The function owner can access the tables, so the RPC checks are essential. Direct anonymous and authenticated table access is denied, including to preference rows. Owners get invite controls but no extra access to members’ requirements.

Owner-generated invitations use 32 random bytes and expire after 168 hours. A link carries the secret in a URL fragment. The app removes it from the address bar, temporarily stores it in tab session storage across sign-in, and redeems it in a POST body. Only the SHA-256 digest is stored in PostgreSQL. A row lock serializes redemption and revocation. An existing member does not consume a valid invite. Until used, revoked or expired, a forwarded link lets any signed-in recipient join. Share it privately.

### Privacy and group fit

- **Shared** — Members see the links, optional listing pins, prices, room costs, submitted commute estimates, names, comments and who voted with a heart. A single heart puts a listing in shared favorites. Comments are visible to the entire household.
- **Private** — Each member writes a rent cap in the household currency, minimum beds and baths, furnished requirement and optional maximum commute. Values travel in the save request. They are excluded from API responses, including the author’s own response. The UI shows only the viewer’s saved and consent flags. Replace the full form to change values, or delete preferences to withdraw. Private entries are stored in Postgres and remain accessible to trusted database administrators.
- **Off by default** — At least two members and unanimous, explicit consent are required, regardless of group size. Missing or opted-out preferences give the same shared-facts view. A membership change resets consent. An existing page is a snapshot until refreshed.
- **Missing information** — When enabled, a different currency, an unknown bed, bath, furnishing or commute field, a missing or partial room split, or fewer beds than room prices prevents a match. Room prices must sum to total rent with one price per household member.
- **Group match** — The server sorts room costs and rent caps independently, then checks each paired price against its cap. This tests whether some assignment could fit everyone. All must-haves must also pass. Any failure returns **Needs discussion**. No assignment, failed-person count, budget range, identity or reason is returned.

**Residual inference risk.** Repeated comparisons with slightly different prices or amenities can reveal information about someone’s limits, particularly in a two-person household. A member can also infer information from their own requirements and an aggregate result. Opting in accepts this risk. Leave group fit off to compare only shared facts. Never post private requirements in comments or listing fields.

### Tradeoffs

- Listing facts are entered manually. External links are opened by the visitor. The server does no scraping, geocoding, currency conversion or commute calculation. The single commute estimate belongs to the submitter and may be a poor proxy for others. Sorting rent groups currencies first. Monetary values allow up to two decimal places.
- Location and default currency are selected at creation. Each listing can use its own currency. There is no household renaming, listing editing, member removal or owner transfer UI. Deleting an Auth owner cascades the owned household. Deleting another account removes that member’s related rows.
- Boards are loaded as a single snapshot. Changes refresh after a write or manual refresh. Large households would need pagination. The short-lived demo allows 64 sessions per process, eight households per session, and 30 listings, comments and invitations per household. Sessions expire after two idle hours and can end earlier after eviction or restart. Demo opt-in with two or more people keeps the test entries in server memory until withdrawal, simulated joining, reset or expiry. There is no demo-to-account import.

## Verification

```sh
npm run typecheck
npm test
npm run build
npm run test:ui
npm run test:smoke
npm audit
```

- `npm test` runs both migrations in PGlite with stubbed Supabase identity primitives. It covers permissions, raw table grants and RLS, private values, invite lifetime, invalid calls, fit, the service boundary, demo isolation, area filtering, distance boundaries, projection, local address and campus matching, provider configuration and mocked Photon response validation.
- `npm run test:ui` starts the production build on loopback port **3737** with account configuration disabled. Map tests intercept online tiles and address searches. They exercise keyboard controls, simulated touch, query privacy, cancellation, failures, empty results and pin submission. Use the same provider setting as the build. With online lookup disabled the two online browser cases skip. Install Chromium once via `npx playwright install chromium` or use an installed Chrome with `PLAYWRIGHT_CHANNEL=chrome npm run test:ui`.
- `npm run test:smoke` starts Next dev on **3636** and a loopback Supabase HTTP simulation backed by the SQL migrations. Stop any other Next dev process in this checkout first. For two separate browser sessions, use `PLAYWRIGHT_CHANNEL=chrome SMOKE_BROWSER=1 npm run test:smoke`. This uses invented accounts and a simulated confirmation. No live credentials are used.
- For a local production preview use `npm run build` then `npm start -- --hostname 127.0.0.1`. Test results against local fixtures do not establish that a hosted project’s grants, provider settings, refresh flow or mail delivery are correct.

## Public-launch checklist

- [ ] Use a dedicated project, reviewed migrations, HTTPS, exact origin and redirect allowlists, email confirmation, an approved mail provider, and tested recovery and session expiry.
- [ ] Check exposed schemas and effective grants in the actual project. Test with unrelated accounts, authenticated direct RPC calls, revoked and expired invites, simultaneous joins and concurrent revocation.
- [ ] Rate-limit authentication, invite generation and redemption, writes and aggregate comparisons, including the direct Data API. Add abuse controls and storage limits before opening signups.
- [ ] Disable request body capture, SQL bind-parameter logging, debug traces and analytics that could record preferences, session cookies, callbacks or invitations. Verify redaction at the proxy, hosting, database and monitoring layers. Audit privileged access.
- [ ] Decide the retention, backup, deletion and owner-transfer policy. Test restore and account deletion in a disposable project. Explain consent and inference to users.
- [ ] Replace the demo’s process memory with an isolated expiring store or route sessions consistently if using multiple replicas. Recheck browser accessibility, mobile flows, dependency advisories and security headers.
- [ ] Configure an appropriate Photon host or disable online lookup. The [public demo server](https://github.com/komoot/photon#demo-server) is only for occasional use. Verify usage limits, CORS, logging, retention, attribution and privacy disclosures before launch.
- [ ] Verify keyboard, touch, screen reader and map contrast on target devices. Review [OpenStreetMap tile usage](https://operations.osmfoundation.org/policies/tiles/), attribution, privacy disclosure and expected traffic. Arrange suitable tile hosting for production load and test the offline fallback.

### Assets

The [offline basemap](public/toronto.svg) uses simplified road, green space and water geometry. Contains information licensed under the [Open Government Licence – Toronto](https://www.toronto.ca/city-government/data-research-maps/open-data/open-data-licence/). See [source datasets and credits](public/toronto.txt). Online place results and the optional online street layer are © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

The [local city lookup](lib/places.json) uses normalized place names, country codes, region names and approximate map points from [Natural Earth populated places](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-populated-places/) at 1:10m, version 5.1.2, plus an approximate [Stockport](https://www.data.gov.uk/dataset/4bd026dd-c257-40b6-a766-0bac8e8fded7/town-centre-area1) demo center. City coverage is partial. The catalog loads on demand from this app.

The neighborhood illustration is original generated artwork. The eight local [Unsplash](https://unsplash.com/license) interior photos are for the fictional examples only. Sources are [Linden](https://images.unsplash.com/photo-1600210492486-724fe5c67fb0), [Canvas](https://images.unsplash.com/photo-1536376072261-38c75010e6c9), [Cedar](https://images.unsplash.com/photo-1600210492493-0946911123ea), [Willow](https://images.unsplash.com/photo-1560185007-cde436f6a4d0), [Sage](https://images.unsplash.com/photo-1502672260266-1c1ef2d93688), [Parkview](https://images.unsplash.com/photo-1600607687939-ce8a6c25118c), [Birch](https://images.unsplash.com/photo-1493809842364-78817add7ffb) and [Juniper](https://images.unsplash.com/photo-1522708323590-d24dbb6b0267). Fonts and icons are bundled locally.
