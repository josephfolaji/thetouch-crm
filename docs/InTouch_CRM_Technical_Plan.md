# TheTouch CRM — Technical Plan

> Cross-platform mobile application built with React Native + Expo, SQLite, and TypeScript.
> All features (including those behind the original app paywall) are included from day one.

---

## 1. Executive Summary

A personal CRM that helps users maintain relationships by generating daily call/contact lists based on priority levels and tags assigned to phone contacts.

**Stack:** React Native + Expo, TypeScript, SQLite (local-first), expo-contacts, expo-notifications, NativeWind.

**No backend server required for v1** — all data lives on-device. Optional cloud sync may be added in v2.

---

## 2. Feature Analysis & Scope

### 2.1 Complete Feature Map

| Feature | Screen | Paywall? | Implementation |
|---|---|---|---|
| Daily Call List (Common) | Today | No | Auto-generate based on priority schedule |
| Tag-Based Call Lists | Today | No | Filter generation by user-created tags |
| Generate Button | Today | No | Randomized selection from due contacts |
| Favourites (Heart Icon) | Today | No | Favourite flag on contacts, always accessible |
| Priority Levels (A-D + No) | Contacts | No | A=Weekly, B=Monthly, C=Quarterly, D=Semi-Annual |
| Call / Message / Email Actions | Contact Detail | No | Deep-link to native dialer, SMS, and email apps |
| Interaction Logging | Contact Detail | No | Log call/message/email/other with timestamp |
| Interaction History | Contact Detail | No | Chronological list per contact |
| Tags System | Settings | No | CRUD tags, assign multiple per contact |
| Contact Notes | Contact Detail | No | Free-text notes field per contact |
| Stats Dashboard | History | No | Counts for calls, messages, emails, other |
| Streak Counter | History | No | Consecutive days with at least one logged interaction |
| Contact Search | Contacts | No | Search by name across synced contacts |
| Priority Frequency Config | Settings | No | Customise A/B/C/D intervals |
| **Special Dates** | Contact Detail | **Paid** | Birthday, anniversary, custom dates per contact |
| **Special Date Reminders** | Settings | **Paid** | Push notification on special dates |
| Daily Reminder | Settings | No | Scheduled daily push notification |
| Contact Import from Device | Contacts | No | Read device contacts via expo-contacts |

### 2.2 Out of Scope for v1

- Cloud sync / multi-device sync
- User accounts or authentication
- Social media integration or automatic interaction detection
- Contact photo management (use initials avatar)
- Export / import data (can be added in v2)

---

## 3. Tech Stack

### 3.1 Core Framework

| Layer | Technology | Rationale |
|---|---|---|
| Framework | React Native + Expo SDK 54 | Single codebase for iOS/Android. EAS Build handles app store builds. |
| Language | TypeScript | Type safety prevents runtime errors. Excellent IDE support. |
| Navigation | Expo Router (file-based) | Maps cleanly to 4-tab layout. Supports deep linking. |
| Database | expo-sqlite (SQLite 3) | Local-first, zero-latency. No server dependency. |
| State | React Context + useReducer | Simple enough that Redux/Zustand are overkill. |
| Contacts | expo-contacts | Native iOS/Android contact access. Read-only. |
| Notifications | expo-notifications | Local scheduled notifications. Works offline. |
| Linking | expo-linking | Deep links to native Phone, Messages, Mail apps. |
| Styling | NativeWind (Tailwind) | Utility-first styling matching dark theme. |
| Testing | Jest + RN Testing Library | Unit + integration tests. |

### 3.2 Why Not Alternatives

- **Flutter** — Smaller ecosystem, less mature contact/notification plugins.
- **Native Swift + Kotlin** — Double codebase, double maintenance. Overkill.
- **PWA** — iOS push notifications unreliable. No reliable contact access.
- **Ionic / Capacitor** — WebView feels sluggish on lists.

---

## 4. Data Model

The entire data model lives in a local SQLite database. Schema is relational and normalised.

### 4.1 contacts (Core Table)

Stores CRM-specific data per synced contact. Does NOT duplicate the device contact store — references it via `device_contact_id`.

| Column | Type | Nullable | Description |
|---|---|---|---|
| id | INTEGER PK | No | Auto-increment primary key |
| device_contact_id | TEXT UNIQUE | No | Native contact ID from expo-contacts |
| display_name | TEXT | No | Cached display name (First + Last) |
| phone_number | TEXT | Yes | Primary phone (cached for quick-dial) |
| email | TEXT | Yes | Primary email (cached) |
| priority | TEXT DEFAULT 'none' | No | 'A', 'B', 'C', 'D', or 'none' |
| is_favourite | INTEGER DEFAULT 0 | No | Boolean flag (0/1) |
| note | TEXT | Yes | Free-text note |
| last_contacted_at | TEXT (ISO 8601) | Yes | Most recent interaction timestamp |
| created_at | TEXT (ISO 8601) | No | When imported into CRM |
| updated_at | TEXT (ISO 8601) | No | Last modification timestamp |

> **Key Decision:** Cache display_name, phone_number, and email rather than querying expo-contacts every time. SQLite queries are instant; contact API calls are slow for large books. Trade-off: need a sync mechanism (see Section 6).

### 4.2 tags

| Column | Type | Nullable | Description |
|---|---|---|---|
| id | INTEGER PK | No | Auto-increment |
| name | TEXT UNIQUE | No | e.g. 'Family', 'Work', 'Clients' |
| color | TEXT | Yes | Hex color code |
| created_at | TEXT | No | Creation timestamp |

### 4.3 contact_tags (Junction Table)

Many-to-many relationship between contacts and tags.

| Column | Type | Description |
|---|---|---|
| id | INTEGER PK | Auto-increment |
| contact_id | INTEGER FK | References contacts.id (CASCADE DELETE) |
| tag_id | INTEGER FK | References tags.id (CASCADE DELETE) |

Unique constraint on (contact_id, tag_id) prevents duplicates.

### 4.4 interactions

| Column | Type | Nullable | Description |
|---|---|---|---|
| id | INTEGER PK | No | Auto-increment |
| contact_id | INTEGER FK | No | References contacts.id (CASCADE DELETE) |
| type | TEXT | No | 'call', 'message', 'email', or 'other' |
| note | TEXT | Yes | Optional note |
| created_at | TEXT | No | When the interaction occurred |

### 4.5 special_dates

| Column | Type | Nullable | Description |
|---|---|---|---|
| id | INTEGER PK | No | Auto-increment |
| contact_id | INTEGER FK | No | References contacts.id (CASCADE DELETE) |
| label | TEXT | No | 'Birthday', 'Anniversary', 'Graduation', etc. |
| month | INTEGER | No | 1-12 |
| day | INTEGER | No | 1-31 |
| year | INTEGER | Yes | Optional |
| notify | INTEGER DEFAULT 1 | No | Whether to send push notification |
| notification_id | TEXT | Yes | expo-notifications identifier for cancellation |

### 4.6 settings (Key-Value Store)

| Column | Type | Description |
|---|---|---|
| key | TEXT PK | Setting identifier |
| value | TEXT | JSON-encoded value |

**Default settings values:**
- `freq_A`: 7 (days — Weekly)
- `freq_B`: 30 (days — Monthly)
- `freq_C`: 90 (days — Quarterly)
- `freq_D`: 180 (days — Semi-Annually)
- `daily_reminder_time`: "09:00"
- `daily_reminder_enabled`: false
- `special_date_reminder_days_before`: 0
- `max_daily_contacts`: 5
- `last_sync_at`: null

### 4.7 Entity Relationships

- `contacts` 1—∞ `interactions`
- `contacts` ∞—∞ `tags` (via `contact_tags` junction)
- `contacts` 1—∞ `special_dates`
- `settings` is independent

### 4.8 Indexes for Performance

Critical for call list generation:

- `idx_contacts_priority` — `contacts(priority)`
- `idx_contacts_last_contacted` — `contacts(last_contacted_at)`
- `idx_contacts_device_id` — `contacts(device_contact_id)`
- `idx_interactions_contact` — `interactions(contact_id, created_at)`
- `idx_contact_tags_lookup` — `contact_tags(contact_id)` and `contact_tags(tag_id)`
- `idx_special_dates_upcoming` — `special_dates(month, day)`

---

## 5. System Architecture

Clean layered architecture with strict separation:

**Presentation Layer (UI)** — React Native components organised by screen. Each tab is a top-level route in Expo Router. Components are pure functional with hooks.

**Hook Layer (Business Logic)** — Custom React hooks encapsulate all business logic. Examples: `useCallListGenerator`, `useContactSync`, `useInteractionLogger`, `useStreakCalculator`. These hooks call the data layer and return ready-to-render state.

**Data Layer (Repository)** — Plain TypeScript modules wrapping SQLite operations. Each entity has a repository: `ContactRepository`, `TagRepository`, `InteractionRepository`, `SpecialDateRepository`, `SettingsRepository`. All database access goes through these — no raw SQL in components.

**Database Layer** — expo-sqlite provides synchronous, on-device SQLite access. Migrations are versioned and run on app startup.

**Native Bridge Layer** — expo-contacts for device contact access, expo-notifications for local push, expo-linking for phone/sms/email deep links. Only called from the Hook Layer.

---

## 6. Contact Sync Strategy

The most architecturally sensitive part of the app. The device contact store is the source of truth for contact information; SQLite is the source of truth for CRM data (priority, tags, interactions, notes).

### 6.1 Initial Import Flow

1. User opens the Contacts tab for the first time.
2. App requests permission via `Contacts.requestPermissionsAsync()`.
3. If granted, fetch all contacts with `Contacts.getContactsAsync()` requesting only id, name, phoneNumbers, and emails fields.
4. For each device contact, INSERT OR IGNORE into our contacts table with device_contact_id, display_name, primary phone, and primary email. Priority defaults to 'none'.
5. Store current timestamp in `settings.last_sync_at`.

### 6.2 Incremental Sync (On App Resume)

Every time the app comes to the foreground (via AppState listener), run a lightweight sync:

1. Fetch all device contacts (id + name + phone + email only).
2. Compare against cached contacts. For each device contact:
   - If `device_contact_id` exists in DB but name/phone/email changed → UPDATE cached fields.
   - If `device_contact_id` does NOT exist in DB → it's new. INSERT with priority 'none'.
3. For contacts in our DB whose `device_contact_id` no longer exists on the device:
   - Do NOT auto-delete. Mark as orphaned. The user may have deleted the contact but we still have interaction history.

### 🚨 CRITICAL ISSUE: Contact ID Stability

On iOS, the contact identifier can change if the user restores from a backup or switches iCloud accounts. On Android, the contact `_ID` can change if the contacts database is rebuilt. **`device_contact_id` is NOT guaranteed stable across device migrations.**

**Mitigation:** Store a hash of `(display_name + primary_phone)` as a secondary lookup key. During sync, if a `device_contact_id` is not found, attempt fuzzy matching by name+phone before marking as orphaned.

### ⚠️ Performance Warning: Large Contact Books

Users with 2,000+ contacts will experience slow initial imports.

**Mitigation:** Run import in a background task, show progress indicator, batch INSERT operations in transactions of 100 contacts at a time. SQLite transactions are fast (thousands of inserts per second) but expo-contacts API itself can take 2-5 seconds for large books.

---

## 7. Notification & Reminder System

All notifications are local — no push server, no cloud infrastructure. expo-notifications handles scheduling with the OS notification center directly.

### 7.1 Daily Reminder

Single repeating notification scheduled at user's configured time (default 9:00 AM):

1. User enables daily reminder in Settings and picks a time.
2. App calls `Notifications.scheduleNotificationAsync()` with daily trigger.
3. Notification body: "You have X contacts to reach out to today!"
4. Tapping deep-links to the Today tab via Expo Router.

### 🚨 ISSUE: Notification Count Accuracy

Local notifications are scheduled in advance — we can't dynamically compute the count at fire time.

**Options:**
- (A) Generic message without a count (simplest, recommended for v1)
- (B) Reschedule notification every time the app opens with updated count

**Recommendation: Option A for v1.**

### 7.2 Special Date Reminders

Individual notifications for each special date (birthdays, anniversaries):

1. When special date is created/edited, schedule yearly repeating notification for that month/day.
2. Notification body: "Today is [Contact Name]'s [Label]! Time to reach out."
3. Store notification identifier in `notification_ids` column on `special_dates` so we can cancel/reschedule.
4. When special date is deleted, cancel associated notification by identifier.

### ⚠️ iOS Notification Limit

iOS limits apps to **64 scheduled local notifications** at any time. Many contacts with special dates could exceed this.

**Mitigation:** Prioritise upcoming dates (next 60 days), reschedule the window each time the app opens. Track which dates have notifications scheduled.

### 7.3 Permission Handling

Both iOS and Android require notification permission:

1. On first attempt to enable any reminder, call `Notifications.requestPermissionsAsync()`.
2. If denied, show in-app message explaining why notifications are needed, with button to open system settings via `Linking.openSettings()`.
3. **Never block app functionality behind notification permission** — everything else works without it.

---

## 8. Call List Generation Algorithm

The core intelligence of the app. The "Generate" button on the Today screen produces a list of contacts the user should reach out to.

### 8.1 Common Mode (No Tag Filter)

1. Query all contacts where `priority != 'none'`.
2. For each contact, calculate `days_since_last_contact = today - last_contacted_at` (or infinity if never contacted).
3. Look up frequency interval for their priority from settings (e.g. A=7 days, B=30 days).
4. Filter to contacts where `days_since_last_contact >= frequency_interval`. These are the "due" contacts.
5. Sort by `days_overdue` descending — most overdue surface first.
6. Take top N (configurable via `max_daily_contacts`, default 5).
7. If fewer than N are due, pad with next-soonest-due contacts.

### 8.2 Tag-Based Mode

Identical algorithm, but Step 1 adds a JOIN through `contact_tags` to filter by selected tag(s).

### 8.3 SQL Query (Common Mode)

```sql
SELECT c.*,
  CAST(julianday('now') - julianday(c.last_contacted_at)
    AS INTEGER) as days_since,
  CASE c.priority
    WHEN 'A' THEN :freq_a
    WHEN 'B' THEN :freq_b
    WHEN 'C' THEN :freq_c
    WHEN 'D' THEN :freq_d
  END as frequency_days
FROM contacts c
WHERE c.priority != 'none'
  AND (c.last_contacted_at IS NULL
    OR days_since >= frequency_days)
ORDER BY days_since DESC NULLS FIRST
LIMIT :max_daily;
```

### ⚠️ SQLite Dialect Note

`NULLS FIRST` may not be available in older SQLite versions on some Android devices.

**Fallback:** Use `COALESCE(last_contacted_at, '1970-01-01')` to ensure never-contacted contacts sort first.

---

## 9. Development Phases & Timeline

Estimated total: **8–12 weeks** for an intermediate developer working part-time.

### Phase 1: Foundation (Weeks 1–2) ✅ COMPLETE

- Initialise Expo project with TypeScript template
- Set up Expo Router with 4-tab navigation
- Implement SQLite database with migration system
- Create all repository modules
- Build Settings screen with frequency configuration
- Implement dark theme with NativeWind

**Deliverable:** App skeleton with working navigation, database, and settings.

### Phase 2: Contact Import & Management (Weeks 3–4)

- Request and handle contact permissions
- Build initial contact import from device
- Build Contacts tab with search and alphabetical list
- Build Contact Detail screen with priority selector
- Implement Call/Message/Email action buttons via expo-linking
- Build incremental sync on app resume
- Handle orphaned contacts gracefully

**Deliverable:** Full contact management with device sync.

### Phase 3: Tags & Interaction Logging (Weeks 5–6)

- Build tag CRUD in Settings
- Build tag assignment UI on Contact Detail
- Implement interaction logging (Add Interaction button)
- Build View Interactions history per contact
- Auto-update `last_contacted_at` when interaction is logged
- Build notes field on Contact Detail

**Deliverable:** Complete contact enrichment — tags, interactions, notes.

### Phase 4: Call List Generation (Weeks 7–8)

- Implement generation algorithm (Section 8)
- Build Today screen with Common and Tag-Based tabs
- Build Generate button with loading animation
- Display generated call list with quick-action buttons
- Build favourites system (heart icon)
- Wire "mark as contacted" flow

**Deliverable:** Core CRM loop functional — generate, contact, log, repeat.

### Phase 5: History, Stats & Reminders (Weeks 9–10)

- Build History screen with stats cards
- Implement streak calculator
- Build special dates CRUD on Contact Detail
- Implement daily reminder notifications
- Implement special date reminder notifications
- Handle notification permissions and settings

**Deliverable:** Complete app with all features including paid features.

### Phase 6: Polish & Ship (Weeks 11–12)

- UI polish — animations, transitions, empty states
- Performance testing with 1,000+ contacts
- Edge case testing
- App icons and splash screen
- EAS Build setup for iOS and Android
- App Store and Play Store submission

**Deliverable:** Published app on both stores.

---

## 10. Risk Register

| # | Risk | Severity | Mitigation |
|---|---|---|---|
| 1 | Contact ID instability across device restores | **HIGH** | Implement secondary matching by name+phone hash. Store fingerprint column. Allow manual re-linking. |
| 2 | iOS 64 notification limit | **HIGH** | Maintain rolling notification window (next 60 days). Reschedule on app open. Prioritise Priority A contacts. |
| 3 | expo-contacts permission denied | **HIGH** | Show clear onboarding before requesting. If denied, persistent banner with button to system settings. |
| 4 | Large contact book performance (2,000+) | MEDIUM | Batch imports in transactions. Show progress UI. Run sync off main thread. Index query columns. |
| 5 | Android contact permission model changes | MEDIUM | Android 14+ may grant partial access. Always handle fewer-than-expected results. |
| 6 | SQLite data loss on app uninstall | MEDIUM | Local-only data deleted on uninstall. Warn users in v1. Add cloud backup in v2. |
| 7 | expo-sqlite API changes | LOW | Pin Expo SDK version. Repository pattern isolates DB code. |
| 8 | Notification delivery reliability | LOW | Android OEMs aggressively kill background processes. Document workarounds in in-app FAQ. |
| 9 | Time zone issues with special dates | LOW | Store all dates as UTC. Convert to local only at display/scheduling. |
| 10 | Streak breaks due to timezone travel | LOW | Calculate streaks based on local calendar days, not 24-hour windows. |

---

## 11. Testing Strategy

### 11.1 Unit Tests (Jest)

- Call list generation algorithm with various contact distributions and edge cases
- Streak calculator (consecutive days, breaks, timezone handling)
- Contact sync diff logic (new, updated, orphaned)
- Frequency calculation (is contact due based on `last_contacted_at` and priority)
- Settings repository (read/write, defaults, type coercion)

### 11.2 Integration Tests

- Full database lifecycle: create tables → seed data → query → verify
- Contact import pipeline: mock expo-contacts → run import → verify DB state
- Interaction logging → verify `last_contacted_at` updated → verify contact drops off call list
- Tag creation → assignment → tag-based list generation

### 11.3 Manual Testing Checklist

- Fresh install with 0, 50, 500, 2,000 contacts
- Permission denied → re-grant flow
- Generate call list with no due contacts (empty state)
- Generate call list with all contacts due (overflow)
- Notification delivery on iOS and Android after force-close
- App update preserves all data (SQLite migration test)
- Device contact deleted mid-use (orphan handling)

---

## 12. Deployment & Distribution

### 12.1 Build Pipeline (EAS)

- `eas build --platform ios` — Creates IPA for App Store. Requires Apple Developer ($99/year).
- `eas build --platform android` — Creates AAB for Play Store. Requires Google Play Developer ($25 one-time).
- `eas submit` — Automates upload to both stores.
- `eas update` — Over-the-air JS updates without store resubmission.

### 12.2 Store Requirements

**Apple App Store:** Privacy nutrition labels required. Must declare Contacts (Linked to You, Used for App Functionality). Privacy policy URL required even for free apps. Expect 1–2 rejection cycles on first submission. Be explicit in review notes about WHY contacts are needed.

**Google Play:** Data safety form required. Declare Contacts (collected, not shared, used for app functionality, required). Since data stays on-device, state no data is transferred off-device. Privacy policy URL required.

### 12.3 Ongoing Maintenance

- Expo SDK updates ~every 3 months. Stay within 1 version of latest.
- Test on iOS/Android beta OS releases each summer.
- Monitor crash reports via Expo error reporting or Sentry.
- Plan SQLite schema migrations as features are added.

---

*End of Technical Plan*
