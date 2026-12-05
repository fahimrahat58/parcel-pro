# ParcelPro — UI/UX Plan

**Project:** ParcelPro | **Client:** Bangla Express Courier Ltd.  
**Phase:** 00 — Business Analysis & System Design  
**Frontend stack:** Next.js (App Router) + TypeScript + Tailwind CSS + shadcn/ui + React Hook Form + Zod + TanStack Query + Recharts

---

## 1. UX Goals

- Make parcel tracking and booking simple for customers.
- Make branch operations fast and low-error for operators.
- Give admins visibility into operations, COD, and payments.
- Keep UI responsive, accessible, and consistent with role-based navigation.

---

## 2. Information Architecture / Navigation

### Public (Visitor)
- Home (`/`)
- Track Parcel (`/track` and `/track/[trackingId]`)
- Services / Coverage (`/services`) **[SHOULD-HAVE]**
- Login (`/login`)
- Register (`/register`)
- Contact (`/contact`) **[SHOULD-HAVE]**

### Customer (authenticated)
- Dashboard (`/dashboard`)
- My Parcels (`/dashboard/parcels`)
- Parcel Details (`/dashboard/parcels/[id]`)
- New Booking (`/dashboard/parcels/new`) **[if enabled]**
- Payments (`/dashboard/payments`)
- Profile (`/dashboard/profile`)

### Operator (authenticated, branch-scoped)
- Operator Dashboard (`/operator`)
- Branch Parcels (`/operator/parcels`)
- Parcel Detail / Actions (`/operator/parcels/[id]`)
- Create Counter Booking (`/operator/parcels/new`) **[if enabled]**
- COD Collections (`/operator/cod`)
- Profile (`/operator/profile`)

### Admin (authenticated)
- Admin Dashboard (`/admin`)
- Parcels (`/admin/parcels`)
- Users (`/admin/users`)
- Branches (`/admin/branches`)
- Payments (`/admin/payments`)
- COD / Settlements (`/admin/cod`) **[TBD]**
- Reports (`/admin/reports`)
- Audit Logs (`/admin/audit-logs`)
- Settings (`/admin/settings`) **[SHOULD-HAVE]**

---

## 3. Public Pages

### 3.1 Home
- Hero: brand message + tracking input (tracking ID) CTA.
- Service highlights (fast delivery, COD, tracking). **[Content TBD]**
- How it works (book -> receive -> deliver).
- Footer: contact, branch info, legal links.

### 3.2 Tracking Page
- Prominent tracking ID input.
- Result area: current status, timeline/events, origin/destination summary (sanitized).
- States: loading, not found, invalid ID, network error.
- Privacy: no sensitive phone/address details for public view. **[confirm]**

### 3.3 Auth Pages
- Login/register forms with RHF + Zod.
- Clear validation and server error messages.
- Suspended account message (generic but clear).

---

## 4. Customer Dashboard

### 4.1 Dashboard overview
- Cards: total parcels, in-transit, delivered, pending payments.
- Recent parcels table/list.
- Quick actions: track parcel, create booking (if enabled).

### 4.2 My Parcels
- Filterable table: status, date, payment status.
- Columns: tracking ID, receiver, destination/area, status, payment, created date.
- Row action: view details.

### 4.3 Parcel Detail
- Parcel summary (tracking, statuses, addresses, charge/COD).
- Tracking timeline (immutable events).
- Payment section: status, pay now (if eligible), retry (if allowed).
- Cancel action only when allowed.

### 4.4 New Booking (if enabled)
- Multi-section form: sender, receiver, parcel info, service/payment option.
- Server-calculated charge preview (via API) — displayed as estimate until confirmed. **[ASSUMPTION]**
- Submit -> booking confirmation + tracking ID.

### 4.5 Payments
- Payment history table: tran_id, parcel, amount, status, date.
- Payment result page for SSLCommerz return (`/payment/success|fail|cancel`) that polls backend for confirmation.

---

## 5. Operator Dashboard (Branch-Scoped)

### 5.1 Dashboard overview
- Branch name/context visible.
- Cards: parcels to receive, out for delivery, delivered today, failed attempts, COD pending.
- Quick actions: create booking, update status.

### 5.2 Branch Parcels
- Default filter: current branch.
- Filters: status, COD status, date, search by tracking/phone.
- Table actions: view, receive, dispatch, mark delivered, mark failed.

### 5.3 Parcel Action Panel
- Status transition control (only allowed next statuses shown).
- Reason/note field for failure/cancel.
- COD collection form when delivering COD parcel.
- Event timeline (read-only).

### 5.4 COD Page
- List of COD pending/collected records for branch.
- Collection confirmation modal/form.

---

## 6. Admin Dashboard

### 6.1 Overview
- Global KPI cards: total parcels, delivered, in-transit, failed, COD collected, prepaid revenue.
- Charts (Recharts): parcel volume over time, status distribution, COD/payment summaries.

### 6.2 Parcels Management
- Global parcel table with branch/status/date filters.
- Parcel detail with full event timeline and payment/COD info.

### 6.3 Users Management
- User list with role/status/branch filters.
- Create operator/admin, assign branch, suspend/activate.

### 6.4 Branches Management
- Branch list + create/edit/activate.

### 6.5 Payments
- Payment attempts list (status, tran_id, val_id, amount, parcel).
- Detail view for validation/IPN metadata (sanitized).
- Revalidate action (if supported).

### 6.6 Reports
- Date range filters.
- Charts/tables for parcels, COD, payments.
- Export buttons (should-have).

### 6.7 Audit Logs
- Filterable table: action, actor, entity, date.
- Detail drawer/modal for metadata.

---

## 7. Reusable Components

### Layout
- `AppShell` (public)
- `DashboardShell` (role-based sidebar/topbar)
- `RoleGuard` / `AuthGuard` (UX)
- `PageHeader`, `Breadcrumbs`

### Data display
- `StatusBadge` (parcel/payment/cod)
- `DataTable` (pagination/sort/filter)
- `Timeline` (parcel events)
- `StatCard`
- `EmptyState`, `ErrorState`, `LoadingSkeleton`

### Forms
- `FormInput`, `FormSelect`, `FormTextarea`, `FormDatePicker`
- `ConfirmDialog` (cancel/suspend actions)
- `StatusTransitionDialog`
- `CODCollectionForm`

### Charts (Recharts)
- `ParcelVolumeChart`
- `ParcelStatusPieChart`
- `CodSummaryChart`

---

## 8. Responsive Behavior

- **Mobile:** stacked layouts, collapsible sidebar/drawer, cards over wide tables where needed.
- **Tablet:** 2-column dashboard cards, compact tables.
- **Desktop:** sidebar + content layout, full data tables.
- Tables: horizontal scroll on small screens; key columns prioritized.
- Forms: single-column on mobile, multi-column on desktop.

---

## 9. UX States & Feedback

- Loading: skeletons/spinners for lists and detail pages.
- Empty: helpful CTA (e.g., “No parcels yet”).
- Error: retry action and readable message.
- Success: toast/inline confirmation for create/update/payment actions.
- Destructive actions (cancel/suspend): confirmation dialog with reason.

---

## 10. Accessibility

- Semantic headings and landmarks.
- Keyboard-accessible navigation/dialogs/forms.
- Visible focus states (shadcn/ui defaults preserved).
- Labels and error messages tied to inputs.
- Color not the only status indicator (badge text/icons).

---

## 11. Frontend Data/Validation Strategy

- TanStack Query for server state (queries/mutations, cache invalidation).
- React Hook Form + Zod for form UX validation.
- Backend remains source of truth; handle 400/401/403/409 errors consistently.
- Route protection in UI by role; backend enforces real security.

---

## 12. Open UI/UX Questions

1. Is customer self-service booking in MVP?
2. What branding (logo/colors/copy) should be used?
3. Bangla, English, or bilingual UI?
4. Should public tracking show receiver name/phone masked or hidden?
5. Do operators need rider assignment and proof-of-delivery capture?
6. What reports/charts are required on day one?
7. Should payment return pages be separate routes or a single status page?
