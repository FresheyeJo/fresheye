# Fresheye website

This is the website for **Fresheye Entertainment Center** (فرش آي) in Abdali, The Boulevard, Amman.

- The website: **https://fresheyejo.com**
- The admin page (only you): **https://fresheyejo.com/admin**

You change everything from the admin page: photos, videos, prices, games, packages, opening hours, reviews and every text in English and Arabic. You never need to edit a file.

| Quick link | Where |
|---|---|
| Website | https://fresheyejo.com |
| Admin page | https://fresheyejo.com/admin |
| Cloudflare dashboard | https://dash.cloudflare.com |
| Code on GitHub | https://github.com/FresheyeJo/fresheye |

**Contents**

1. [How it works](#1-how-it-works)
2. [One-time setup](#2-one-time-setup)
3. [Using the admin page](#3-using-the-admin-page)
4. [Instagram bio and story links](#4-instagram-bio-and-story-links)
5. [Costs and free limits](#5-costs-and-free-limits)
6. [Troubleshooting](#6-troubleshooting)
7. [The domain](#7-the-domain)
8. [Privacy](#8-privacy)
9. [For developers](#9-for-developers)
10. [Pushing changes to GitHub from this Mac](#10-pushing-changes-to-github-from-this-mac)

---

## 1. How it works

The website is made of six parts. GitHub keeps the code, and Cloudflare runs everything else.

| Part | What it does | Where to find it |
|---|---|---|
| **GitHub** | Keeps the website's code and starting photos. When the code changes, Cloudflare publishes it by itself. | https://github.com/FresheyeJo/fresheye |
| **Worker** (`fresheye`) | The small program that runs the website. It shows the pages and the admin page, and saves your changes. | Cloudflare → **Workers & Pages** → `fresheye` |
| **D1** (`fresheye-db`) | The database. It's where your games, packages, reviews, hours and texts are kept. | Cloudflare → **Storage & Databases** → **D1** |
| **R2** (`fresheye-media`) | The storage for photos and videos you upload in the admin page. | Cloudflare → **Storage & Databases** → **R2** |
| **Access** | The lock on the admin page. Only your email gets in, using a code sent to your inbox. | Cloudflare → **Zero Trust** → **Access** → **Applications** |
| **Turnstile** | A quick "are you a real person?" check on the review form that stops spam robots. Most people never see a puzzle. | Cloudflare → **Turnstile** |

> **Who can open the admin page?** There are two locks.
> 1. **Access** (the outer lock) only lets someone in after they type a code that Cloudflare sends to an allowed email address.
> 2. **The website itself** (the inner lock) checks that email again against its own list (`ADMIN_EMAILS`).
>
> So only someone who can read your email inbox can get in. To add a second person, add their email in **both** places (step C8 and step D).

**Words you'll see**

| Word | What it means |
|---|---|
| Repository (repo) | The folder of website files on GitHub. |
| Commit | A saved snapshot of changes, with a short note about what changed. |
| Push | Sending your commits from this Mac to GitHub. |
| Deploy / publish | Putting the newest version live, so visitors see it. |
| Secret | A private setting that only Cloudflare knows, such as a key. It's never put in GitHub. |
| DNS record | An entry that tells the internet where fresheyejo.com lives. |
| Bucket | A storage box in R2. |

> **Tip:** Cloudflare sometimes moves or renames its menus. If you can't find a menu named here, type its name into the search box at the top of the Cloudflare dashboard.

---

## 2. One-time setup

> **Claude did these steps for you during setup. They're here so you can check or redo them.**

Do them in this order. It's the safe order.

> [!IMPORTANT]
> **Access must be working before the first deploy that contains admin code.**
> Access (step C) is the outer lock on the admin page. The website also checks your email itself, but the outer lock always goes on first. That way the admin page is never online with only one lock.

### A. Photo and video storage (R2)

1. Go to https://dash.cloudflare.com and sign in.
2. In the left menu, click **Storage & Databases** → **R2**.
3. First time only: Cloudflare asks you to add a payment method and turn on R2. This is normal. It stays free up to 10 GB (see [Costs](#5-costs-and-free-limits)).
4. Click **Create bucket**.
5. Name: `fresheye-media`. Leave the location on automatic and the storage class on Standard. Click **Create bucket**.
6. Open the bucket and click **Settings**. Check that **public access is off**: no public development URL (r2.dev) and no custom domain.
7. Leave it that way. The website hands out the photos itself, and it keeps review photos that are still waiting for approval private.

### B. The database (D1)

1. In the left menu, click **Storage & Databases** → **D1**.
2. Click **Create**. Name: `fresheye-db`. Leave the location on automatic. Click **Create**.
3. On the database page, find the **Database ID**. It's a long code like `1a2b3c4d-....`. Copy it.
4. Put the ID into the file `wrangler.jsonc`. The easiest way is on GitHub:
   1. Open https://github.com/FresheyeJo/fresheye and click `wrangler.jsonc`.
   2. Click the pencil icon (**Edit this file**).
   3. Find the line with `database_id` and replace the placeholder between the quotes with your ID.
   4. Click **Commit changes**.
5. You don't need to make any tables. The website creates them by itself the first time it runs.

The database ID is not a secret. It's safe in a public file, because only your Cloudflare account can use it.

### C. Lock the admin page (Cloudflare Access)

1. In the left menu, click **Zero Trust**. The Zero Trust dashboard opens.
2. First time only:
   1. Choose the team name `fresheye`. Your team address becomes `fresheye.cloudflareaccess.com`. If that name is taken, choose another one and use it in step D.
   2. Choose the **Free** plan ($0, up to 50 users).
   3. Add a payment method. You won't be charged on the Free plan.
3. Check how you'll sign in. In Zero Trust **Settings**, under authentication / login methods, make sure **One-time PIN** is listed. It usually already is. If it's missing, add it.
4. Go to **Access** → **Applications** → **Add an application** and choose **Self-hosted**.
5. Application name: `Fresheye admin`. Session duration: **24 hours**. This is how long you stay signed in.
6. Add the first public hostname. Domain: `fresheyejo.com`. Path: `admin`.
7. Add a second public hostname. Domain: `fresheyejo.com`. Path: `api/admin`.
   You need both: the first one is the admin page, and the second is where it saves your changes.
8. Add a policy:
   - Name: `Owner`
   - Action: **Allow**
   - Include: **Emails** → *your email*
   - Save the policy.
9. Under login methods for this application, choose **One-time PIN**.
10. Save the application.
11. Open the application again. Find the **Application Audience (AUD) Tag**, a long code, and copy it. You'll need it in step D.
12. **Check the lock:**
    1. Open a private window. In Safari, choose **File → New Private Window**.
    2. Go to https://fresheyejo.com/admin. You must see a **Cloudflare page asking for your email**, never the admin page itself.
    3. Do the same for https://fresheyejo.com/api/admin/me. You should see the same Cloudflare sign-in page.
    4. If fresheyejo.com isn't online yet, the page won't load at all. In that case, do this check right after step E.

### D. Tell the website who is allowed (Worker secrets)

A **secret** is a private setting stored only in Cloudflare, never on GitHub.

> The Worker must exist before you can add secrets. If you're starting from zero in the dashboard, do step E first and then come back here. That's safe, because the admin page refuses everyone until these three secrets are set.

1. Go to **Workers & Pages** → `fresheye` → **Settings** → **Variables and Secrets** → **Add**.
2. For each row below, choose type **Secret**, not Text. (Plain text values are wiped out the next time the site is published.)

   | Name (type it exactly) | Value |
   |---|---|
   | `ACCESS_TEAM_DOMAIN` | `fresheye.cloudflareaccess.com` |
   | `ACCESS_AUD` | the AUD tag you copied in step C11 |
   | `ADMIN_EMAILS` | *your email*. For more than one person, separate the emails with commas. |
   | `TURNSTILE_SITE_KEY` | add this later, in step G |
   | `TURNSTILE_SECRET_KEY` | add this later, in step G |

3. Click **Deploy** (or **Save**). The change works within a few seconds.

> Careful: **Settings → Build** also has a list of variables. That list is only used while the site is being built. These secrets belong in **Variables and Secrets**.

### E. Publish from GitHub (Workers Builds) and connect the domain

**Connect GitHub**

1. Go to **Workers & Pages** → **Create**, then choose to import a repository from GitHub.
   If the `fresheye` Worker already exists, open it instead and go to **Settings** → **Builds** → **Connect**.
2. When GitHub asks, allow the Cloudflare app on the **FresheyeJo** account. Give it access to the `fresheye` repository only.
3. Choose the repository **FresheyeJo/fresheye** and the branch **main**.
4. Fill in the settings:

   | Setting | Value |
   |---|---|
   | Project / Worker name | `fresheye` (must match the `name` in `wrangler.jsonc`) |
   | Build command | *leave empty* |
   | Deploy command | `npx wrangler deploy` |
   | Root directory (path) | `/` |

5. Click **Save and Deploy**. The first build takes a minute or two. You can watch its progress on the screen.

**Add the domain**

6. Open `fresheye` → **Settings** → **Domains & Routes** → **Add** → **Custom domain**.
7. Type `fresheyejo.com` and click **Add domain**. Cloudflare creates the DNS record and the security certificate (the padlock) for you.
   If Cloudflare says a record for fresheyejo.com already exists, delete that old DNS record first, then try again.

**Send www to the main address**

8. Still in `fresheye` → **Settings** → **Domains & Routes** → **Add** → **Custom domain**, add `www.fresheyejo.com` too.
   The website's code sends every visitor on `www.fresheyejo.com` to `fresheyejo.com` automatically, so no extra redirect rule is needed.
9. (Nothing to do here: step 8 covers it.)
10. Test it: https://www.fresheyejo.com/g/laser-tag should end up at https://fresheyejo.com/g/laser-tag.
11. Do the private-window check from step C12 again.

From now on, every push to the `main` branch on GitHub publishes the site by itself.

### F. First sign-in and "Copy my current website content"

1. Open https://fresheyejo.com/admin.
2. Type *your email* and ask for a code.
3. Check your inbox for a code from Cloudflare. Look in spam too. Type the code in.
4. The admin page opens. The first time, it offers **Copy my current website content**. Click it.
   This copies the starting games, packages, texts and hours into the database. From then on, the admin page holds the main copy of your content.
5. Try it out: change something small, such as the announcement bar, and click **Save**. Then open the website and check that it changed.

Only do step 4 once. If you click it again later, the admin page asks you first, because it would replace all your edits with the starting content.

### G. Turn on the review form (Turnstile)

1. In Cloudflare's left menu, click **Turnstile** → **Add widget**.
2. Fill in the form:
   - Name: `Fresheye reviews`
   - Hostname: `fresheyejo.com`
   - Widget mode: **Managed**
   - Pre-clearance: **No**
3. Click **Create**. Copy the **Site Key** and the **Secret Key**.
4. Add them as Worker secrets, the same way as in step D. Use type **Secret** for both.
   - `TURNSTILE_SITE_KEY` = the site key
   - `TURNSTILE_SECRET_KEY` = the secret key
5. Click **Deploy**.
6. In the admin page, open the **Reviews** tab and turn on the review form switch.
7. Open the website. In the Reviews section, a **Write a review** button now appears.

---

## 3. Using the admin page

**Signing in.** Open https://fresheyejo.com/admin, type *your email*, then type the code Cloudflare emails you. You stay signed in for about a day. When that time runs out, the admin page shows **Sign in again**.

> **Tip:** On your iPhone, open the admin page in Safari, then tap **Share → Add to Home Screen**. You now have a Fresheye Admin icon.

**Saving.** Nothing changes on the website until you click **Save**. After you save, the change shows on the website straight away. If you don't see it, refresh the page.

**Drafts.** Some starting texts are marked **draft**, for example VR safety limits and payment questions. These are general on purpose. Please read them and correct them in your own words.

**English and Arabic.** Every text has an English box and an Arabic box. If you leave the Arabic box empty, the Arabic site shows the English text.

### Photos and videos (works the same everywhere)

- **Add:** in a game or package, use the add/upload button. You can pick one file or many.
- **Change the order:** drag a thumbnail to a new place (this works with your finger too), or use the **◀ ▶** buttons.
- **The first photo is the card photo.** It's the picture people see on the game card.
- **Replace a photo:** add the new one, move it to where you want it, then remove the old one.
- **Remove:** use the remove button on the thumbnail. The starting photos can be removed and moved exactly like your uploads.
- **Videos** get a cover picture taken from the video by itself.

| Tip | Details |
|---|---|
| Photos are shrunk by themselves | The admin page makes them up to 1600 px wide, plus a small 640 px copy for cards, so you can upload straight from your phone. |
| Location data is removed | The GPS location and camera details are taken out of every photo before it's uploaded. |
| iPhone videos: use "Most Compatible" | On your iPhone, go to **Settings → Camera → Formats** and choose **Most Compatible** (H.264) before filming. The default "High Efficiency" (HEVC) format doesn't play on every phone, so the admin page refuses it. |
| Videos: MP4, up to 60 MB | Keep clips short. 10 to 30 seconds is plenty. |
| A video won't go in? | Send it to yourself on WhatsApp, save the copy WhatsApp gives back, and upload that. WhatsApp turns videos into a small, widely supported MP4. |
| Kids' photos | Fresheye is a kids' venue. Prefer photos where children's faces can't be recognised, or ask the parents first. |

### Games

- **Add a game:** click **Add game**. Fill in:
  - the name, the short line and the description, in English and Arabic
  - the category (VR, Laser Tag, Interactive or Arcade)
  - the price
  - the photos

  Then click **Save**.
  The game's web address is made from its English name. For example, "Mini Golf" becomes `fresheyejo.com/g/mini-golf`. It never changes after that, even if you rename the game.
- **Change a price:** open the game and go to the prices. You can set:
  - **one price**, such as 4 JOD
  - **several options**, like Laser Tag: 15 min, 20 min, 30 min, 1 hour
  - **a range**, like Arcade: 0.5 to 1 JOD per play

  If you leave the price empty, the website shows "Ask us". The **price note** is for short extras such as "per person".
- **Hide a game:** switch it to hidden. It disappears from the website and the scroll hero, but nothing is lost. Switch it back on any time.
- **Delete a game:** this removes the game **and its uploaded photos and videos for good**. If you're not sure, hide it instead.
- **Change the order of games:** drag them, or use the **↑ ↓** buttons.
- **Badges:** **New**, **Most popular**, **Temporarily closed**, **Coming soon**. Tick the ones you want. They show on the game card.
- **Scroll hero** (the big turning box at the top of the website): every game is one "level".
  - Choose which games appear (**Show in scroll hero**) and put them in order.
  - Pick each game's **hero image**. If you don't pick one, the game's first photo is used.
  - Edit the last level, **Birthday parties**: its title, text, button and picture.

### Packages & parties

- **Packages:** you can add, edit, hide and reorder them. Each package has:
  - a name and a price per person
  - what's included (a list)
  - an optional description
  - badges and photos
- **Extras:** balloons and decorations (+35 JOD per party) and face painting (+2 JOD per kid). Change the prices, or add new extras.
- **Party rules:** add, edit and reorder them, in English and Arabic.
- **Poster:** this is the picture behind the **See the poster** button. Upload a new one, or remove it to hide the button.
- **Party planner settings:** the smallest, largest and default number of kids, the latest end time (6:00 PM) and the longest party (2 hours). The planner on the website uses these to work out the estimated total.

### Reviews

- The tab name shows how many reviews are waiting, for example **Reviews (2 new)**.
- **Visitors never see a review until you publish it.**
- Each waiting review has three buttons:
  - **Publish:** shows it on the website.
  - **Edit first:** fix a typo, or remove or replace the photo, then publish.
  - **Delete:** throws it away, with its photo.
- A **⚠** tag means the review contains a phone number or a link. That's often spam or something private. Edit it out or delete the review.
- **Published reviews** can be edited, hidden or deleted at any time.
- **Add a review you got on Instagram or Google:** click **+ Add review**. Then:
  1. Copy the text exactly as written.
  2. Add the first name and the first letter of the last name, the stars and the date.
  3. Choose the source (Google or Instagram) and, if you like, the game.

  Please only add real reviews.
- **Turn the review form on or off:** use the switch in this tab. When it's off, the **Write a review** button disappears, and your published reviews stay on the website.

### Opening hours

- **Weekly hours:** set the opening and closing time for each day.
  - For a day you're closed, remove all its times.
  - Closing at midnight means **12:00 AM**, the end of that day.
  - If you stay open past midnight, for example until 2:00 AM, that time counts as part of the same evening.
- **Special dates:** use these for Ramadan, Eid and holidays. Add a start date and an end date, then either the hours or **Closed**, and a label. For example, label it "Ramadan hours" / «دوام رمضان».
  Special dates replace the weekly hours on those dates only. Old special dates do no harm, but you can delete them once they've passed.
- The **Open now / Closed** badge on the website always uses Amman time, wherever the visitor is.

### Site & texts

- **Contact details:** phone, WhatsApp (typing `07…` is fine), Instagram, address, the Google Maps link and the "See all reviews on Google" link.
- **Pictures:** the logo, the favicon (the little icon in the browser tab) and the link preview image. The link preview is the picture people see when your link is shared on WhatsApp. It works best at 1200 × 630 px.
- **Google title and description:** the words Google shows for your site in search results.
- **Announcement bar:** a strip at the very top of the website. Turn it on or off, write the text in English and Arabic, and add a link if you want one. For example: "Ramadan hours: 8 PM to 2 AM".
- **Every text on the website**, in English and Arabic: the scroll hero, the trust bar (Safe for kids · Free parking · …), section titles and buttons.
- **FAQ:** add, remove and reorder questions and answers.
- **How to book:** add, remove and reorder the steps.
- **Hide all prices:** with one switch, prices disappear everywhere and visitors are asked to message you instead.

### Backup

- Click **Download backup** about once a month, and always before big changes.
- You get one file. It has your texts, games, packages, reviews, hours and settings.
- **Photos and videos are not inside the file.** They stay safely in R2, unless you delete them.
- Keep the file somewhere safe, such as iCloud Drive or Google Drive.

---

## 4. Instagram bio and story links

**Bio:** in Instagram, go to **Edit profile → Links → Add external link** and use:

```
https://fresheyejo.com
```

**Stories:** add a **Link** sticker and paste the link of the game or package your story is about. The link opens that game's popup straight away.

| Game | Link |
|---|---|
| VR Simulator | `https://fresheyejo.com/g/vr-simulator` |
| VR Roller Coaster | `https://fresheyejo.com/g/vr-roller-coaster` |
| VR Plank | `https://fresheyejo.com/g/vr-plank` |
| VR Racing | `https://fresheyejo.com/g/vr-racing` |
| VR Ring | `https://fresheyejo.com/g/vr-ring` |
| Hyper Game | `https://fresheyejo.com/g/hyper-game` |
| Flash Game | `https://fresheyejo.com/g/flash-game` |
| Laser Tag | `https://fresheyejo.com/g/laser-tag` |
| Arcade Games | `https://fresheyejo.com/g/arcade` |

| Birthday package | Link |
|---|---|
| Package 1 | `https://fresheyejo.com/party/package-1` |
| Package 2 | `https://fresheyejo.com/party/package-2` |
| Package 3 | `https://fresheyejo.com/party/package-3` |
| Package 4 | `https://fresheyejo.com/party/package-4` |

**Arabic:** add `?lang=ar` to the end of any link to open the Arabic version. For example:

- `https://fresheyejo.com/?lang=ar`
- `https://fresheyejo.com/g/laser-tag?lang=ar`

For a new game, the link is `https://fresheyejo.com/g/` followed by the game's address name (see [Games](#games)).

---

## 5. Costs and free limits

Everything runs on Cloudflare's free plans. The only thing you pay for is the domain.

| What | Free allowance | What Fresheye needs |
|---|---|---|
| Domain fresheyejo.com | Not free: **about $10 a year** | One renewal a year |
| Workers (runs the website) | **100,000 requests a day** | Far more than a busy day needs. Photos and style files usually don't count. |
| Workers Builds (publishing) | 3,000 build minutes a month | Each publish takes about a minute |
| D1 (database) | **5 GB** | Texts and lists: a few MB |
| R2 (photos and videos) | **10 GB** of storage, no download fees | A photo is about 0.3 MB, a video up to 60 MB |
| Access (admin lock) | **Free up to 50 users** | 1 (you) |
| Turnstile (spam check) | **Free** | Only the review form |

Good to know:

- **Cloudflare asks for a payment method for R2 and Zero Trust**, even on the free plans. You aren't charged while you stay inside the free allowance.
- If the website ever goes over the free daily Workers limit, extra visitors see an error until the daily reset at 3:00 AM Amman time. There's no bill.
- **R2 is the only part that can cost money:** about $0.015 for each GB over 10 GB, per month. To stay well under, keep videos short, and delete ones you no longer use.

---

## 6. Troubleshooting

### The admin page says it "isn't switched on yet"

One of the secrets `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` or `ADMIN_EMAILS` is missing or empty.
To fix it, follow step D again. Check that each name is spelled exactly (capital letters and underscores), then reload the admin page.

### "Email not allowed", or Cloudflare says the account doesn't have access

- **Cloudflare's own sign-in page refuses you:** your email isn't in the Access policy. Fix it in step C8.
- **The admin page itself says your email isn't allowed:** your email isn't in `ADMIN_EMAILS`. Fix it in step D. Check the spelling.
- **You're signed in with the wrong email:** sign out at https://fresheyejo.com/cdn-cgi/access/logout, then sign in again.
- **The code doesn't arrive:** look in spam. Codes expire after a few minutes, so ask for a new one.

### A photo or video won't upload

- The video is over **60 MB**. Use a shorter clip, or send it to yourself on WhatsApp first (see the [photo and video tips](#photos-and-videos-works-the-same-everywhere)).
- The video is **HEVC**, the iPhone's "High Efficiency" format. Switch to **Most Compatible** (Settings → Camera → Formats) and film again, or use the WhatsApp trick.
- The file type is wrong. Photos must be JPG, PNG or WebP. Videos must be MP4.
- You were signed out. If **Sign in again** appears, sign in and try once more.
- Your internet connection is slow. Try again on Wi-Fi.

### Publishing (deploy) failed

1. Open **Workers & Pages** → `fresheye` and look at the latest build. Click it to read the build log.
2. Look for the common causes:
   - **`database_id` is still the placeholder** in `wrangler.jsonc`. Put in the real ID (step B4).
   - The Worker name in Cloudflare isn't exactly `fresheye`.
   - The deploy command isn't `npx wrangler deploy`, or the root directory isn't `/` (step E4).
3. Don't panic: **a failed build never breaks the live site.** The previous version keeps running until a build succeeds.

### There's no "Write a review" button

- The two Turnstile secrets are missing. Do step G. The Reviews tab in the admin page tells you whether the form is ready.
- The review form switch in the **Reviews** tab is off.

### The website still shows old content

- Make sure you clicked **Save** and saw that it worked.
- Refresh the page. On a phone, pull down to refresh.
- Some parts can take **up to 60 seconds** to update, because the site's data is kept for one minute to keep it fast.
- Instagram's built-in browser holds on to pages longer. Close it and open the link again, or open it in Safari or Chrome.

### I want an earlier version back (restore)

**First, download a backup** of how things are now, in case you want to come back to it.

**Option 1: D1 Time Travel.** This brings the database back to any minute in the last 7 days.

1. Open Terminal on this Mac and go to the project folder:

   ```
   cd ~/Documents/Claude/fresheye
   ```

2. If Wrangler (Cloudflare's tool) isn't signed in yet, run `npx wrangler login` first.
3. Run this command. Change the date and time to the moment you want; `+03:00` is Amman time.

   ```
   npx wrangler d1 time-travel restore fresheye-db --timestamp=2026-12-30T18:00:00+03:00
   ```

Everything in the database goes back to that moment. Changes made after it are lost. The command prints a code you can use to undo the restore.

**Option 2: a backup file.** There's no restore button in the admin page yet. Ask a developer (or Claude) to load your backup file back in.

> **Photos and videos aren't covered by either option.** If you delete a game or package, its uploaded photos and videos are deleted for good. When in doubt, **hide** instead of delete.

---

## 7. The domain

- **fresheyejo.com** is registered with Cloudflare, in the same account as everything else. Cloudflare charges the plain cost price, about $10 a year.
- **Auto-renew:** in Cloudflare, open the domain registration page (Manage domains), click fresheyejo.com and check that auto-renew is **on**. Keep your payment card up to date. Cloudflare emails you before each renewal.
- **www:** `www.fresheyejo.com` sends visitors to `fresheyejo.com` (step E, numbers 8 and 10).
- **Don't delete the two DNS records** that Cloudflare made for the Worker: `fresheyejo.com` and `www.fresheyejo.com`.
- **Your details stay private:** Cloudflare hides your personal details in the public domain records, at no cost.

---

## 8. Privacy

- **No tracking, no analytics, no ads and no visitor accounts.**
- The only thing remembered on a visitor's phone is their language choice, and it stays on their own device.
- **The party planner stores nothing.** It only opens WhatsApp with a ready-typed message.
- **The review form never asks for a phone number or an email.** It asks for stars, text, and optionally a first name, a game and one photo.
- **Review photos are cleaned twice.** They're shrunk in the visitor's browser, which removes the location and camera details, and cleaned again on the server.
- **Waiting reviews are private.** They and their photos are only visible in the admin page until you publish them.
- **IP addresses are never stored.** To limit spam (3 reviews per visitor per day), the website makes a one-way code from the visitor's internet address and the date. The code can't be turned back into the address, it changes every day, and it's deleted after 2 days.
- **Turnstile**, Cloudflare's spam check, only loads when someone opens the review form.
- **Fonts come from Google Fonts**, so a visitor's browser asks Google for the font files.
- **Cloudflare keeps short technical logs** for a few days to run the service.
- **The code on GitHub is public.** Anyone can read it, and that's fine, because there are no secrets in it. Secrets live only in Cloudflare.
  Never put a password, a key or an email address into a file in this folder.
  Your original photos (`myImages/`) never go to GitHub or onto the website.

---

## 9. For developers

The rules all the code follows are in `CONTRACTS.md`: plain HTML, CSS and JS, no frameworks, no build step, and never data into `innerHTML`.

### Files

| Path | What it is |
|---|---|
| `index.html` | The public page. Everything on it is built from data by `js/app.js`. Opening it by double-click works too: it then uses `data/*.js`. |
| `404.html` | "Page not found" page (static, absolute paths, no inline scripts). |
| `css/style.css` | Public-site styles, including the scroll hero section (`@@HERO_CSS@@`). |
| `js/app.js` | Public-site code: rendering, game popup, party planner, hours, reviews, and the scroll hero (`@@HERO_JS@@`). |
| `js/hero.part.js`, `css/hero.part.css` | Scroll hero ("The FE Box") source, pasted into `app.js` / `style.css` at the markers. |
| `admin/index.html`, `admin/admin.js`, `admin/admin.css` | The admin page (strict CSP: no inline styles or scripts). |
| `data/config.js` | Starting settings: brand, contact, texts (EN + AR), trust bar, hero, party, hours, FAQ, steps, features. |
| `data/games.js`, `data/packages.js`, `data/reviews.js` | Starting games, packages and reviews. "Copy my current website content" imports them into D1. |
| `worker/index.js` | Worker entry: routing (public + admin API), same-origin checks, security headers. |
| `worker/html.js` | Fills `index.html`: `<base>`, meta/Open Graph tags, `window.FRESHEYE_DATA`, script nonces, hero preload. |
| `worker/auth.js` | Verifies the Access JWT (RS256, team certs, `aud`, `iss`, `exp`) and `ADMIN_EMAILS`. Never throws. |
| `worker/db.js` | D1 tables and `MIGRATIONS` (run automatically on first request). |
| `worker/media.js` | Uploads to R2, file-type sniffing, serving `/media/*` with Range support. |
| `worker/validate.js` | Allow-lists, trims and checks everything the admin saves. |
| `worker/reviews.js` | Review form: Turnstile check, daily limits, photo cleaning, `pending/` storage. |
| `wrangler.jsonc` | Worker config: name, bindings `DB` / `MEDIA` / `ASSETS`, `run_worker_first` routes. |
| `_headers` | Extra headers for static files. |
| `.assetsignore` | Files that are never published on the website. |
| `.gitignore` | Files that never go to GitHub (`myImages/`, `.dev.vars`, `.wrangler/`, …). |
| `.npmrc` | Makes `npx wrangler` use the public npm registry. |
| `images/`, `videos/` | Starting photos (metadata-stripped copies), brand logos, `images/placeholder.svg`. |
| `favicon.svg`, `favicon-32.png`, `favicon.ico`, `apple-touch-icon.png` | Browser and home-screen icons. |
| `tools/make-test-token.mjs` | Makes a test key set and a signed test token for local admin testing. |
| `tools/test-local.sh` | Runs all automatic checks (unit + end-to-end) on a fresh local server. |
| `tools/test-unit.mjs`, `tools/test-api.mjs` | The checks that `test-local.sh` runs. |
| `../myImages/`, `../project/` | Next to this folder on the owner's Mac: original photos, notes and photo scripts. Never in git or on the site. |

### Local testing

1. Run `node tools/make-test-token.mjs --dev-vars`. It writes `.dev.vars` (git-ignored, local test values only: a test Access team, a test audience, a test admin email, the test key set and Cloudflare's public Turnstile test keys) and prints a signed test token. Run it with `--help` for the options (`--email`, `--expired`, `--aud`).
   The Turnstile test secret always passes; `2x0000000000000000000000000000000AA` always fails. `ACCESS_TEST_JWKS` is only honoured on `127.0.0.1` / `localhost`.
2. To run every automatic check in one go (stop any local server first): `bash tools/test-local.sh`.
3. Start the local server:

   ```
   npx wrangler dev --local --ip 127.0.0.1
   ```

   Open http://127.0.0.1:8787. Local D1 and R2 data live in `.wrangler/state`, and you can delete that folder to start fresh. Migrations run on the first request.
4. For the admin locally (no Access in front), send the token as the `Cf-Access-Jwt-Assertion` header, or set it as a `CF_Authorization` cookie for `127.0.0.1`.

To look at the live database (read-only query):

```
npx wrangler d1 execute fresheye-db --remote --command "SELECT id, position, visible FROM games"
```

### `/api/site` (same object as `window.FRESHEYE_DATA` in the page)

```js
{
  v: 1,
  source: "d1",              // "defaults" when the front end builds it from data/*.js
  settings: { brand, contact, seo, announcement, texts, trust, hero, party, hours, faq, steps, features },
  games: [ /* visible only, in position order */ ],
  packages: [ /* visible only, in order */ ],
  reviews: [ /* visible only, newest first, max 60 */ ],
  reviewForm: { enabled: true, siteKey: "…" },
  origin: "https://fresheyejo.com"
}
```

It's cached for 60 seconds (`Cache-Control: public, max-age=60`) and sent with `Access-Control-Allow-Origin: *`. The full shapes are in `CONTRACTS.md` §2 to §5.

### Database changes: `MIGRATIONS` are append-only

`worker/db.js` has a list called `MIGRATIONS`. The Worker runs any new entries by itself on the first request.
**Never edit, remove or reorder an existing entry.** To change the database, add a new entry at the end.

---

## 10. Pushing changes to GitHub from this Mac

**When do you need this? Almost never.** Changes made in the admin page don't need git at all. Git is only for changing the code or the starting files.

| Thing | Value |
|---|---|
| Key on this Mac | `~/.ssh/fresheye_deploy` (private: never share it) and `~/.ssh/fresheye_deploy.pub` (public: added on GitHub) |
| SSH shortcut | `github-fresheye` (in `~/.ssh/config`) |
| Remote (GitHub address) | `git@github-fresheye:FresheyeJo/fresheye.git` |
| Branch | `main` |
| Commit author | "Fresheye" with GitHub's no-reply address, set for this folder only, so no personal email appears on GitHub |

The key is a **deploy key**: it can only reach the `fresheye` repository and nothing else on GitHub.

### Steps

1. Open **Terminal** (Applications → Utilities → Terminal).
2. Go to the project folder:

   ```
   cd ~/Documents/Claude/fresheye
   ```

3. See what changed:

   ```
   git status
   ```

   Read the list. Nothing from `myImages/`, no `.dev.vars` and no file with keys or passwords should be listed.
4. Save and send the changes. Write a short note about what changed between the quotes.

   ```
   git add -A && git commit -m "Short note about what changed" && git push
   ```

5. **A push publishes the site.** Workers Builds picks it up by itself. Watch it in **Workers & Pages** → `fresheye`. The change is live in a minute or two.

### If something goes wrong

- **The very first push:** use `git push -u origin main`.
- **Test the key:** run `ssh -T git@github-fresheye`. It should answer "Hi FresheyeJo/fresheye! You've successfully authenticated…".
- **"Permission denied":** on GitHub, open the repository → **Settings** → **Deploy keys**. The key must be listed there with **Allow write access** ticked.
- **"Rejected" because GitHub has newer changes** (for example, you edited `wrangler.jsonc` on GitHub in step B): run `git pull --rebase`, then `git push`.
- **New Mac:**
  1. Make a new key:

     ```
     ssh-keygen -t ed25519 -f ~/.ssh/fresheye_deploy -C "fresheye deploy key"
     ```

  2. Add this to `~/.ssh/config`:

     ```
     Host github-fresheye
       HostName github.com
       User git
       IdentityFile ~/.ssh/fresheye_deploy
       IdentitiesOnly yes
     ```

  3. On GitHub, go to the repository → **Settings** → **Deploy keys** → **Add deploy key**. Paste the contents of `~/.ssh/fresheye_deploy.pub` and tick **Allow write access**.
