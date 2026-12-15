# Employee library setup and operation

## Local preview

Requires Node.js 22.13+ (24.15 recommended).

```powershell
npm ci
npm run build:render
npm start
```

Open `http://127.0.0.1:5180`. The server creates `.library-data/library.sqlite` on first start and generates a local administrator with ID `LIBRARY-ADMIN`. Its initial random PIN is printed once and saved in the ignored `.library-data/local-admin.txt`. Use that account to add employees, then change the PIN from the account button.

For development, `npm run dev` starts the frontend on 5180 and the API on 5181. `npm run build` preserves the Cloudflare build; `npm run start:cloudflare` presents it with the library API through 5180, with the local worker on 5182. Run one preview mode at a time.

## Employee features

- Employee ID + PIN/passphrase sign-in, with administrator-provisioned accounts and self-service PIN changes.
- Resume at the last PDF page or EPUB CFI position, including on another device using the same server. Open **My reading progress** from the library, reader or account panel for account totals, per-book progress, last-read dates and resume actions.
- Favorites, a separate private read-later list, personal finish-by targets, completed books, up to 100 bookmarks per book, and private notes. Download notes and bookmarks as a Unicode text file.
- Search titles, authors, descriptions and topics; filter by collection or personal shelf, or show only books with a free copy (**Available now**, shown when some books are lent); sort by title, recently added, last read, colleagues' rating (**Top rated**) or reading progress; grid/list views. Collections also appear as one scrolling row of shortcuts. The progress dashboard also filters all account books, in-progress or completed books, read-later books, unfinished personal targets and past targets. Sort by last read, progress, title or target date.
- **Book pages.** Selecting a book's title opens its page: cover, collection, format, language, the colleagues' average rating, whether a copy is free, the employee's progress, the description, and rows of more books by the same author and in the same collection. *Read*, *Add to favorites* and *Read later* work from there too.
- **Ratings and reviews.** Signed-in employees give a book 1 to 5 stars and can add a short review (up to 2,000 characters). Colleagues see reviews with the writer's first name and last initial, for example "Lena L."; a rating without text counts in the average but is not listed. Each employee has one review per book, which they can change or remove. Guests see averages on cards but not the reviews.
- **Suggest a book.** *Suggest a book* at the foot of the shelf, or *Suggest "…"* when a search finds nothing, asks the library to buy a title. The employee adds an optional author, link and reason, and sees if the library already has a match. Their suggestions are listed with the library's status (Received, Being bought, In the library, Not this time) and reply; a notice on the shelf says when the library answers. Up to 10 open suggestions per employee; one still marked Received can be withdrawn.
- **Yearly reading goal.** The chip beside the greeting sets how many books to finish this year (up to 365) and shows progress and pace. A book counts in the year it is marked completed.
- Original PDF rendering, zoom, text view, contents, direct page jumps and EPUB pagination. A page scrubber above the page buttons jumps to any PDF page or EPUB position; its bubble previews the destination before you let go.
- **Find in book** (Ctrl+F) searches the whole PDF or EPUB; **Whole page** fits a full PDF page on screen; swipe left or right to turn pages.
- **Page colour** in Settings: Light, Sepia or Night. Night darkens pages and every reader control for low light (PDF pages are shown with inverted colours); the choice lasts for the visit.
- Read aloud, pause/resume/stop, installed voices, speed and continuous narration. In PDF text view the sentence being read is highlighted and kept in view.
- Device-local saves queue while offline and sync automatically on reconnection. Status distinguishes device saves from confirmed server receipt. Conflicting changes from another device require choosing which copy to keep.
- Save shared books on a device for offline reading while signed in. Sign-in needs a connection. The bundled book supports guest offline reading after the app has been cached.
- Personal files stay in memory for the current visit. They are cleared on sign-out, and do not enter the shared catalog or the employee's saved record.
- Four minutes of inactivity shows a 30-second sign-out warning. Active narration prevents timeout. Sign-out clears the visible account, stops audio, removes personal imports and resets controls; account progress remains saved.

## How reading progress works

**My reading progress** belongs to the signed-in employee account. It summarizes books started, books the employee marked completed, read-later books and favorites, and shows each book's saved position, progress, last-read date and bookmark count. Resume, favorite and completion actions are available for currently available books. Guest visits and personal imported files do not create persistent account progress.

- **PDF pages opened:** coverage is the number of distinct pages successfully displayed divided by the book's total pages. Revisits, zoom changes and rerenders do not add another page. A direct jump counts the destination page, not the pages skipped. Tracking records pages opened, not how much text was understood or time spent reading.
- **EPUB reading position:** progress uses the furthest location reached. Moving backward keeps that progress while updating the saved resume location. EPUB percentages depend on the book's generated locations rather than screen page numbers.
- **Employee-marked completion:** use **Mark completed** when you consider the book finished, or **Mark in progress** to reopen it. Completion is independent of coverage and position; reaching the last page does not automatically complete a book, and marking completed does not invent pages or force progress to 100%.
- **Existing records:** saved PDF pages, EPUB locations, notes, bookmarks, favorites and completion flags are retained. Older PDF records show their saved position until new coverage tracking begins. Tracking then counts only pages opened from that point onward; earlier pages are not inferred from the old page number.
- **Archived books:** each account keeps its reading record and book details in the progress dashboard. Archived or missing books appear unavailable for resume, while their saved history remains. Restoring an archived book makes it available again without resetting progress.

The reader and dashboard distinguish **Saved on this device** from **Saved to your account**. Pending changes sync to the server when the connection returns. Server-confirmed records are loaded on the next sign-in with that employee ID; keep the tab open if device storage is unavailable and a save is still pending. Conflicting changes retain separate copies until the employee chooses one.

## Reading rhythm

While a shared book is open and in use, the reader counts reading time for the signed-in employee: the screen must be visible and touched, scrolled or typed on within the last two and a half minutes, or narration must be playing. Time is saved per book and per local calendar day, at least once a minute and whenever the book closes, the tab is hidden or the employee signs out. It follows the same offline queue and server confirmation as other progress; when two devices report the same day, the larger total is kept, so retried saves never double-count.

**My reading progress** shows the current streak (consecutive days with at least a minute of reading; it stays alive until the end of today), the longest streak, this week's reading time against last week, and reading days over the last 12 weeks. A calendar heatmap shades each day from light to dark blue by minutes read; hover or use the arrow keys for a day's exact time, or open **Show daily reading time** for a table. The library heading shows the streak once it starts. Reading time is private to the employee: administrators see no per-employee times. Guest visits and personal files are not counted.

## Personal reading plans

**Read later** is a private list for the signed-in employee, separate from favorites. Toggle it on a library card or in **My reading progress**. A book saved for later appears in the dashboard even if it has never been opened, without incrementing Books started or creating page coverage. Opening or completing a book does not automatically remove it from the list; use the toggle whenever you want to remove it.

For a book in the progress dashboard, choose **Set target**, enter a finish-by date, and choose **Save target**. **Cancel** leaves the saved date unchanged. **Change target** lets you edit it or use **Remove target** to clear it. These are personal goals, not dates assigned by an employer. They do not trigger automatic completion.

- **Upcoming or today** counts unfinished books with a target on or after the device's current local calendar date.
- **Past target** counts unfinished books with an earlier target. **With targets** includes both groups; sorting by Target date places the earliest date first.
- **Mark completed** preserves the date as part of the reading record and excludes the book from unfinished target counts. Marking it in progress restores its applicable target status. These labels do not claim that a book was finished before its target.
- Archived books retain their target and read-later choice. Those personal settings can still be changed or removed while the book remains unavailable to open.

Read-later choices and target dates follow the existing account save process: device-local changes queue offline, server receipt is confirmed separately, and confirmed choices return after the next sign-in. They are stored alongside progress, notes and bookmarks without changing the shared catalog.

## Notes and bookmarks

While a shared book is open, choose **My notes** to open your reading space. Notes save automatically as you type, with a 20,000-character counter and clear device/server save status. **Sync now** retries pending changes; account conflicts must be resolved from the library first.

Search bookmark names (and PDF page numbers), show only the current location, or sort by saved order, name or PDF page number. **Rename bookmark** provides Save name and Cancel without changing the saved location. Removing a bookmark exposes **Undo** for the most recent removal while this panel remains open; restoring it still respects the 100-bookmark limit. Saving the current location again is disabled when it is already bookmarked, and a location must finish opening before it can be saved.

**Download notes & bookmarks** creates a UTF-8 text download containing this book's title, author, current notes and all saved bookmark labels and locations. Japanese, Kannada and other Unicode text are preserved. The export includes current device changes even if they are waiting to sync, and downloading does not modify or clear the account record.

## Administration

Sign in as an administrator and choose **Manage library**. For a task-by-task walkthrough, see [the administrator guide](docs/ADMIN_GUIDE.md); for a one-page introduction to give employees, see [the employee quick-start](docs/EMPLOYEE_QUICK_START.md).

- Select/drop up to 100 PDFs/EPUBs per batch, at most 50 MB each by default (`LIBRARY_MAX_FILE_MB`, up to 512). When the server has Calibre, MOBI, AZW and AZW3 books are accepted too and converted to EPUB on upload; without it, the upload explains how to convert them first. A progress meter and individual results show processed, successful, waiting and failed files. A failed file does not discard successful uploads. Cancel remaining uploads, remove unsuccessful files or retry the batch; completed files are skipped and identical contents are deduplicated.
- Assign collection, author and language defaults to each batch. Edit title, author, collection, description, language and availability afterward.
- **Licence records.** Every upload records why Toyota may share the books:
  - Uploading needs the box confirming that Toyota owns the books, has a licence that allows sharing them with employees, or that they are out of copyright in India. An optional **Licence or source** note goes with it, for example "50-user licence from the publisher, invoice 1234".
  - The note can be changed in **Edit details**. It appears in the catalogue CSV export, and only administrators see it.
  - The activity log records the confirmation with each upload.
- **Covers.** In **Edit details**, *Upload image* replaces a book's cover with a JPEG, PNG or WebP picture (up to 20 MB; it is shrunk to a small JPEG in the browser), *Use the book's own* takes it from the PDF's first page or the EPUB's cover, and *Remove* goes back to the designed placeholder.
- Covers are created automatically for new uploads: the first page of a PDF, or the cover image inside an EPUB. They are made in the administrator's browser with the reader's own PDF/EPUB engines and stored as small JPEGs; an EPUB without a cover image keeps the designed placeholder. **Create missing covers** does the same for books already in the catalog. Covers are served only to signed-in employees, with long-lived cache headers; a cover that cannot load (for example offline) falls back to the placeholder.
- Archive and restore books. Archiving hides a book and its download endpoint without deleting its file or employee reading records.
- Search the catalog and combine availability, collection, format, language and metadata-quality filters. **Needs review** finds books missing a description or using an empty/General collection; the individual metadata filters isolate either case. Sort by title, recently added, reader count or collection. The overview shows total, available and archived books and the number of collections. Browse 25, 50 or 100 books per page; changing filters or page size returns to the first result page.
- Select up to 100 books across pages and filters to change collection, author/publisher or language, or archive/restore them together. Blank metadata fields preserve existing values. The table checkbox selects or deselects only the current page. Other page and filter selections are preserved; the panel reports counts for this page, other matching pages and outside the current filters. Bulk changes apply to the entire selection. Successful updates are deselected and failed books remain selected for retry.
- Export all current filtered results with **Export all results CSV**. The download includes matching books on every page, with book IDs, metadata, availability, reader counts, file sizes and added dates. UTF-8 with a byte-order mark preserves Japanese, Kannada and other Unicode text in spreadsheet applications; quoted cells and formula-like text are handled safely. Export is disabled until a current catalog has loaded and while changes are running.
- View the configured library file storage budget, used bytes and remaining capacity. Archived book files still count against the budget; archiving does not reclaim their storage. This is the app's book-file quota, not a measurement of the database's total disk usage.
- Add employees individually or import up to 200 from CSV with `employeeId,name,pin` and optional `role` (`employee` or `admin`). Quoted CSV and Unicode names are supported. Existing IDs retain their credentials.
- Search the employee directory by name or ID, filter by role and active/paused access, and browse 25, 50 or 100 employees per page. Changing filters or page size returns to the first matching page.
- Pause/reactivate access or reset a PIN. PIN resets and paused access revoke existing sessions. The signed-in administrator's own access cannot be paused through the directory.
- View reader counts per book. Private notes remain available only to their employee account.

### Content management

The same window has more tabs for running the library day to day (Lending has its own section below):

- **Home page.**
  - A welcome line under the greeting.
  - Up to 10 announcements. Each has a title, a message, a Standard or Important style, optional start and end dates, and an optional link that opens a book. Employees can dismiss an announcement; it stays dismissed on that device.
  - A **Staff picks** row of up to 24 books, with its own title and order. Archived or removed books cannot be saved as picks or links.
  - Changes are saved together as one version. If another administrator saved in the meantime, their version is loaded and nothing is overwritten.
- **Collections.**
  - Set the order collections appear in the filter and as shortcuts on the shelf.
  - Add a short description, shown when an employee chooses that collection.
  - Rename a collection, which moves all its books. Renaming onto an existing name merges the two.
- **Feedback.**
  - **Suggestions** from employees, newest first, with how many people asked for the same title. *Answer* sets the status, adds a reply the employee sees on their shelf, and, once the book is in the library, links it so they can open it from the notice. Choosing a book sets the status to *In the library*.
  - **Reviews** written by employees, filterable by low ratings or hidden reviews. *Hide* removes a review that breaks company policy from colleagues' view and from the average; its author still sees it. *Show* restores it.
  - Buy only books Toyota may lend or share, and record the licence when you add them.
- **Insights.**
  - Reading across the library for the last 7, 30 or 90 days: active readers, hours read, books started and finished, accounts that have not started a book, minutes read each day, the most-read books, and reading by collection.
  - Figures are totals only. The report never shows what an individual employee reads.
- **Activity log.**
  - Every administrator change, with who made it and when: books added, edited, archived, restored, given a cover or with the cover removed; accounts added, paused, restored or given a new PIN; home page saves and collection renames; lending changes and lending rules; reviews hidden or shown; suggestions answered. *Reviews and suggestions* filters to the last two.
  - Entries are kept for a year.

CSV example (replace the example PINs before using):

```csv
employeeId,name,pin,role
EMP-001,Aiko Tanaka,replace-with-private-pin,employee
EMP-002,Sudha,replace-with-another-pin,employee
```

## Lending

Some books have a limited number of copies: e-books Toyota has licensed for lending, and printed copies kept at a plant library. Built-in public-domain books are free for everyone and cannot be lent.

**For employees**

- A lendable book shows how many copies are free on its card, for example "1 of 3 copies available" or "Printed · All on loan · 2 waiting". Opening it shows a lending window instead of the reader.
- **E-books.** *Borrow* opens the book for the loan period (for example 14 days). It returns itself on the due date, and it can be returned early. When every copy is out, *Join waiting list* keeps your place; the book is lent to you automatically when a copy comes back, and a notice appears at the top of the library.
- **Printed books.** *Request a copy* sets a copy aside at the location shown for 3 days (or as the library sets). Collect it from the desk, where it is checked out to you, and return it there. If every copy is out, join the waiting list and the next free copy is set aside for you.
- *Renew* extends a loan by another loan period, up to twice by default, as long as nobody is waiting. Waiting places and uncollected copies can be cancelled.
- By default each employee can have 5 books on loan or set aside, and be on 5 waiting lists. *My loans* lists them with due dates, and **Borrowing history** below lists the last 100 returned, expired or cancelled loans with *Borrow again*.
- **Reminders.** A notice at the top of the library says when a loan is due within 2 days, is overdue, or a set-aside copy must be collected within a day, with *Renew* or *Read now*. Dismissing a reminder hides it on that device until the next one.
- Lent e-books cannot be saved offline: the server sends the file only to the current borrower.

**For administrators** (Manage library → Lending)

- **Lend an uploaded book**: choose a PDF or EPUB you uploaded, set the number of copies and the loan period, and record the licence or source. From then on only borrowers (and administrators) can open it. *Stop lending* makes it free to read again and ends its loans.
- **Add a printed book**: a catalogue entry with no file, with title, author, collection, number of copies, loan period and where the copies are kept.
- **Loans and requests**: copies set aside for collection (*Check out*), printed copies on loan (*Check in*), overdue loans and waiting lists, searchable by book or employee. *Lend at the desk* lends a free copy straight to an employee ID.
- **Lending rules** apply to every employee: loans per employee (1–50, default 5), waiting lists per employee (1–50, default 5), renewals per loan (0–10, default 2) and days to collect a printed copy (1–14, default 3). Changes apply to new requests and renewals; existing loans keep their dates.
- Every lending change, rule change, checkout and check-in is recorded in the activity log.
- Only lend books Toyota may lend: copies it owns, or e-books whose licence allows lending to its employees. Record the licence with each title.

## Built-in books

The library includes 2,655 public-domain books from Project Gutenberg.

- **Curated (161).** Chosen for their links to Toyota and for employees in India and Japan: manufacturing and management, inventors and engineers, machines and engines, looms and weaving, character and habits, leadership, writing, business, science, Japanese culture, Japanese-language originals, Indian classics, philosophy, classic novels, adventure and mystery, and short stories and poetry. Each has a written description and a designed cover image.
- **Wider catalogue (2,494).** Selected from Gutenberg's most-downloaded books (archived "Top 1000" lists from 2023 and 2024), its curated shelves (Harvard Classics, Best Books Ever, Nobel laureates, Classics of Literature), and its engineering, business, economics, mathematics, physics, chemistry and language shelves. They are sorted into collections such as Engineering & technology, History & politics, Biographies & memoirs, Science fiction & fantasy, Children & young readers, and Myths & folklore. Descriptions come from Gutenberg's subject headings, and covers are drawn by the app in the same style as the designed ones.
- **Left out.** The selection leaves out:
  - magazine issues and split volumes
  - reports and reference works
  - medical, religious and occult titles
  - duplicate editions
  - titles with offensive language
- **Copyright.** Every author, translator and editor listed died in 1965 or earlier, which makes the books public domain in India (the author's life plus 60 years) as well as in the United States.
  - Where an illustrator's dates are unknown or later, the text-only edition is used. Translations whose translators are not credited are left out.
  - *Steam, Steel and Electricity* (James W. Steele) has no recorded death date. It is kept because it was published in 1884, so its author would have had to live past 100 to die after 1965.
  - *Gas and Oil Engines* (1905) and *Tappet and Dobby Looms* (1926) were withdrawn, because their authors' dates could not be confirmed.
  - Check new additions the same way.
- ***The Toyota Way to Continuous Improvement*** (a commercial McGraw-Hill book) was removed from the library. Libraries that still list it archive it on startup, and employees' reading records for it stay. To offer it again, buy copies or a licence that allows sharing, then upload it (or lend it) with the licence recorded.
- **Shipped books.** 30 books ship in `public/books/library`; the rest are listed in `lib/bundled-books.json` with a Gutenberg number.
- **First open.** The first time someone opens a listed book, the server copies it unchanged from an official Project Gutenberg mirror, checks that it is a valid EPUB, and keeps it in library storage (the database, or `LIBRARY_BOOKS_DIR`). The illustrated edition is used when it is 3 MB or less, otherwise the text-only one.
- **Storage limit.** Copies are kept until they total `LIBRARY_CATALOGUE_CACHE_MB` (default 600 MB). After that, books are passed through from the mirror without being kept. Catalogue copies do not count against the upload storage budget.
- **Background copying.** In production, the curated books are copied in the background one at a time, starting a minute after startup and retrying failures with a growing delay. The wider catalogue is copied only when opened, unless `LIBRARY_PREFETCH_BOOKS=all` copies everything ahead (useful on a server whose internet access is limited). Set `LIBRARY_PREFETCH_BOOKS=0` to turn background copying off. `/api/health` reports `catalogue: { copied, total, curated, storedMb }`.
- **Catalogue updates.** On startup the server adds any built-in book missing from the catalogue, 100 at a time. It never re-adds or overwrites one an administrator has edited or archived, and it archives any built-in book taken off the list.
- **Guests.** Guests browse the built-in books from `/api/library/built-in`, so the list is not part of the app download. Books and covers load when needed rather than being stored on every device in advance.
- **Ordering.** Curated books are dated 1 January 2000 and the wider catalogue 1 January 1999. Under "Recently added", uploads come first, then the curated books, then the rest.
- **Sources.** Sources and licence notes for the curated books are in `public/licenses/public-domain-books.txt`. Every entry in `lib/bundled-books.json` links to its Gutenberg page.

## Large libraries

The library is sized for up to 10,000 books and about 100 employees reading at the same time on a modest server (4 cores, 32 GB memory, mirrored SSDs).

- **Book delivery.** Readers ask for books in byte ranges (the PDF reader uses 256 KB pieces), and the server sends only those bytes. Books stored in the database are read one megabyte at a time, so a large PDF never loads whole into memory.
- **Books on disk.** Set `LIBRARY_BOOKS_DIR` to a folder on persistent storage (for example `/srv/library/books`) and new uploads are saved there as files named by their SHA-256 digest, with only the details kept in the database. This keeps the database small and backups fast. Do not use it on hosts whose disk is wiped on redeploy, such as Render's free web service.
- **Moving existing books.** After setting `LIBRARY_BOOKS_DIR`, run `npm run library:move-books` with the same `DATABASE_URL` (or `LIBRARY_SQLITE_PATH`). It moves one book at a time and is safe to stop and run again. With PostgreSQL, run `VACUUM FULL library_books;` afterwards to return the freed space to the disk. Back up both the database and the books folder.
- **MOBI and Kindle books.** Install Calibre on the server. The library finds `ebook-convert` on the PATH, or set `LIBRARY_EBOOK_CONVERT` to its full path (on Windows, for example `C:\Program Files\Calibre2\ebook-convert.exe`). Uploads are converted one at a time, with a three-minute limit each. Books with copy protection (DRM) cannot be converted. A repeated upload of the same MOBI file is recognised before any conversion.
- **Catalogue.** Catalogue replies larger than 16 KB are compressed with Brotli or gzip, and carry an ETag, so a returning employee whose catalogue has not changed gets a short 304 reply. The offline copy of a very large catalogue keeps shortened descriptions if browser storage runs short.
- **Health check.** `/api/health` reports:
  - the database (`storage`) and where book files live (`files`: `database` or `disk`)
  - whether MOBI conversion is available (`convertsMobi`)
  - the space used by uploaded books (`uploadsMb`)
  - copies of the built-in books (`catalogue`: `copied`, `total`, `curated` and `storedMb`)
- **Behind a reverse proxy.** On a server where Caddy or nginx on the same machine forwards requests to the library, set `LIBRARY_TRUST_PROXY=1`.
  - The library then uses the employee address the proxy adds (`X-Forwarded-For`), so sign-in throttling applies to each person rather than to everyone at once.
  - The forwarded address is only believed for requests that come from the proxy on the same machine.
- **On-premise servers.** [deploy/onprem/README.md](deploy/onprem/README.md) installs the library on a Toyota server with PostgreSQL, book files on disk, HTTPS through Caddy, nightly backups and a restore script. [deploy/onprem/migrate-from-render.md](deploy/onprem/migrate-from-render.md) moves an existing library there.

## Persistent storage and security

The backend uses SQLite locally and PostgreSQL in production with the same schema. By default, uploaded book bytes live in the database and survive service restarts and redeploys; on a server with its own disk, `LIBRARY_BOOKS_DIR` stores them as files instead (see Large libraries below). Default upload storage budget: 1 GB. Set `LIBRARY_MAX_BYTES` to fit the capacity of the chosen database. The administration storage meter reports this book-file budget; leave space for database records, indexes and backups when choosing it. Notes are limited to 20,000 characters. Local data, credentials and environment files are ignored by Git.

Production requires `DATABASE_URL`; first startup also requires `LIBRARY_ADMIN_ID` and `LIBRARY_ADMIN_PIN` (at least 6 characters). Optional `LIBRARY_ADMIN_NAME` names the initial administrator. The production server refuses ephemeral SQLite. PostgreSQL TLS options belong in the connection URL; the app does not disable certificate verification.

On a Toyota server, follow `deploy/onprem/README.md`. On Render (the interim host), use `render-library.yaml` for the employee backend. The original `render.yaml` retains the legacy static service and sets `LIBRARY_REDIRECT_URL` to forward visitors to the employee library. See `RENDER.md`. Local commands do not provision cloud resources.

The server sends the app shell with a Content Security Policy (no plug-ins, no framing by other sites, same-origin connections only), plus `Permissions-Policy`, `Cross-Origin-Opener-Policy` and, in production, HSTS. Hashed `/_next/static` bundles are cached for a year as immutable; the app shell, service worker and offline manifest revalidate on every load using ETags. Text assets are compressed with Brotli or gzip once per file version and kept in memory, and book files support byte ranges so PDFs can start rendering before the whole file arrives.

Sessions use hashed random tokens, HttpOnly/SameSite cookies, server-side role checks and PINs hashed with scrypt. Incorrect sign-ins are rate-limited. This is an administrator-managed directory; it does not verify identity against Toyota HR or corporate SSO. Administrators must provision authorized IDs and distribute initial PINs privately. Corporate SSO can be connected when its provider is known.

Signing into a different account in another browser tab clears the previous account from its tab. Saves are bound to that tab's account ID so stale tabs cannot overwrite another employee's progress.

Back up the database regularly: on a Toyota server, `deploy/onprem/backup.sh` saves the database and book files nightly, and `restore.sh` brings them back. To back up local SQLite, stop the preview and copy `.library-data` (including any WAL files). Browser storage contains offline copies and unsynced changes; clearing it does not remove records already received by the server. Queued changes belong to the account's immutable database ID and only resume syncing when that account signs back in.

## Verification

```powershell
npm test
node node_modules/typescript/bin/tsc --noEmit
npm run lint
npm run build:render
npm run build
npx playwright install chromium --only-shell
npm run test:browser
```

To run the browser checks with an installed Edge or Chrome instead of downloading Chromium, set `PLAYWRIGHT_CHANNEL` first, for example `$env:PLAYWRIGHT_CHANNEL="msedge"; npm run test:browser`. GitHub Actions runs the server tests, type check and lint on every push and pull request, and a second job builds the app and runs the browser checks in Chromium; their screenshots are kept for 7 days as the `browser-screenshots` artifact.

Server checks use isolated temporary data. Static-file checks cover cache headers, ETag revalidation, Brotli/gzip compression, byte ranges, the not-found page and path traversal. Reader checks cover whole-page scaling, swipe detection and case/whitespace-insensitive search in English, Japanese and Kannada. Progress and catalog checks cover unique-page accounting, retained account records, personal target validation and backward compatibility, filtering, pagination, selection limits, and Unicode CSV/text output. Browser checks use an in-memory database and synthetic PDF/EPUB books; they verify upload/login/progress/offline workflows, rating a book and suggesting one, whole-page fitting, swipe page turns, PDF and EPUB search, and the one-row phone toolbar, and save screenshots in the ignored `outputs/employee-library` folder. Layout checks cover 1920×1080, 1366×768, 1280×720, portrait and mobile. Build the Render frontend before browser checks.
