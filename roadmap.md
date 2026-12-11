# Center Grove Pantry Drive

- [x] Checklist at /center-grove/pantry-drive: household step, starter list, sections, cards, bottom bar, saved per account.
- [x] Catalog: min quantity, case size and price, extra photos; admin editor and image upload.
- [x] Review screen at /center-grove/pantry-drive/review: sections, editable quantities, Remove, "Suggested - not reviewed", totals, $50 gate.
- [x] Separate Pantry Drive cart (/center-grove/pantry-drive/cart) and header cart menu with two sections.
- [x] Stripe test-mode checkout for the drive order using the owner's Stripe account (pickup $0, automatic tax, non-taxable card processing fee line).
- [x] Order record (cg_drive_orders + cg_drive_order_items with the designee/child/team snapshot, order_type "drive", drive_quarter "2027-Q1"): built with checkout.
- [x] Confirmation page with the pickup notice and "Start another drive order": built with checkout.
- [ ] Confirmation email: waiting on the owner setting up an email domain.
- [x] "My Pantry Drive orders" on the account page (Paid, Ready for pickup, Picked up): built with the order record.
- [x] Card processing fee: exact gross-up formula verified with corrected $1.81/$3.30/$5.47 examples; full-cost coverage checked for every case (17 order tests passed).
- [ ] Average-spend figures: waiting on the owner's numbers per section/subcategory.
- [x] Receipt amounts (subtotal, card processing fee, tax, total) recorded from Stripe's own line items and shown on the confirmation page, order page and order history; verified with an Indiana test payment ($72.56 + $2.48 + $5.08 tax = $80.12, no tax on the fee).
- [x] Drive phases (cg_drives, before/open/closed in Central time) with the admin "Demo phase" switch at /center-grove/admin/drive.
- [x] Countdown strip, phase-aware home hero with "Build my list", "How the Pantry Drive works", new home order, "Notify me".
- [x] Everyday badge "+$X to [designee]", single category strip, phone header pins only the cart row.
