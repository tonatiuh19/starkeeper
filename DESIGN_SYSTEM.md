# StarKeeper design system

StarKeeper is a California smog-station console. The public site stays on the warm paper background. The staff console uses a dark brown rail and the same tokens.

## Tokens

Use only the semantic colors in `client/global.css`: `background`, `foreground`, `primary`, `star`, `card`, `muted`, `destructive`, `success`, `warning`, `border`, `input`.

The admin rail is `hsl(21 32% 16%)` with `star` as the active tab chip. Do not introduce raw Tailwind palette colors.

## Login

Full viewport height, two columns. The form column is at most 480px and is the only column below `lg`. The story column is `hidden lg:flex` and, on desktop without reduced motion, plays `public/login-bay.mp4` behind a dark gradient so the type stays readable. The sign-in code is six squares. A full paste submits on its own, and resend waits 5 minutes. While a code is sending or a sign-in is checking, the button stays disabled at full strength and a gold bar with three pips moves across it. The sign-in subject includes the code, and the message shows that same code once, on one selectable line. Sign-in and reminder emails use the same paper, brown, and star gold, with a plain-text fallback. No document horizontal scroll.

## Check-in wizard

The technician flow is a PIN gate, then vehicle, history, and photos. A manager belongs to one shop. An owner may belong to several, and the platform owner can switch among all of them. When the BAR key is missing, the history step opens the public inspection page and the technician types the results and STAR direction shown there. The PIN is a short-lived token for the employee at the tablet. Grids keep search, sort, and pages, and add a filter row for date, status, and employee. Adding a customer, history row, receipt, reminder, notice, location, or staff member opens a modal. Clicking a row opens a panel from the right. On a phone that panel covers the screen. A signed visit and an issued receipt stay locked. Shop type, ARD, and the day board live with the station, not in a separate product.

## Admin shell

Desktop: 260px left rail. Nav items are grouped with section labels (Floor, Bay, Follow-up, Insight, Setup).

Through 1194px, phones and tablets share the shell: top brand bar, bottom tab bar (Overview, Check in, Inspections, Customers, More), and a bottom sheet for the rest of the menu. A wider desktop keeps the left rail. Tab targets are at least 48px. Wide grids scroll inside `.table-scroll` or collapse to a card under `sm`.

The owner email enrolls the tablet. A PIN selects the person at the counter, and the menu follows that role. A technician email session, or a technician PIN, keeps the overview, check-in, vehicles, customers, inspections, and history. Payment and a registration notice are on the inspection panel. A technician discount stays pending until an owner or manager approves it on the receipt. Cash close stays with the owner and the manager. A viewer can see the day board and cannot close the cash. A personal sign-in keeps that person's menu, and a PIN cannot open a higher one. A viewer can look at customers, reminders, renewals, and history, and cannot add a row. Shop settings stay with the owner. A manager can close the cash and approve a discount. Switch employee is the handoff. A floor PIN hides the side menu and the live bar names that person. The owner PIN brings the full menu back. Menu opens the menu as a sheet. A save shows a busy button and covers the open panel. The bay, reports, the day board, settings, a compliance lookup, and every list show a skeleton while the data is on the way. The first paint of the console does too. A counter PIN stays in the staff panel after it is saved, and an eye button hides or shows those digits. Focusing a field with a limit opens a short card under it: 4 to 6 digits on a PIN, with six marks that fill as you type. The same card covers plate, VIN, year, phone, email, odometer, a no-sale note, a discount reason, the shop idle time, and the no-sale alert. On a phone or a narrow panel the card wraps inside the field, and its gold offset stays inside the screen. A reload cannot show them again. No-sale, fail, abort, and sign-off ask for confirmation first. A floor PIN opens the overview: cars in the shop, and for an owner the no-sales, discounts waiting, and reminders due. The owner PIN brings the full menu back. A technician email stays on the counter menu. After the shop idle time, default 5 minutes, a full-screen lock shows the shop name and the clock and asks for a PIN. A refresh or another tab keeps that lock up until a PIN is entered, and the pages underneath stay unloaded. That login cannot load shop data until a PIN. Another login for the same person stays open. It does not show a customer, plate, or VIN.

## Grids

`DataGrid` is server-paged. Search, sort, and page changes go back to the API. Empty cells render an em dash only as a table placeholder.

## Compliance copy

VinAudit title history is optional guidance on check-in. BAR stays the Smog Check record. A VinAudit report id for the same VIN is reused for 90 days so the shop is not billed twice.

The fail-rate estimator is population guidance from the BAR 2025 annual report, with an exact overall rate for every model year from 1976 through 2026. Years before 2000 use BAR-97. Years 2000 and newer use OIS. The screen also notes that full-electric vehicles, many diesels, and motorcycles may be exempt. Never present the rate as a pass/fail for a specific vehicle, and never store it in `inspections.result`.

A station result (pass, fail, or abort) is a local record. The technician can sign it off, and `inspections.is_official` stays false. Registration notices capture the DMV renewal (STAR or Smog Check, due date, amount due, plate, VIN) and schedule a reminder. They do not certify the vehicle.

## Language

Staff and login copy is in `client/locales/en/translation.json` and `es/translation.json`. Do not join sentences with an em dash.
