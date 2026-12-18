# Flight Quotation Generator

A browser app for travel sales teams. Type in a flight quotation or scan itinerary screenshots, check the live preview, and copy text that is ready for WhatsApp or email.

- Everything runs in the browser. There is no server, database, login, AI service or paid API.
- Screenshots are read on the user's own computer and are never uploaded.
- Typing, scanning and pasted GDS text all fill the same form, so there is one set of rules and one output format.

## Use it

Once the app is online (see [Put it online for free](#put-it-online-for-free)), the team only needs the link. Nothing has to be installed. It works in any current Chrome, Edge, Firefox or Safari, on a computer or a phone.

The steps below are only for running it on your own computer, to try changes before they go online.

## Install and launch on your computer

### 1. Install Node.js (once)

Download the **LTS** version from [nodejs.org](https://nodejs.org) and install it with the default options. The app needs Node.js 20.19 or newer.

To check it worked, open a new PowerShell window and run:

```powershell
node --version
```

### 2. Get the code (once)

The repository is private, so you need a GitHub account that has been given access. Ask the owner to add you under **Settings > Collaborators**.

With Git installed:

```powershell
git clone https://github.com/samimuhtasim/flight-quotation-generator.git
cd flight-quotation-generator
```

Without Git: on the [repository page](https://github.com/samimuhtasim/flight-quotation-generator), click **Code > Download ZIP**, unzip it, then open PowerShell in that folder.

### 3. Install the app's packages

```powershell
npm install
```

Run this the first time, and again after getting a newer version of the code.

### 4. Launch it

```powershell
npm run dev
```

Open http://localhost:5173 in your browser. To stop the app, press `Ctrl+C` in the PowerShell window. Next time, only step 4 is needed.

### If something goes wrong

- **`npm` is not recognized:** close PowerShell and open a new window after installing Node.js.
- **"running scripts is disabled on this system":** type `npm.cmd` instead of `npm`, for example `npm.cmd run dev`, or use Command Prompt instead of PowerShell.
- **Port 5173 is already in use:** another copy is already running. Use that one, or close it first.

### Other commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the development server |
| `npm test` | Runs all tests, including real OCR on the sample screenshots |
| `npm run typecheck` | Checks types only |
| `npm run build` | Checks types and writes the finished site to `dist` |
| `npm run preview` | Serves `dist` locally |

## Put it online for free

The app is a folder of static files with no server, so free static hosting is enough.

### Recommended: Cloudflare Pages, connected to this repository

Free, allows business use, has no bandwidth limit, and publishes a new version on its own every time `main` changes on GitHub.

1. Create a free account at [dash.cloudflare.com](https://dash.cloudflare.com/sign-up). No domain is needed.
2. Go to **Workers & Pages > Create**, choose **Pages**, then **Connect to Git** (the option may be labelled **Import an existing Git repository**).
3. Connect your GitHub account and allow access to this repository only.
4. Use these build settings:

   | Setting | Value |
   | --- | --- |
   | Production branch | `main` |
   | Framework preset | None |
   | Build command | `npm run build` |
   | Build output directory | `dist` |

   The `.nvmrc` file tells Cloudflare to use Node.js 22. If a build fails with a Node.js version error, add an environment variable `NODE_VERSION` with the value `22`.

5. Click **Save and Deploy**. After about two minutes the site is live at `https://<project-name>.pages.dev`. Share that link with the team.

**Updating:** push to `main`. Cloudflare rebuilds and publishes it in about two minutes. Everyone gets the new version the next time they open or reload the page. A push to any other branch gets its own preview link, so a change can be tried before it reaches the team.

**Going back:** in the Cloudflare project, open **Deployments**, pick an earlier one and choose **Rollback**.

### Optional: only your team can open it

Anyone with the link can open the app. It stores nothing on the server, so the link alone does not expose any quotation. To limit it to company email addresses anyway, use Cloudflare **Zero Trust > Access**, which is free for up to 50 users. Add an application for the `pages.dev` address and a rule that allows your company's email domain. People then get a one-time code by email before the app opens. Cloudflare may ask for a payment card when you turn Zero Trust on, even on the free plan.

### Other free options

- **Netlify:** import the repository. `netlify.toml` holds the settings. The free plan has a monthly allowance of credits, and each production deploy uses part of it, so frequent updates can use it up. [Netlify Drop](https://app.netlify.com/drop) also takes a dragged `dist` folder with no GitHub connection.
- **GitHub Pages:** free only when the repository is public, unless you pay for GitHub. In the repository settings, set Pages to use GitHub Actions, then run the **Deploy to GitHub Pages** workflow from the **Actions** tab.
- **Vercel:** `vercel.json` holds the settings, but its free Hobby plan is for personal, non-commercial use only. A business tool needs the paid Pro plan.
- **Any other host:** run `npm run build` and upload the contents of `dist`. Use HTTPS, because browsers only allow direct clipboard access on secure pages.

Asset paths are relative, so the same build works at the top of a domain or in a sub folder. Free plan limits change from time to time, so check the host's pricing page before relying on them.

**The link is shared, the data is not.** Everyone who opens the link uses the same application, but drafts and settings stay in each person's own browser. To hand a quotation to a colleague, use **Save to File** and send them the file. They open it with **Open File**.

## Using it

- **Scan or Paste Itinerary** takes screenshots, text copied from a GDS or an airline site, or both. Ctrl+V works anywhere on that screen.
- **Fare** works the prices out from the base fare and tax, as on the team's FlightCalc sheet. Pick the discount with the 2% to 7% buttons. Before discount is base fare plus tax. After discount is (base fare x (1 - discount) + markup + tax + 0.3% AIT on base fare and tax) x (1 + card machine charge). The margin over the net discount shows on the form, never in the quotation. **Type the prices** is there for prices worked out elsewhere.
- **Transits** are printed between connecting flights, for example "Transit in Doha for 2 hours 45 minutes". They can be switched off under "What to show in the quotation".
- **Dark mode** follows the computer's setting. The moon and sun button in the header switches it.
- **Settings** holds the bold style, the starting discount, and **Load Example Quotation** to see a finished one.

## Try it

- **Settings > Load Example Quotation** fills in a complete round trip with a connection each way.
- **Scan or Paste Itinerary > Try Sample Screenshots** loads six screenshots in mixed order: two departure flights, two return flights, baggage and fare.
- `public/samples` also has a dark GDS screen with weekday names (`gds-ethiopian.png`), a Sabre screen (`gds-sabre.png`), a timeline with no year (`timeline.png`), a draft to open (`sample-draft.json`) and its finished text (`sample-quotation.txt`).
- `fixtures/html` has the pages the sample screenshots were made from.

## How scanning and pasting work

1. **Prepare.** Rotation and crop are applied. The image is enlarged, turned grey, given full contrast, and flipped if it is a dark theme. Pasted text skips this and the next step.
2. **Read.** Tesseract reads each image at two sizes, because each size misses words the other one catches. If the two readings disagree, the value is flagged.
3. **Understand.** Fixed rules, with no AI, find flights, passengers, baggage, fares and conditions from the words and their positions. They cover Sabre, Galileo and Amadeus lines, graphical GDS screens with weekday names and "5:25 PM" times, and booking site cards. Screenshots and pasted text go through the same rules.
4. **Year.** A date with no year takes it from the weekday printed beside it (30JAN SAT is 30 January 2027). Without a weekday, the next date on the calendar is used. The year can still be changed on the review screen.
5. **Order.** Flights are sorted by date and by how the airports connect, not by upload order. One screenshot can hold both directions. An uncertain order has to be confirmed.
6. **Review.** One line says whether anything needs checking, and a preview shows what the quotation will say. Values that need a look are marked **Please check**, with the text they came from. Conflicts between screenshots must be settled first.
7. **Confirm.** Only **Confirm and Fill In Quotation** changes the form. If the form already has details, the user chooses what to keep.

### OCR files

`npm run dev` and `npm run build` copy the Tesseract worker, engine and English language file from `node_modules` to `public/ocr`. The app loads them from its own address, never from a CDN. A first scan downloads about 7 MB, then the browser cache is used.

To copy them again by hand, run `npm run ocr:assets`.

## Structure

| Folder | Contents |
| --- | --- |
| `src/types` | The quotation and OCR data models |
| `src/data` | Airports, airlines and the sample quotation |
| `src/lib` | Formatting, fares, baggage, routes and validation. Plain functions with no React |
| `src/ocr` | Image preparation, Tesseract, parsers, ordering, review model, and filling the form |
| `src/state` | App state, draft storage, the draft file format and settings |
| `src/components` | The interface, grouped into `form`, `preview`, `drafts`, `ocr` and `ui` |
| `tests` | Quotation, parser, draft and OCR tests |

Some useful places to start:

- **Output wording:** `src/lib/quotationFormatter.ts` is the only place that builds quotation text.
- **Predefined conditions:** `src/lib/conditions.ts`.
- **Airports and airlines:** `src/data`. Users can always type a place that is not in the list.
- **Shared drafts later:** drafts go through the `DraftRepository` interface in `src/state/draftRepository.ts`. Write a second version that talks to a database and pass it to `AppProvider`. The rest of the app does not change.

## Known limits

- **Airport and airline codes** were typed in from general knowledge and not checked against an official source. Check unfamiliar codes before sending a quotation.
- **Scanning** reads English text. Blurred, photographed or heavily styled images give weaker results, so always check the review screen.
- **Unusual layouts** may be read only in part. The app says so when it finds an incomplete flight.
- **Accelya and XBE** text has not been tested yet, because no sample was available. Their lines go through the same rules, so they may work, but check the review screen.
- **Drafts** keep the text and values from a scan, but not the image files. Clearing the browser's site data deletes drafts, so save the ones that matter to a file.
- **Baggage** has a departure and a return allowance. Multi city trips use one allowance for the whole trip.
- **Bold text** uses `**text**` by default ("Most apps"). Choose WhatsApp in Settings for `*text*`.
- **Flight times** are used exactly as entered, in each airport's local time. The app does not convert time zones or check schedules.
