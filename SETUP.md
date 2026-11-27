# Enigma — Payments + Dashboard: setup (about 30–40 minutes)

Everything is already built. You only need to (A) get keys, (B) paste them into Vercel, (C) upload the files. Do it in **test mode first** — no real money moves until step 7.

## What's in this update
| File | What it does |
|---|---|
| `index.html` | Enigma page: 600,000-character limit (~400 pages), payment before encrypting, note about decrypted formatting, anonymous visit counting |
| `api/` (6 files) | The small server pieces: payment order, payment check, visit counter, dashboard data |
| `admin.html` | Your private dashboard at `enigma.skylabsindia.com/admin` |
| `policies.html` | Terms / Privacy / Refunds page (Razorpay needs this to approve you) — **edit the contact details** |
| `vercel.json` | Clean addresses (`/admin`, `/policies`) |
| `supabase/enigma_setup.sql` | Creates the tables that store the counts |

## 1. Supabase (stores the numbers)
1. supabase.com → your project (the Jemmah one is fine, or make a new free one) → **SQL Editor** → **New query**.
2. Open `supabase/enigma_setup.sql`, copy everything, paste, click **Run**. It should say "Success". (Safe to run twice.)
3. **Project Settings → API**. Copy two things: **Project URL**, and the **service_role** key (the secret one, NOT "anon"). Keep the service_role key private.

## 2. Razorpay (takes the money)
1. razorpay.com → sign up → Dashboard. Switch the toggle at the top to **Test Mode**.
2. **Account & Settings → API Keys → Generate Test Key**. Copy **Key Id** (`rzp_test_…`) and **Key Secret**.

## 3. Vercel (paste the keys)
Vercel → your `enigma` project → **Settings → Environment Variables**. Add these (all environments):
| Name | Value |
|---|---|
| `RAZORPAY_KEY_ID` | `rzp_test_…` |
| `RAZORPAY_KEY_SECRET` | the secret |
| `SUPABASE_URL` | Project URL from step 1 |
| `SUPABASE_SERVICE_KEY` | service_role key from step 1 |
| `ADMIN_PASSWORD` | a long password you choose (this opens `/admin`) |
| `PRICE_PAISE` | *(optional)* price in paise. `1000` = ₹10. Default is 1000 |

## 4. Upload the files
In Terminal, in your Enigma folder (`~/Documents/enigma`): copy the files from this zip over the old ones (keep the folder layout, including `api/` and `supabase/`), then:
```
git add .
git commit -m "Add payments and dashboard"
git push
```
Vercel redeploys by itself in about a minute. (This also keeps GitHub backed up.)
**Important:** after adding env vars, the deploy must happen *after* them — if you added them last, click **Deployments → ⋯ → Redeploy**.

## 5. Test it (test mode)
1. Open enigma.skylabsindia.com. Under the Encrypt button you should see "Encrypting costs ₹10 … (TEST MODE)".
2. Type text → Encrypt → Razorpay window opens. Pay with Razorpay's test options (UPI id `success@razorpay`, or the test card numbers shown in Razorpay's "Test Mode" docs). You should get the key and the encrypted text.
3. Open `enigma.skylabsindia.com/admin`, enter your password. You should see 1 visit, 1 encrypt click, 1 payment opened, 1 successful payment.
4. Visit on your phone too, to check it looks right.

## 6. Policies page
Open `policies.html`, replace the `[your support email]`, phone and address, read every section, delete the yellow DRAFT box. Razorpay will ask for this page's link: `https://enigma.skylabsindia.com/policies`.

## 7. Going live (real money)
1. In Razorpay, complete **Activate Account** (business details, PAN, bank account). Approval can take a few days.
2. Switch to **Live Mode** → generate **Live Keys**.
3. In Vercel, change `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` to the live ones → **Redeploy**.
4. Do one real ₹10 payment yourself, check it shows in `/admin` and in Razorpay.

## Good to know
- **Payment gate:** if the Razorpay keys are missing, Enigma stays **free** (so nothing breaks). Once keys are set, encrypting needs payment.
- **Not tamper-proof:** the encryption runs in the visitor's browser, so a technical person could bypass the payment screen. Fine for ₹10; if it ever matters, we move the encryption to the server.
- **Digits and punctuation** are not scrambled (only A–Z and spaces); decrypted text is in CAPITALS. Paragraph breaks are kept.
- **Privacy line on the page** now says no message/key is stored, but anonymous visits are counted.
- **Dashboard definitions:** a *visitor* is one browser; a *visit* is one session; time on site counts while the page is open.
