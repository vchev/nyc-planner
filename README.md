# NYC holiday week planner

A booking page for Dec 26 – Jan 4. Friends open the link and book with no account. You get an email the moment they do. Your owner view (Requests, Calendar, Ideas) is locked behind a password, and the backend checks that password before allowing any change.

- `index.html` is the whole website. It goes on GitHub Pages.
- `apps-script/Code.gs` is the backend. It runs free in your Google account, stores the bookings, and sends the emails.

About 15 minutes, once.

## 1. Create the backend (Google Apps Script)

1. Go to https://script.google.com and click **New project**. Name it "NYC planner".
2. Delete what's in `Code.gs`, paste in everything from `apps-script/Code.gs`, and click **Save**.
3. Click **Project Settings** (the gear) > **Script properties** > **Add script property**. Add these:
   - `ADMIN_KEY`: a password only you know, at least 6 characters. You'll use it to unlock your owner view.
   - `OWNER_EMAIL`: the email where new requests should go.
   - `OWNER_NAME`: optional. Defaults to Vanessa.
   - `SITE_URL`: leave this out for now. You'll add it in step 4.

## 2. Publish the backend as a web app

1. Click **Deploy** > **New deployment**. Click the gear next to "Select type" and choose **Web app**.
2. Set **Execute as** to **Me**, and set **Who has access** to **Anyone**. That second setting is what lets friends book without signing in.
3. Click **Deploy**. Google asks you to authorize. Choose your account, then **Advanced** > **Go to NYC planner** > **Allow**. It needs permission to send email from your Gmail, for the notifications.
4. Copy the **Web app URL**. It ends in `/exec`.

## 3. Connect the page

Open `index.html` and find this line:

```
const API=window.PLANNER_API||'PASTE_YOUR_WEB_APP_URL_HERE';
```

Replace `PASTE_YOUR_WEB_APP_URL_HERE` with your Web app URL and keep the quotes.

## 4. Put it on GitHub Pages

1. On GitHub, click **New repository**. Name it, for example, `nyc-planner`, set it to **Public**, and create it.
2. Click **Add file** > **Upload files**, drag in `index.html`, and click **Commit changes**.
3. Go to **Settings** > **Pages**. Under "Build and deployment", choose **Deploy from a branch**, then **main** and **/ (root)**, then **Save**.
4. After about a minute, your site is at `https://YOUR-USERNAME.github.io/nyc-planner/`.
5. Optional: go back to Apps Script and add a `SITE_URL` script property with that address, so emails link to the planner.

## 5. Use it

- **Friends:** text them the site address. They pick a day, a time and a plan, or switch to **Invite her** for a party. They can add their email to hear your answer.
- **You:** open the site address with `#owner` on the end, for example `https://YOUR-USERNAME.github.io/nyc-planner/#owner`, and enter your `ADMIN_KEY`. Your phone remembers it after that. To sign out, use the link at the bottom of the Ideas tab.
- **New requests** email you right away. Approve or decline in the Requests tab. If the friend left an email, they're emailed your answer automatically. A ready-made text is also copied for you to send.

## Good to know

- **Who sees what:** anyone with the link sees open and taken times and your idea list. They never see other people's names, notes or emails. Only you, with the password, can see who booked or change anything.
- **Time blocks:** each day has Breakfast (8–11am), Lunch (11:30–2), Afternoon (2–5:30), Dinner (6–9pm) and Late / drinks (9pm–late). Friends can book one block or a connected stretch, like lunch through afternoon.
- **Changing the backend later:** if you edit `Code.gs`, use **Deploy** > **Manage deployments** > edit (pencil) > **New version**. That keeps the same URL.
- **Email limit:** Google lets a free account send about 100 emails a day, which is plenty here.
- **Starting fresh:** in Apps Script, go to **Project Settings** > **Script properties** and delete the `item:` entries.
