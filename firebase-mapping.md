# Firebase collections & fields mapping (Admin app)

This document summarizes Firestore collections, subcollections, and the document fields referenced by the admin app in `myApp`. It is generated from the app code under `app/sections` and nearby files.

**Notes:**

- Field names and collection names are taken verbatim from code – keep exact spellings (e.g. `manualdeposite` is used in code).
- Types shown are the inferred runtime types from usage in the codebase.

---

**Collections (top-level)**

- `games` — documents keyed by game id (string)

  - Fields:
    - `gameId` (string)
    - `name` (string)
    - `result` (string) — format seen in code: `***-**-***` or `${openPanel}-${openAnk}${closeAnk}-${closePanel}`
    - `openPanel` (string | null)
    - `openAnk` (string | null)
    - `closePanel` (string | null)
    - `closeAnk` (string | null)
    - `openTime` (string) — human-friendly 12h like `hh:mm AM|PM`
    - `closeTime` (string)
    - `createdAt` (timestamp / Date)
    - `updatedAt` (timestamp / Date)
    - `gameClosed` (boolean)
    - `redeemOpen` (boolean)
    - `clear_result` (boolean) — referenced in update logic
  - Referenced by: `add-new-game.tsx`, `update-result/[id].tsx`, `clear-result.tsx`

- `rates` — documents keyed by rate key (e.g. `SD`, `JD`, `SP`, `DP`, `TP`, `HS`, `FS`)

  - Fields:
    - `value` (number)
    - `updatedAt` (timestamp / Date)
    - `updatedByUid` (string|null)
    - `updatedByEmail` (string|null)
  - Referenced by: `update-rates.tsx`

- `users` — user documents (id is uid or user id used by app)

  - Common fields seen in code:
    - `name` (string)
    - `phone` (string)
    - `email` (string)
    - `phoneNumber` (string) — used when writing `admins` but may appear on users too
    - `deviceId` (string)
    - `wallet` (number)
    - `status` (string)
    - `createdAt` (timestamp / Date)
    - `updatedAt` (timestamp / Date)
  - Referenced by: many admin screens — `add-money.tsx`, `today-withdrawn-money-by-admin.tsx`, `all-users.tsx`, `chat/[id].tsx`, `chat-with-user.tsx`, `my-upi.tsx` (reads users to determine upi owner), etc.

- `upi_ids` — top-level collection for admin UPI entries

  - Fields:
    - `upi` (string)
    - `isActive` (boolean)
    - `createdAt` (timestamp)
    - `updatedAt` (timestamp)
  - Referenced by: `my-upi.tsx`

- `admins` — admin profiles stored on registration
  - Fields:
    - `uid` (string)
    - `phoneNumber` (string|null)
    - `createdAt` (timestamp)
    - `updatedAt` (timestamp)
    - `active` (boolean)
  - Note: This collection is written on register but real admin privileges are granted via custom claims (server-side admin SDK). See notes below.
  - Referenced by: `register.tsx` (write), and other code checks admin via auth token claims (not by reading this collection)

**Subcollections (under `users/{userId}`)**

- `manualdeposite` (note spelling: `deposite`)

  - Created when admin adds money to a user (transactional record)
  - Fields:
    - `createdAt` (timestamp)
    - `phone` (string | null)
    - `amount` (number)
    - `preBalance` (number)
    - `postBalance` (number)
    - `name` (string | null)
    - `method` (string) — e.g. `'manual'`
  - Referenced by: `add-money.tsx`

- `manualwithdrawal`

  - Created when admin withdraws money from a user (admin-triggered withdrawal record)
  - Fields:
    - `createdAt` (timestamp)
    - `phone` (string | null)
    - `amount` (number)
    - `preBalance` (number)
    - `postBalance` (number)
    - `name` (string | null)
    - `method` (string) — e.g. `'manual'`
  - Referenced by: `today-withdrawn-money-by-admin.tsx`

- `help_admin` (chat messages between user and admin)
  - Message document fields:
    - `type` ('text' | 'image')
    - `text` (string) — for text messages
    - `imageUrl` (string) — for images
    - `senderId` (string)
    - `seen` (boolean)
    - `createdAt` (timestamp)
  - Referenced by: `chat/[id].tsx`, `chat-with-user.tsx`, and helper functions like `markUserMessagesSeen`

**Other patterns / queries to note**

- The app often queries `users` with `where('phone', '==', <value>)` — consider adding an index or enforcing a unique phone mapping strategy if required.
- `rates` are read via `.get()` and updated by doc id (rate key). No subcollections there.
- Admin check is performed by reading auth token claims (`getIdTokenResult(true)` and checking `claims.admin`). The code writes a document to `admins` on registration but relies on custom claims for gating.

**Type hints (suggested schema)**

For clarity, here are suggested TypeScript types inferred from usage:

```ts
type Game = {
  gameId: string;
  name?: string;
  result?: string;
  openPanel?: string | null;
  openAnk?: string | null;
  closePanel?: string | null;
  closeAnk?: string | null;
  openTime?: string;
  closeTime?: string;
  createdAt?: firebase.firestore.Timestamp | Date;
  updatedAt?: firebase.firestore.Timestamp | Date;
  gameClosed?: boolean;
  redeemOpen?: boolean;
  clear_result?: boolean;
};

type Rate = {
  value?: number;
  updatedAt?: any;
  updatedByUid?: string | null;
  updatedByEmail?: string | null;
};

type User = {
  name?: string;
  phone?: string;
  email?: string;
  wallet?: number;
  status?: string;
  createdAt?: any;
  updatedAt?: any;
};

type ManualTransaction = {
  createdAt?: any;
  phone?: string | null;
  amount: number;
  preBalance: number;
  postBalance: number;
  name?: string | null;
  method?: string;
};

type HelpAdminMessage = {
  type: "text" | "image";
  text?: string;
  imageUrl?: string;
  senderId: string;
  seen?: boolean;
  createdAt?: any;
};
```

**Implementation / migration notes and suggestions**

- Verify spelling: the app uses `manualdeposite` (with `o` missing) and `manualwithdrawal`. If you ever migrate or write queries outside this code, use these exact names or standardize them across the codebase (and migrate existing documents).
- Indexes: queries like `users.where('phone','==', ...)` may benefit from an index if you use composite filters; phone equality queries are fine with a single-field index (default).
- Security rules: many admin actions require an admin custom claim. Ensure Firestore security rules check `request.auth.token.admin == true` for sensitive writes (games creation, rates update, wallet adjustments, manual transactions). The code checks admin client-side, but rules must enforce it server-side.
- Atomicity: the code uses `runTransaction` for wallet updates and writes to manual\* subcollections — good. Keep this pattern for consistency.
- Timestamps: code uses `db.FieldValue.serverTimestamp()` in many places; ensure clients and Cloud Functions use consistent timestamp handling.
- Admin claims: `register.tsx` writes to `admins` but does not set custom claims. Use server-side admin SDK to set `admin` claim for trusted accounts.

**Next actions I can take (pick one or more):**

- Generate a JSON schema or TypeScript interfaces file and add to the repo for dev-time validation.
- Create a small Firestore rules draft that enforces admin checks for sensitive collections.
- Scan the rest of the workspace for any additional Firestore collections (functions, other apps) and merge mappings.

---

Generated from `myApp` admin app source (files under `app/sections` and `app/register.tsx`) on workspace.
