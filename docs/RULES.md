# Rules of the calculations

- **Duration:** from start to end, in whole seconds. The screen shows hours and whole minutes ("1h 30m"); the seconds it leaves out still count. That is why the days of a week, or the periods of a project, can show a minute less than their total.
- **Value of an invoice:** the seconds of the billable entries of the period are added, turned into hours with two decimals, and only then multiplied by the price (half a hundredth and half a cent go up). Three entries that add up to 3 h 00 min 53 s are 3.01 h, which at 50 € are 150.50 €. When the entries of a period have different prices, each price makes its own calculation.
- **One entry by itself** is worth the same calculation: 1h 20m is 1.33 h. Adding the entries one by one, or the lines of the CSV file, can give a small difference from the total. The screen and the file say so. The seconds in the file do add up.
- **Total of a project:** the sum of its periods, each already rounded, and of the hours outside them, which are in no invoice.
- **Day, week and month:** one calculation for each project and price, with the hours on screen. A month that touches two periods, or hours inside and outside a period, can differ from those invoices by about 0.01 h. For the same reason, creating or deleting a period can change the total of the project by that much.
- **Values are never stored:** they are always calculated from the hours, also in invoiced periods. If a version changes these rules, the hours stay the same and the value shown can differ from an invoice sent before.
- **Day of an entry:** the one in the person's time zone when it was made. It stays, even if the person changes time zone later. An entry is never longer than its day: work past midnight becomes one entry per day, each with the price of its own day.
- **Clock changes:** what counts is the time that really passed. A night when the clock goes back has one hour more.

## Billing periods

- They have a start and an end (both included) and a price. In a project they never overlap; gaps are allowed.
- An entry belongs to the period its day falls in, and keeps the price it was saved with.
- **Changing the price** of a period changes all its entries.
- **Changing the dates** changes the price only of the entries that come in. Those that were already inside, and those that leave, keep theirs.
- **Moving an entry** to another period or project gives it the price there. Moving it within the same period, or from outside every period to outside every period, keeps its price. The dialog shows the price before saving.
- **Hours outside any period** count in the project and in the day, week and month, but in no invoice. A new one gets the price of the closest period before it or, without one, of the first.
- **Stretching a period over the next or the previous one** shortens that one, after showing what changes. A period is never swallowed whole, and an invoiced one is never touched.
- **Stopping the timer saves what is on screen.** The description, the project and "billable" go in the same request as the stop. If any of them cannot be saved, the timer keeps running and the screen says why.
- **The timer ends when Stop is pressed**, not when the request reaches the server. The server accepts at most 2 minutes of delay, and never a time in the future.
- **When an answer is lost, the screen shows what was saved.** If the server does not answer in 20 seconds, the screen says it could not confirm and shows what is saved. Sending the same form again does not create a second entry or project; with other values, the screen says they were not saved. Stopping a timer that had been stopped before says so.
- **What you confirm is what is saved.** If another tab or device changed the project, the period, its hours, the entry, its price or the timer meanwhile, nothing is saved and the screen says so. The same when deleting, and when marking a period as invoiced. The invoice file always has the current hours; if the screen was behind, it says so.
- **An invoiced period is closed:** nothing in it is created, changed, moved or deleted until it is reopened. A period can only be invoiced after it ends.
- **The next period** can be created by itself: it starts the day after, lasts a month and has the same price. Archived projects do not create any.
- **When a change to a period leaves room for the next ones**, they are created at once, shown before you confirm, and their hours take their price. The result is the same as creating them by hand.
- **Periods created by themselves later** (a month begins, the option is turned on, a project is reopened) do not change the price of hours already saved. The screen says how many have another price.
- **Using the price in every entry** is a switch in the period, there when some entries have another price. It is the only way, besides changing the price, to change entries that were already inside.
- **Deleting a period** keeps its hours, outside any period, with the price they have.
