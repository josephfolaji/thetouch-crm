# Common Errors & How to Fix Them

A reference guide for mistakes you WILL encounter during development.
Keep this open in a tab while coding.

---

## Database Errors

### "no such table: contacts"
**What happened:** You're calling a repository before `initDatabase()` has run.
**Fix:** Check that `initDatabase()` is called in `app/_layout.tsx` BEFORE
any screen renders. If using a custom hook that calls a repo, make sure the
hook is only called inside a component that's mounted after `_layout.tsx` runs.

---

### "no such column: <name>"
**What happened:** You added a column to a `CREATE TABLE` block, but the
device already has the table from a previous run. `CREATE TABLE IF NOT EXISTS`
is a no-op against an existing table — it does NOT add new columns.
**Fix:** In `src/db/database.ts`, add an `ensureColumn(...)` line in the
migrations block:
```typescript
ensureColumn('contacts', 'is_orphaned', 'INTEGER NOT NULL DEFAULT 0');
```
This runs `ALTER TABLE … ADD COLUMN` if the column is missing.
**This trap is invisible to typecheck and `npm run verify:bundle`** — it
only surfaces at runtime on a device whose DB was created before the
column existed. Always add `ensureColumn` when adding new columns.

---

### "UNIQUE constraint failed: contacts.device_contact_id"
**What happened:** You're using a plain INSERT instead of `INSERT OR IGNORE`
when importing contacts. The same contact is being inserted twice.
**Fix:** Always use `INSERT OR IGNORE` for the contacts sync. This is already
done in `ContactRepository.insertOrIgnore()` — make sure you're calling that
function, not writing raw SQL.

---

### "FOREIGN KEY constraint failed"
**What happened:** You tried to insert a `contact_tag` row referencing a
`contact_id` that doesn't exist in the contacts table.
**Common cause:** Deleting a contact without cascade, or inserting an
interaction before the contact exists.
**Fix:** Make sure `PRAGMA foreign_keys = ON` is called on DB open (it is,
in `initDatabase()`). Check your data — the contact_id you're using must
exist in the contacts table first.

---

### All queries return empty / undefined
**What happened:** You called `db.getAllSync()` but the table is empty,
OR you forgot `await` on an async function.
**Fix 1:** Check with a SQLite viewer (see below) whether your data
actually exists in the DB.
**Fix 2:** expo-sqlite's new sync API doesn't use Promises — if you're
writing `await db.runSync(...)` you're doing it wrong. Remove the `await`.

---

### "database is locked"
**What happened:** Two concurrent writes are happening at the same time.
**Fix:** Make sure heavy operations (like contact import) use
`withTransactionSync` (the correct sync API name — NOT `withExclusiveTransactionSync`,
which does not exist; `withExclusiveTransactionAsync` is the async variant).
Never run two transactions simultaneously.
For async operations, process them sequentially, not with `Promise.all`.

---

## expo-sqlite API Mistakes

### Using the OLD API (Expo SDK <51)
The old API used callbacks:
```typescript
// ❌ OLD — do not use
db.transaction(tx => {
  tx.executeSql('SELECT * FROM contacts', [], (_, result) => {
    console.log(result.rows);
  });
});
```
The new API is synchronous:
```typescript
// ✅ NEW — use this
const contacts = db.getAllSync('SELECT * FROM contacts');
```
If you find a tutorial using the callback style, it's outdated.

---

### Forgetting `null` for optional values
SQLite stores null as NULL. In TypeScript, optional values are `null`
(not `undefined`). If you pass `undefined` where SQLite expects a bound
parameter, you'll get unexpected behaviour.
```typescript
// ❌ Wrong
db.runSync('UPDATE contacts SET note = ? WHERE id = ?', [undefined, id]);

// ✅ Right
db.runSync('UPDATE contacts SET note = ? WHERE id = ?', [note ?? null, id]);
```

---

## TypeScript Errors

### "Property 'X' does not exist on type 'Contact'"
**What happened:** You're trying to access a field that isn't in your
interface definition.
**Fix:** Check `src/types/index.ts`. If the field exists in the DB but
not the interface, add it. If it's a typo (e.g. `phoneNumber` vs
`phone_number`), fix the casing — all fields use snake_case to match
SQLite column names.

---

### "Type 'string' is not assignable to type 'Priority'"
**What happened:** You have a string variable and you're trying to
assign it to a field typed as `Priority` ('A' | 'B' | 'C' | 'D' | 'none').
**Fix:** Validate and cast:
```typescript
const validPriorities: Priority[] = ['A', 'B', 'C', 'D', 'none'];
if (validPriorities.includes(value as Priority)) {
  contact.priority = value as Priority;
}
```

---

## expo-contacts Errors

### "contacts is undefined" or empty array on first call
**What happened:** You didn't request permission before calling
`Contacts.getContactsAsync()`.
**Fix:** Always check/request permission first:
```typescript
const { status } = await Contacts.requestPermissionsAsync();
if (status !== 'granted') {
  // Show in-app message — do not crash
  return;
}
const { data } = await Contacts.getContactsAsync();
```

---

### Contact IDs look different on iOS vs Android
**Expected behaviour:** On iOS, contact IDs are UUID strings like
`"3B2C1A-..."`. On Android they're numeric strings like `"42"`.
**This is fine** — we store them as TEXT in both cases.
The important thing is consistency: the same device contact always
returns the same ID on the same device.

---

### Simulator returns empty contacts
**What happened:** iOS Simulator often has no contacts by default.
**Fix:** Open the Contacts app in the simulator and add some test contacts
manually. Or use a real device for contact-related testing.

---

## Expo Router Errors

### Screen flashes blank before content loads
**What happened:** Your component is trying to read data before the DB
is ready, or before a `useEffect` has run.
**Fix:** Add a loading state. While data is undefined, show a loading
indicator, not an empty screen:
```typescript
const [contacts, setContacts] = useState<Contact[] | null>(null);
if (contacts === null) return <LoadingSpinner />;
```

---

### Navigation not working / "Unmatched route" error
**What happened:** Your file path in `app/(tabs)/` doesn't match the
route you're navigating to.
**Fix:** Expo Router is file-system based. `app/(tabs)/contacts.tsx`
creates the route `/contacts`. If you navigate to `/contact` (no s),
it won't match. Check spelling.

---

## How to Inspect Your Database

Install a SQLite viewer to see exactly what's in your DB during development:

**Option 1: DB Browser for SQLite** (free, desktop)
https://sqlitebrowser.org
Find your DB file at: `~/.expo/ios-simulator/...` or use adb pull on Android.

**Option 2: Expo SQLite DevTools**
Add this to `_layout.tsx` during development:
```typescript
import * as SQLite from 'expo-sqlite';
// Log all queries in development
if (__DEV__) {
  SQLite.addDatabaseChangeListener(({ databaseName, tableName }) => {
    console.log(`[DB Change] ${databaseName} → ${tableName}`);
  });
}
```

**Option 3: Quick debug query**
Add a temporary button in any screen:
```typescript
import { db } from '../src/db/database';
// In a button onPress:
const contacts = db.getAllSync('SELECT * FROM contacts LIMIT 10');
console.log(JSON.stringify(contacts, null, 2));
```

---

## General Rules to Avoid Bugs

1. **Always use parameterised queries** (`?` placeholders, never string concatenation)
2. **Always handle null** — SQLite columns can be null even if TypeScript says they shouldn't
3. **Always use transactions** for batch operations (contact import, tag bulk-assign)
4. **Never put SQL in components** — only in repository files
5. **Test on a real device** — the iOS simulator behaves differently for contacts and notifications
