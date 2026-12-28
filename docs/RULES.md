# Rules of the calculations

- **Duration:** from start to end, in whole minutes. Seconds left over do not count.
- **Value of an entry:** minutes × price per hour ÷ 60, rounded to the cent (half a cent goes up). Entries that are not billable are worth zero.
- **Totals** add the entries already rounded. That is why every view and the CSV file give the same number.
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
