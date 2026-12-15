# Toyota Employee Library: administrator guide

This guide walks through running the library day to day. For every option in detail, see [EMPLOYEE_LIBRARY.md](../EMPLOYEE_LIBRARY.md); for the server itself, see [the on-premise guide](../deploy/onprem/README.md). Give employees [the quick start](EMPLOYEE_QUICK_START.md).

Sign in with an administrator account and choose **Manage library**. Every change you make there is recorded in the **Activity log**, with your name and the time.

## 1. First day

1. **Add employees** (Employees tab). Add people one at a time, or import a CSV with `employeeId,name,pin` and an optional `role` (`employee` or `admin`), up to 200 per file. Give each person their PIN privately and ask them to change it (their name at the top right → **Change PIN**).
2. **Add a second administrator**, so the library never depends on one person.
3. **Set up the home page** (Home page tab): a welcome line, an announcement introducing the library, and a few staff picks. Save once; it is one version.
4. **Order the collections** (Collections tab) so the most useful come first, and add a one-line description to each.
5. **Set the lending rules** (Lending tab → Lending rules) if the defaults don't suit: 5 loans and 5 waiting lists per employee, 2 renewals per loan, 3 days to collect a printed copy.

## 2. Adding books

The library already holds more than 2,600 public-domain books. Add only books Toyota may share with its employees.

1. **Book catalog tab**: drop up to 100 PDF or EPUB files on **Drop books here or choose files** (MOBI and AZW too, when the server has Calibre). Choose the collection, author and language they share.
2. **Tick the licence confirmation**, and in **Licence or source** say why Toyota may share them, for example "Bought for the plant library, invoice 1234" or "50-user licence from the publisher". Then choose **Upload**.
3. Covers are made automatically. To change one, open **Edit details** on the book: **Upload image** or **Replace image** (JPEG, PNG or WebP), **Use the book's own**, or **Remove**.
4. Fill in the **description** in Edit details. Books without one show under the **Needs review** filter.

To take a book away without losing anyone's progress, **Archive** it. **Restore** brings it back.

## 3. Lending

Use lending for e-books whose licence limits the number of readers, and for printed copies.

- **Lend an uploaded book**: Lending tab → choose the book, set the copies and loan period, and record the licence. Only borrowers can then open it.
- **Add a printed book**: title, author, collection, copies, loan period and where the copies are kept, for example "Plant library, shelf B3".
- **At the desk**:
  - **Check out** a copy when an employee collects it.
  - **Check in** a copy when it comes back.
  - **Lend at the desk** lends a free copy straight to an employee ID.
- **Overdue** loans are listed with the borrower. E-books return themselves; printed copies need a reminder from you.

Employees see a reminder in the library when a loan is due within 2 days, is overdue, or a set-aside copy must be collected within a day.

## 4. Every week

1. **Feedback tab → Suggestions.** Answer each new one:
   - **Being bought**, with a reply such as "Ordered two printed copies, arriving next month".
   - **Not this time**, with a short reason.
   - **In the library**, once it's added. Link the book so the employee can open it straight from the notice.

   "3 asked" means three people want the same title.
2. **Feedback tab → Reviews.** Read new reviews, especially *1 or 2 stars*. **Hide** any that break company policy; the author still sees theirs, and it stops counting in the average. **Show** undoes it.
3. **Lending tab.** Check out copies waiting to be collected, check in returns, and follow up overdue printed copies.
4. **Insights tab.** See how many people are reading, the most-read books and collections, and accounts that haven't started a book. Figures are totals only; the report never shows what one person reads.
5. **Home page.** Refresh the staff picks and remove announcements that have run their course.

## 5. Employee accounts

- **Forgotten PIN**: Employees tab → **Manage access** on their row, enter a new PIN, and **Save access**. Give the new PIN privately. This signs the person out everywhere.
- **Locked out**: after 8 wrong PINs for one ID, sign-in for that ID stops for 15 minutes. Wait, or reset the PIN.
- **Someone leaves**: **Manage access**, clear **Employee access is active**, and **Save access**. Their reading record is kept, and access can be turned back on.

## 6. Copyright checklist

- Upload only books Toyota owns, has a licence to share with employees, or that are out of copyright in India.
- Record the licence or source on every upload, and on every lent title.
- Lend no more copies than the licence or the shelf allows.
- When buying a suggested book, check that its licence allows the use you intend before you add it.

## 7. Backups and the server

The server team keeps nightly backups of the database and the books folder, and a restore drill should be done each quarter. See [backup and restore](../deploy/onprem/README.md). If the library is unreachable, contact the server team with the time it stopped and what you saw.
