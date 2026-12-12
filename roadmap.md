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

# Center Grove schools

- [x] Schools and activities data, child school/grade, 80/20 school split and order snapshot.
- [x] Pages: /summer-youth-leagues, /schools, /schools/$school, /schools/$school/$activity, short school links.
- [x] Landing page brand hero, drive panel, school cards; red/white/charcoal theme; new collage.
- [x] Designate dialog tabs "Schools" and "Summer Youth Leagues".
- [x] Admin remittance page with CSV per school.
- [x] August reminder "Confirm your child's school and grade" on the family dashboard.
- [ ] August reminder by email: waiting on the owner setting up an email domain.

# Center Grove one designation

- [x] Signed-in Designate (pages, dialog, green bar) saves the account and everyday designation together.
- [x] Sign-in question when the browser and account differ; child option first in the dialog.
- [x] Checklist bar and review screen worded like the green bar.

# Center Grove Education Foundation and supporting a student

- [x] CGEF replaces the Alliance Fund everywhere; CGEF payee; school pages and dialog offer General Fund, activities and CGEF.
- [x] Child "Direct my school share to" gains "Student only - Center Grove Education Foundation".
- [x] Remittance: CGEF section (undesignated / chose it / Student-only) with its own CSV.
- [x] Guardian consent checkbox, personal support link /center-grove/s/[CODE] with copy, text and regenerate.
- [x] "Find a student": signed-in accounts only, exact full name, limited per visitor (owner's answer).
- [x] Register: "A student (I'm family or a friend)" with Find a student and family code.
- [x] "My students" quick switch, supporter name checkbox, guardian "Supporters" count and total.
- [x] Tests for the contribution rules, consent, codes and saved students.

# Center Grove thank-you and drive counter

- [x] Thank-you panel on the first choice and at the end of registration; "Now supporting ... - Undo" notice on later changes; green bar highlight; old list pop-up removed.
- [x] Pantry Drive contribution counter (server-computed, threshold, demo switch) on the home panel and the drive page; admin settings on Pantry Drive dates.

# Center Grove family codes and guardians

- [x] Family codes: batches per school, CSV, printable cards and letters with QR codes, look-up, void, replacement, counts.
- [x] School admins assigned by email; approvals and codes filtered to their school.
- [x] "Add your child" starts with the family code; claim link keeps the code through sign-in and registration; 5 failed tries per 15 minutes; parent/guardian checkbox.
- [x] "I don't have a code" keeps the roster match; "Add to private roster" admin screen.
- [x] Second guardian invite link, payout guardian and handover; verified-how recorded for audit.
- [x] Demo codes (10 per school) on Demo tools; reset un-claims them.
- [x] Dispute fix: "Unlink this claim" with a reason, child to pending and no new earnings, recheck message, one replacement code, history log.
- [ ] Reassign or release contributions held for an unlinked child: no screen yet; waiting on the owner asking for it.
- [ ] Guardian invite sent as an email from FanPact: waiting on the owner setting up an email domain (today it opens the guardian's own email app).

# Center Grove summer leagues switch and change log

- [x] School shown read-only from the family code; grade still asked.
- [x] Storefront setting "Summer youth leagues on this storefront", summer reminder date and league season dates on the admin Storefront settings page.
- [x] Summer reminder on the dashboard, "Switch for the summer" / "No thanks", "Direct [first name]'s 20% to" with league options, automatic switch back, "Do this automatically every summer" (daily job).
- [x] Orders record the share target at purchase time (league in summer, school otherwise).
- [x] Change log: full history per child for FanPact admins, school move counts for school admins, league switch counts for FanPact admins.
- [ ] Summer reminder by email: waiting on the owner setting up an email domain.

# Center Grove leagues off and code school

- [x] School from a family code can be changed by the payout guardian any time from the dashboard; logged as usual.
- [x] Switching summer leagues off moves league designations to the foundation and children's 20% to the school General Fund, logged "automatic - leagues turned off", with a one-time dashboard notice.
- [x] Leagues off: a child returns to the saved school choice (General Fund only when none); signed-out league choices become the foundation with a small notice; designation moves in the Change log with "Families" / "Children".

# Center Grove sign in to buy and choose once

- [x] Checkout (everyday and Pantry Drive) requires sign-in and returns to the cart, intact; exact message shown.
- [x] "Designation chosen" flag per account; unchosen accounts are sent to "Who are you supporting?" on sign-in and before checkout.
- [x] Family code: child becomes the designation only when not chosen yet, otherwise "Support [first name] instead of [current choice]?".
- [x] Guardian invite: an unchosen guardian gets the invited child and the thank-you panel.
- [x] Signed-out green bar reads "Sign in to choose who you support"; a signed-out pick is saved at sign-in.
