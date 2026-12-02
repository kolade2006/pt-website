# Praise Tabernacle Website - Setup Guide

This guide covers the new features added to the website, the contact-form
backend, and every placeholder that needs real church content.

The website itself remains plain HTML, CSS and JavaScript. The backend is two
small serverless functions in `api/`, with **no npm dependencies**.

---

## 1. What was added

| Feature | Where |
| --- | --- |
| Automatic event poster carousel | `index.html` (top of the page) and `watch-events.html` (Upcoming Events) |
| Scripture band (John 15:16, KJV) | `index.html` (after the welcome section) |
| Sunday / Weekday / Special service schedule | `index.html` and `watch-events.html` (identical markup) |
| Automatic latest YouTube video | `index.html` Watch section + `/api/youtube-videos` |
| Catch Up video gallery (8 videos, 4 per row) | `watch-events.html` |
| RCCG-wide programmes | `watch-events.html` (Holy Ghost Service, Convention, Congress) |
| House fellowship directory (7 centres) | `house-fellowships.html` |
| Giving (three Zenith Bank accounts) | `giving.html` |
| Frequently asked questions | `faq.html` |
| Church address, phone, email, office hours | Footer on every page |
| Meet Our Pastors (three portraits, one placeholder) | `about.html` |
| Verified Google Maps embed | `contacts.html` (form left, map right, above the footer) |
| Working contact form | `contacts.html` + `api/contact.js` |
| Automatic YouTube video feed | `api/youtube-videos.js` |
| Private admin dashboard and CMS | `admin/` + `api/admin/[...path].js` |
| Published-only public content feed | `api/content.js` + `js/content.js` |

---

## 2. Local preview

The contact form needs the included development server because the Python
`http.server` cannot run API routes.

```bash
npm run dev
```

Then open:

```
http://localhost:5503/
```

`/` serves `index.html`. Every page is reachable from the navigation.

In development mode the form validates submissions and writes them to
`.dev/contact-messages.jsonl`. It deliberately reports that no email or
database delivery was attempted. Set `CONTACT_DEV_MODE=false` in `.env` to test
real delivery.

A plain static preview still works for every page, but the form will show an
honest "could not send" message until the API is running.

The dashboard is served at:

```
http://localhost:5503/admin/
```

In local development the CMS stores data in `.dev/cms-db.json` (gitignored).
Seed the verified church content once with `npm run seed`, then create the first
owner with `npm run admin:create`. See section 8 for the full dashboard guide.

---

## 3. Hosting and deployment

The project has no existing hosting configuration and is a static site, so the
recommended deployment is **Vercel**:

1. Push the project folder to GitHub.
2. Import the repository in Vercel.
3. Framework preset: **Other**. No build command is needed.
4. Add the environment variables from `.env.example` in
   **Project Settings -> Environment Variables**.
5. Deploy. Vercel serves the HTML/CSS/JS files and automatically exposes
   `api/contact.js`, `api/youtube-videos.js`, `api/content.js` and the admin
   router. The included `vercel.json` rewrites `/` to `index.html`, routes the
   admin hostname to `/admin/index.html`, redirects `/admin` on the public
   hostname to the dashboard hostname, and adds basic security headers.
6. In **Project Settings -> Domains**, add both:
   - `rccgpraisetabernacle.org` (and `www` if used) - the public website
   - `admin.rccgpraisetabernacle.org` - the private dashboard

   Both point at the same Vercel project. The admin hostname must have a valid
   DNS record before the dashboard is reachable in production. No DNS changes
   are made by this repository.

The same functions run on any Node 18+ host that supports the `(req, res)`
handler shape. Netlify would require moving them to `netlify/functions` and
adding redirects; Vercel needs no restructuring.

---

## 4. Contact form backend

### 4.1 Email delivery with Resend

1. Create a free account at <https://resend.com>.
2. Add and verify the church domain under **Domains**.
3. Create an API key under **API Keys**.
4. Set:
   - `RESEND_API_KEY`
   - `CONTACT_FROM_EMAIL` (for example
     `Praise Tabernacle <website@churchdomain.org>`)
   - `CHURCH_EMAIL` (the church's receiving inbox). `CONTACT_TO_EMAIL` is still
     accepted as an older alias.
5. For initial testing only, Resend's `onboarding@resend.dev` sender can be
   used, but it can only send to the email address that owns the Resend
   account. Use a verified domain for production.

Every message is sent as a formatted HTML email with a plain-text fallback.
The visitor's email address is used as `Reply-To`, so the church can reply
directly. If `CHURCH_EMAIL` or `CONTACT_FROM_EMAIL` still contains a placeholder
such as `example.com`, the backend treats email as unconfigured instead of
attempting delivery.

### 4.2 Message storage with Supabase

1. Create a project at <https://supabase.com>.
2. Open **SQL Editor** and run `supabase/schema.sql`.
3. From **Project Settings -> API**, copy:
   - Project URL -> `SUPABASE_URL`
   - `service_role` key -> `SUPABASE_SERVICE_ROLE_KEY`

Use the service-role key **only** in server environment variables. It must
never appear in `script.js` or any HTML file. Row Level Security is enabled and
no public policies exist, so visitors cannot read other people's messages. The
church can review submissions in the Supabase Table Editor.

The table stores name, email, phone, subject, message, submission time
(`created_at`), status (`unread` / `read` / `archived`) and a source label.

### 4.3 WhatsApp notifications (optional)

The backend can notify a church WhatsApp number through the **WhatsApp Business
Cloud API**.

Requirements:

1. A Meta Business account and a WhatsApp Business app.
2. A WhatsApp Business phone number ID and a permanent access token.
3. A destination number in international format, digits only.
4. For notifications outside the 24-hour customer service window, an approved
   message template is required. The backend expects a template with three body
   parameters:

   - `{{1}}` visitor name
   - `{{2}}` subject
   - `{{3}}` email address

Set:

```env
WHATSAPP_TOKEN=
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_TO_NUMBER=2348XXXXXXXXX
WHATSAPP_TEMPLATE_NAME=
WHATSAPP_TEMPLATE_LANGUAGE=en
```

If `WHATSAPP_TEMPLATE_NAME` is empty, the backend sends a plain text message.
That only works inside the 24-hour service window, so it is suitable for
testing, not for guaranteed notifications. WhatsApp is always optional and
never blocks a valid email or database submission.

A manual alternative is available on the Contact page: the WhatsApp contact
row is a clearly marked placeholder. Replace it with a `https://wa.me/...` link
once the church number is confirmed. It does not replace email delivery.

### 4.4 How the endpoint behaves

`POST /api/contact` accepts JSON:

```json
{
  "fullName": "Visitor name",
  "email": "visitor@example.com",
  "phone": "+234...",
  "subject": "Enquiry",
  "message": "The full message",
  "website": "",
  "startedAt": 1700000000000
}
```

Responses:

- `200` - message was emailed and/or stored.
- `400` - validation or spam check failed.
- `429` - too many submissions from the same IP.
- `502` - delivery was attempted but failed.
- `503` - no delivery channel is configured.

The frontend only shows a success message when the API returns `200`. It shows
a clear error otherwise and never pretends a failed message was sent.

Security measures:

- Server-side validation and length limits.
- Email and phone format validation.
- Hidden honeypot field.
- Minimum completion time.
- Rate limiting (3 submissions per minute per IP).
- Secrets only in environment variables.
- HTML escaping in notification emails.
- Supabase RLS with no public policies.

---

## 5. YouTube integration

### 5.1 What happens automatically

`api/youtube-videos.js` uses the official **YouTube Data API v3** when
`YOUTUBE_API_KEY` is configured:

1. `channels.list` resolves the church handle
   `@praisetabernacleogombo` (or `YOUTUBE_CHANNEL_ID`) and reads the channel's
   uploads playlist.
2. `playlistItems.list` retrieves the latest uploads newest first.
3. `videos.list` checks each candidate's status, so private, deleted or
   unprocessed videos are excluded.
4. Active and scheduled livestreams are skipped so they are not shown as
   completed previous services.

The API returns up to eight public videos. The homepage Latest Service card
uses the first one, and the Catch Up gallery uses the same ordered list. If the
channel has fewer than eight eligible videos, only those videos are shown;
surplus cards are hidden rather than filled with invented content.

Results are cached by the function for **30 minutes**. Vercel's CDN also
receives a 30-minute cache header, so normal page visits do not call YouTube on
every request. A newly uploaded video appears after the cache expires.

Reliability order:

1. Fresh Data API v3 results.
2. The last successful cached result, if the API is temporarily unavailable.
3. The public RSS feed if the API has no usable data.
4. The curated `CHURCH_VIDEOS` fallback in `script.js`.

The frontend never receives the API key. It only calls
`/api/youtube-videos?limit=8`.

### 5.2 Create a YouTube API key

1. Open <https://console.cloud.google.com/> and create or select a project.
2. Go to **APIs & Services -> Library**.
3. Search for **YouTube Data API v3**, open it and click **Enable**.
4. Go to **APIs & Services -> Credentials -> Create credentials -> API key**.
5. Copy the key. Under **API restrictions**, restrict it to
   **YouTube Data API v3** only.
6. Do not paste the key into `script.js`, HTML or any public file.

The default channel handle is:

```text
praisetabernacleogombo
```

The resolved channel ID is:

```text
UCVRMUU9ygtCbnBRjeH8b37w
```

Setting `YOUTUBE_CHANNEL_ID` is optional. It avoids a handle lookup on a cold
start but does not change which videos are shown.

### 5.3 Add the key locally

Create a `.env` file from `.env.example` and set:

```bash
YOUTUBE_CHANNEL_HANDLE=praisetabernacleogombo
YOUTUBE_CHANNEL_ID=UCVRMUU9ygtCbnBRjeH8b37w
YOUTUBE_API_KEY=your-real-key
```

Then restart the development server:

```bash
npm run dev
```

Test the endpoint:

```bash
curl "http://localhost:5503/api/youtube-videos?limit=8"
```

A successful official API response starts with:

```json
{
  "ok": true,
  "source": "youtube-api",
  "channelId": "UCVRMUU9ygtCbnBRjeH8b37w",
  "videos": []
}
```

Without a key, `source` is `rss-fallback`. That path is a resilience fallback,
not a substitute for verifying the official API setup.

### 5.4 Add the key to Vercel

1. Open the project in Vercel.
2. Go to **Settings -> Environment Variables**.
3. Add `YOUTUBE_API_KEY` with the real key.
4. Optionally add `YOUTUBE_CHANNEL_HANDLE` and `YOUTUBE_CHANNEL_ID`.
5. Save and redeploy.

After deployment, open:

```text
https://your-domain.com/api/youtube-videos?limit=8
```

Confirm that it returns `"source": "youtube-api"`, a real channel ID, real
titles and eight distinct video IDs. Then open the homepage and Watch & Events
page to confirm that the newest video and gallery match that response.

### 5.5 Response shape

```json
{
  "ok": true,
  "channelUrl": "https://youtube.com/@praisetabernacleogombo",
  "channelId": "UCVRMUU9ygtCbnBRjeH8b37w",
  "source": "youtube-api",
  "stale": false,
  "cachedAt": "2026-01-01T10:00:00.000Z",
  "cacheTtlSeconds": 1800,
  "videos": [
    {
      "id": "VIDEO_ID",
      "title": "Video title",
      "published": "2026-01-01T10:00:00+00:00",
      "url": "https://www.youtube.com/watch?v=VIDEO_ID",
      "thumbnail": "https://i.ytimg.com/vi/VIDEO_ID/maxresdefault.jpg",
      "thumbnailFallback": "https://i.ytimg.com/vi/VIDEO_ID/hqdefault.jpg"
    }
  ]
}
```

`stale: true` means the last cached result was served after a refresh failure.
The frontend keeps those cards visible instead of showing an empty gallery.

### 5.6 Curated fallback list

`CHURCH_VIDEOS` at the top of `script.js` is now only the emergency fallback.
It is displayed immediately while the API request is in flight, and remains
visible if the API is unavailable. It no longer controls the normal video
selection.

Each card tries the API thumbnail, then `maxresdefault.jpg`, then `hq720.jpg`,
then `hqdefault.jpg`. If every source fails, a visible "Thumbnail unavailable"
message appears instead of a broken image.

---

## 6. Content status

Every page carries the church's own verified content. No section is rendered
just to hold a promise, and no text is invented.

The dashboard is now the normal way to change this content. The static HTML
remains a complete, verified fallback: if the CMS or its database is
unavailable, every page keeps working exactly as written here. Only published
records from `GET /api/content` are applied on top.

### 6.1 The one photograph still missing - `about.html`

Pastor Abimbola Akintolu's portrait is the only placeholder left on the site.
Replace the `.pastor-photo-placeholder` element with:

```html
<img src="./assets/pastors/pastor-abimbola-akintolu.jpg" alt="Pastor Abimbola Akintolu">
```

Keep the same four-column order: Pastor in Charge, Wife of the Pastor in Charge,
Assistant Pastor, Wife of the Assistant Pastor.

### 6.2 Open items

These are recorded in `content/content-register.md` and are deliberately absent
from the site until the church supplies them:

- House fellowship meeting days and times.
- Double Portion online centre joining details.
- Media or communications contact for press enquiries.
- Department descriptions.

When one arrives, add it to `content/church-content.json` first, then to the
page, then update the register.

### 6.3 Event carousel - `index.html` and `watch-events.html`

Each slide uses the poster treatment: a blurred copy of the same image sits
behind the original, so portrait flyers stay fully visible in the wide band.

Slides are managed under **Homepage Carousel** in the dashboard. A published
slide needs an image, optional title, subtitle and call to action, and alt text.
Dots, arrows, autoplay, keyboard and swipe support are generated automatically
by `script.js`. The static blocks in the HTML are the fallback.

### 6.4 Service schedule - `index.html` and `watch-events.html`

Services are managed under **Service Schedules** in the dashboard. The same
three-column layout appears on both pages. The static markup is the fallback:

- **Sunday** - Early Risers 8:00-9:00am, Sunday School 9:00-9:50am, Praise
  Service 10:00-11:30am.
- **Weekdays** - Digging Deep Tuesday 6:30-7:30pm, Faith Clinic Thursday
  6:30-7:30pm.
- **Special** - Thanksgiving Sunday 1st Sunday 9:00am, Youths & Young Adults
  Sunday 3rd Sunday, Holy Communion 1st Sunday 5:00pm.

Each row is:

```html
<li>
  <span class="service-name">Digging Deep</span>
  <span class="service-separator" aria-hidden="true">&ndash;</span>
  <span class="service-time">Tue, 6:30pm &ndash; 7:30pm</span>
</li>
```

### 6.5 Giving - `giving.html`

Giving accounts are owner-only in the dashboard. Three Zenith Bank accounts:
Tithes and Offering, Building Project and Welfare. Copy the numbers character
for character. They are displayed with `user-select: all` so a visitor can copy
one with a single click, and they must never be reformatted, spaced or
shortened. Changing an account number asks for a second confirmation and writes
to the activity log.

There is no online payment button, because the church does not collect payments
online.

### 6.6 House fellowships - `house-fellowships.html`

Managed under **House Fellowships** in the dashboard. Seven centres, each with
its address, leader and phone number. Six meet in homes across Ogombo and Ajah;
Double Portion meets online. No meeting times are shown until they are
confirmed.

### 6.7 Contact details

Phone and WhatsApp: `+234 813 996 3392`.
Email: `rccgpraisetabernacleogombo1@gmail.com`.
Office hours: Sundays, 8:00am - 12:00pm.

These appear in the footer of every page and on `contacts.html`. The owner can
change them once under **Church Information** in the dashboard; the public
runtime updates every occurrence. The static values remain the fallback.

### 6.8 Google Maps - `contacts.html`

The map points to the verified listing for **RCCG Praise Tabernacle Ogombo**,
Ogunremi Street, Eti-Osa, Lagos. The embed is built from the listing name and
address, so it needs no API key.

To swap the pin later:

1. Open the place on Google Maps.
2. Choose **Share -> Embed a map -> Copy HTML**.
3. Copy only the URL inside `src="..."`.
4. Paste it into `data-map-src=""` on the `.map-frame` element.

The script builds the iframe automatically. An `https://` URL is required.

---

## 7. Verification checklist

- The header is sticky on desktop and mobile: the navigation stays visible
  while scrolling, and only the top social bar scrolls away.
- The mobile menu opens full-screen, closes with the X, with Escape and on
  navigation, and its overlay sits above the sticky header.
- Anchor links land below the sticky header on both desktop and mobile.
- Published CMS content appears on the public pages, and drafts do not.
- With `/api/content` blocked, every page still shows its built-in content and
  the carousels still work.
- The Watch & Events dropdown opens on click and closes when clicking outside.
- Both carousels autoplay and support arrows, dots, keyboard arrows and swipe.
- The service schedule is identical on the Home and Watch & Events pages.
- The homepage Watch section states plainly that services are not streamed
  live.
- RCCG-wide programmes appear on Watch & Events only, with no parish claim.
- Giving shows the three accounts exactly as supplied.
- No horizontal scrolling at 390px, 768px, 1024px or 1280px.
- Footer shows the address, phone, email, office hours and privacy note.
- Contact form validation, loading, success and error states.
- Invalid submissions are rejected by the API.
- Duplicate submissions are prevented while a request is in flight.
- The form never reports success when the API returns an error.

Lighthouse (Accessibility, Best Practices, SEO) should be re-run after the
final photograph is added, because real images change the audit results.

---

## 8. Admin dashboard and CMS

The dashboard lives in the same repository and the same Vercel project as the
public website. It is served on its own hostname:

```
https://admin.rccgpraisetabernacle.org
```

Local development uses `http://localhost:5503/admin/`. There is no link to the
dashboard in the public navigation, and the dashboard is marked `noindex`.

### 8.1 One-time setup

1. Run `supabase/schema.sql` in the Supabase SQL editor. It creates every CMS
   table, enables Row Level Security, adds the public-read `media` bucket, and
   creates the activity log and rate-limit tables.
2. Add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to `.env` locally and to
   Vercel. The service-role key stays server-side only.
3. Seed the verified content:

   ```bash
   npm run seed
   ```

   Seeding is idempotent. A table that already contains rows is left untouched,
   so it cannot overwrite dashboard edits.
4. Create the first owner:

   ```bash
   npm run admin:create
   ```

   You can pass values non-interactively:

   ```bash
   npm run admin:create -- --email office@example.com --name "Church Office"
   ```

   There is no public registration. The script is the only way to create the
   first owner. Every later administrator is created from **Administrator
   Management**.
5. Sign in and choose a new password when prompted. Temporary passwords are
   single-use and must be changed on first login.

### 8.2 Roles

| Role | Can do |
| --- | --- |
| Owner | Everything, including Giving, Church Information, Settings and Administrator Management |
| Editor | Events, carousel, sermons/media, announcements, FAQ, services, pastors and gallery |

Editors cannot open Giving, Church Information, Settings or Administrator
Management, and the server enforces the same rule. A role change or deactivation
revokes that administrator's existing sessions.

### 8.3 Content workflow

- Every managed item is **draft**, **published** or **archived**.
- Only published items are returned by `GET /api/content` and shown publicly.
- The preview button shows how an item will look before publishing.
- Every create, update, publish, unpublish, delete and password change writes an
  entry to the activity log.
- Giving changes require a second confirmation and are always logged.
- Deleting is permanent; archiving is the safer option for records that may be
  needed later.

### 8.4 Security model

- Passwords are hashed with `scrypt` and a per-password salt.
- Sessions are server-side rows; the browser receives a random token in an
  `HttpOnly`, `SameSite=Lax` cookie. Only a hash of the token is stored.
- Every state-changing request needs the session-bound CSRF token and passes an
  Origin check.
- Login attempts are rate-limited per email address and IP address.
- Cookies are marked `Secure` in production.
- No credentials are hardcoded, and there is no public sign-up.
- Uploads accept JPEG, PNG, WebP and GIF only, are size-limited, and are
  re-encoded where possible. SVG uploads are rejected.

### 8.5 Media uploads

Images are resized in the browser before upload, then stored in the Supabase
`media` bucket. The returned path is root-absolute (`/assets/...`). Local
development without Supabase writes to `assets/uploads/`, which is gitignored.

### 8.6 Public fallback

`js/content.js` requests `GET /api/content` once per page load. If the request
fails, times out or returns an unexpected shape, it leaves the static HTML
untouched. This means the public site keeps working when Supabase, the API or
the network is unavailable. The API response is cached briefly
(`s-maxage=30`) so publishing takes effect within about a minute.

### 8.7 Troubleshooting

- **The dashboard says the database is not configured.** Add
  `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, then redeploy.
- **Login says the account is locked or rate-limited.** Wait for the window to
  expire, or review the `rate_limits` table.
- **A published item does not appear.** Confirm its status is published, its
  start/expiry window includes now (announcements), and wait up to a minute for
  the cached content response.
- **An uploaded image is missing.** Confirm the `media` bucket exists and is
  public, then re-upload the image.
- **The admin hostname shows the public site.** Check the hostname is added in
  Vercel and that `vercel.json` was deployed with the latest commit.
