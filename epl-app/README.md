# Echo Play Live — member app

A phone web app for Echo Play Live's band members and crew: upcoming shows,
show details, the song library and setlists, the availability calendar and
blackout dates. All data
lives in the Echo Play Live Airtable base; the app reads it live, so what
members see is what Airtable says.

Management (booking, setlist building, money) stays in Airtable. This app
deliberately has none of it.

## How sign-in works

Each person has a personal link: `https://echo-play-live.vercel.app/m/<token>`.

- The token is the **App Token** field on their MEMBERS or CREW record. The
  ready-to-send link is in the **App Link** field next to it.
- People open their link once and add it to their home screen.
- To cut someone off, or replace a link that got shared, change or clear their
  App Token in Airtable. The old link stops working immediately.
- The bare address (`/`) only says to use your personal link.

## What the app sends to a person

Only the fields listed in [`lib/visibility.js`](lib/visibility.js) ever leave
the server. Members and crew see confirmed shows (and past completed ones),
bandmates' and crew phone numbers, venue logistics, setlists and blackout
dates. They never see emails, pay, rates, show finances, tokens or private
contact details. Inquiries and cancelled shows stay in Airtable, and so do
holds, with one exception.

**Dates on hold.** A member sees the holds they're listed on (SHOWS with
**Status** "Hold" and their name in **Members Playing**) in a separate "On
hold, not booked" list on the Personal calendar. They get the date, band and
venue only, and a count for each month ("2 booked, 1 on hold"). Holds never
join the show lists or the month calendar; Home only says how many still need
an answer. Clear a hold that's gone dead in Airtable, or it stays on the
list. The code is `lib/holds.js`.

## Hospitality

Every upcoming show lists what the venue gives the band: the tab, green room,
parking, merch table and guest list. Anything blank says so ("No band tab
provided"). Hotel rooms are listed only out of town, which is any venue whose
**Market / Region** isn't DFW, or when **Hotel Rooms** is filled in. The tab
also shows at the top of the show page and on the show-day card. Past shows
only list what was filled in. The code is `lib/hospitality.js`.

- **Band Tab**, **Band Tab Budget** and **Band Tab Details** are on both
  VENUES (the usual deal) and SHOWS (this show only). Anything filled in on
  the show replaces the venue's deal as a whole; "No tab" turns it off.
- **Green Room** and **Parking Notes** are on VENUES, so they're the same for
  every show there. **Merch Table Provided**, **Guest List Spots** and
  **Hotel Rooms** are on SHOWS.
- The Show Sheet page in Airtable edits all of these and follows the same
  rules in its own code, so change both together.
- The tab's dollar amount is the one money figure besides the ticket price
  that members and crew see.

## Who can play what

Members say yes or no to each hold, and to any confirmed show they're on.
**SHOW ANSWERS** is a log: every answer is a new row with its date, so
nothing is overwritten. A person's latest row for a show (by **Answered**) is
their answer now. The code is `lib/answers.js`.

- When someone tells Evan another way, add a row: Show, Member, Answer,
  Answered (when they said it) and Told By. The app shows it to them as
  "You said yes by text on Dec 20".
- **Alert** is written by the app when Evan should know straight away: any
  no, a blackout date that lands on a confirmed show or one they'd said yes
  to, and a change back to yes. The Airtable automation "Show answer alert"
  emails every row that has one, with the alert as the subject. Leave it blank
  on rows you add yourself.
- Saying yes also opens up that day if they were blacked out.
- Each member is sent only their own answers. Crew aren't asked.
- The app looks the columns up by name, so don't rename them.

If you rename a field in Airtable that appears in `lib/visibility.js`, update
the name there too, or that table will fail to load (the app shows a banner
naming the table).

## Practices and who knows which song

Two tables in Airtable feed the newer features:

- **PRACTICES**: one row per practice (band, date, start/end, location,
  status, setlist to run, members needed, notes). Add them in Airtable; mark
  a skipped week **Cancelled** rather than deleting it, and the app shows it
  as called off. Leave "Members Needed" empty to mean the whole band.
- **SONG KNOWLEDGE**: one row per member per song (Know it / Learning / To
  learn). Members set their own answers in the app; the app writes the
  Entry and Key columns, so leave those alone.

## The Songs tab

A Library / Setlists switch. The library is built from SONGS:

- A band's songs are the ones whose **Performed By** links to it, plus any
  song on one of that band's setlists. Songs with **Show Status** "Dead" are
  left out of the band lists and show as Retired in the full catalog.
- **Full catalog** is every song in SONGS (about 1,200). It loads from
  `/api/songs?scope=catalog` only when someone opens it, so the first load
  stays small.
- Two filter buttons, **Band** and **Status**, each open a sheet of choices
  with song counts. Band includes "My upcoming sets" (songs on your next
  shows' setlists) and Full catalog.
- The list groups to suit the band choice: one band by tuning, several
  bands by band, the full catalog A–Z. Each row shows your mark (a dot),
  the title and artist, and a colour-coded tuning badge; key, BPM and the
  rest are on the song's page. Tunings are named from their notes
  (`D.A.D.G.B.E` → Drop D) and coloured in `lib/derive.js` (standard
  tunings cool, drop tunings warm; colours in `styles/globals.css`).
- Who knows a song is listed only at the bottom of its page; setlists and
  song lists don't show it.
- A song's page adds band status, album / year / time signature / shorthand,
  and **Lyrics**, fetched one song at a time from `/api/songs?id=`.

## Needs you, and getting through it

Home lists what's waiting on a person: a conflict, dates on hold, a missing
photo, a song vote. When they clear the last one, Home celebrates once, the
next time they're on it (`components/CaughtUp.js`). It doesn't play again until
something new comes in and is cleared too. It has to be earned: a vote that
closed unfinished, or a hold Evan let go, doesn't count, and nothing plays while
offline or when part of the data didn't load (`lib/caughtUp.js`). The phone
keeps track of it, so nothing is stored in Airtable.

## The hidden game

Seven quick taps on the next show's date on Home open Battle of the Bands. On a
show day the card has no date, so the words "Show day" do the same. Nothing in
the app mentions it.

The game is plain files in `public/botb/` and runs in a frame on top of the app
(`components/SecretGame.js`), so none of its 15 MB loads until someone finds it.
It needs a signal. Best times stay on the phone, and nothing goes to Airtable.
The page tells the app when it has started and when someone taps Back to the app.

## Song votes

A band votes on songs under Songs → Vote. Members in the vote score each song
1 to 5, and **Rankings** shows how the songs are doing at any time. When voting
closes, the same place shows the final ranking. Nobody else sees the tab.

Songs start out shuffled, differently for each member, so the same ones aren't
always scored last. Members can sort them A to Z, by artist or by album instead
(`lib/voteSort.js`); a tribute band's albums run oldest first, with headings.

Several bands can vote at once. Someone in more than one vote picks the band at
the top of the tab, and Home has a reminder for each vote they haven't
finished. Each vote keeps its own dates, songs and scores, so a song on two
ballots is scored once for each band. A band's results stay up until its next
vote opens.

Each vote is one record in `VOTING ROUNDS`, so a new vote needs no code:

| Field | What it does |
|---|---|
| Round, Band | The title, and the band it's for |
| Opens, Closes | Voting runs between these. Missing either one, it stays hidden |
| Add Songs Until | Voters can add songs until then. Leave empty for no adding |
| Songs Each Can Add | The most each voter can add. For no limit put 999, which the app doesn't show. Empty turns adding off |
| Songs | The songs it starts with |
| Voters | Who gets a ballot. Being in the band isn't enough, so list everyone |

- **Votes are anonymous in the app.** They come from `/api/votes`, never
  `/api/me` (which sends the same tables to everyone). A member is sent their
  own scores, plus each song's average and how many people scored it, and
  never who gave what, even after voting closes. A song has no average or
  place until 3 people have scored it (`MIN_TO_RANK` in `lib/scores.js`),
  because with 2 either could work out the other's score. So a vote with
  fewer than 3 voters never shows a ranking. Scores are plain rows with names
  in Airtable's `SONG VOTES`, so anyone who can open the base can see them.
- `SONG VOTES` has one row per member per song, matched on `Key`
  (`round:member:song`). Don't edit that field.
- **Adding songs.** A search covers `SONGS` and Apple's public song search
  (no key needed; only the words typed are sent). A song that isn't in
  `SONGS` gets a record with title, artist, album, year and length, marked
  Untouched, with a note of who added it. Key, BPM and tunings are left for a
  person. `Pipeline Status` is never set, because that queues a pipeline run.
  Apple's song search leaves out songs marked explicit, so the likely bands'
  full song lists are searched as well. Apple also cuts off a server that asks
  too often; the search then answers with `SONGS` only and says so.
- **Tribute bands stay on their artist.** When every song a vote starts with is
  by one artist, only that artist's songs can be added (`onlyArtist` in
  `lib/suggestions.js`). One starting song by anyone else opens it up.
- **Spotify and Apple Music.** Each song on the ballot has a button for both,
  and the song page links there too. They open the links in `SONGS` →
  `Spotify` and `Apple Music`; a song with no link opens a search for its title
  and artist (`spotifyHref` and `appleMusicHref` in `lib/format.js`). A song
  added from Apple's search gets its Apple Music link saved with it.
- Scores are saved a moment after each tap and kept on the phone until they
  reach the server (`components/useBallot.js`), so voting works offline.

## Setlists: the running order

A setlist page follows the order built in Airtable's setlist editor
(`setlistLayout` in `lib/derive.js`):

- Rows come from **SETLIST ITEMS**, sorted by **Set Number**, then
  **Position** (saved by *Refresh Setlist*). Break, Transition and
  Announcement cues show where they were placed; a **Set Break** starts the
  next set, each with its song count and length.
- Only songs still linked in the setlist's **Songs** field are shown (the
  editor keeps a song's row after it's unlinked). Linked songs with no row
  yet are listed under "Not in the running order yet".
- The guitar tuning shows as a colour-coded heading wherever it changes.
- A setlist never arranged in the editor runs in the order of its Songs field.

## Speed, offline and the calendar

- **Loading:** `lib/data.js` reads each table with only the visible
  fields, and keeps the result for 30 seconds (`lib/cache.js`) so people
  opening the app together share one set of Airtable reads. SONGS and
  VENUES are narrowed by formula (`TABLE_NARROWING` in `lib/visibility.js`)
  to band/setlist songs and venues with shows; if Airtable rejects or
  empties one of those, the table is read in full. After a change and on
  pull-to-refresh the app asks for `/api/me?fresh=1`, which skips the cache.
  Who a token belongs to is remembered for a minute.
- **Offline:** the app saves the last schedule it loaded on the phone
  (`localStorage`, per link) and opens straight onto it, then refreshes. With
  no signal, or if Airtable is down (`/api/me` answers 503 when shows or
  people can't load), it keeps showing the saved copy with a note.
  `public/sw.js` keeps the app's own files so it opens with no signal; it
  never stores `/api/` answers.
- **Calendar:** the Calendar tab and the profile sheet offer the shared
  Echo Play Live Google calendar, which a separate nightly sync keeps in
  step with Airtable (members are invited to it by email). **Google** opens
  it directly. **Apple** subscribes to `/api/calendar/<token>.ics`, which
  reads the calendar's private iCal address (`SHARED_CALENDAR_ICS_URL`) on
  the server, turns the sync's HTML notes into plain text and passes the
  events along (`lib/sharedCalendar.js`). The private address never reaches
  a phone, and each link stops working when its token is cleared. If Google
  can't be read the link answers 503, so calendar apps keep their last copy.
  Until the variable is set, only the Google button shows.
- **Show day:** on the day of a show, Home leads with a show-day card: the
  countdown to the next call, the day's times, the band tab, who's playing,
  directions and the setlist.

## What a person can change

- **Blackout dates**: add, edit and delete their own (`pages/api/blackout.js`).
  The server attaches the date to whoever owns the link and checks ownership
  before any edit or delete. When someone is blacked out for a show they're on,
  the show page has an "I can play this show" button that frees that one day and
  keeps the rest (`lib/blackouts.js`).
- **Their own answer for a song** (`pages/api/song-knowledge.js`): Know it,
  Learning, To learn, or cleared. Members only; always the caller's own row.
- **Their own profile photo** (`pages/api/upload-photo.js`), uploaded straight
  into their MEMBERS "Profile Photo" or CREW "Photo" field (the new photo
  replaces the old one).

## Environment variables (Vercel → Settings → Environment Variables)

| Name | Value |
|------|-------|
| `AIRTABLE_TOKEN` | Airtable personal access token for the Echo Play Live base |
| `AIRTABLE_BASE` | The base ID (starts with `app`) |
| `SHARED_CALENDAR_ICS_URL` | The Echo Play Live Google calendar's **Secret address in iCal format** (Google Calendar → the calendar's Settings → Integrate calendar). Optional: without it the app shows only the Google button. |

Set them for both **Production** and **Preview** so preview links work.

## Local development

```bash
npm install
npm run dev
```

Put the variables above in `.env.local` (git ignores it). Then open
`http://localhost:3000/m/<your App Token>`.

`AIRTABLE_API_ROOT` can point the app at a stand-in Airtable API for testing;
leave it unset to use the real one.

## Look and feel

The layout follows StageKin (cards on a recessed page, large titles, a bottom
tab bar, bottom sheets); colour and type are Echo Play Live's "After Hours"
brand from the website: night `#11191d`, warm white `#f5f0e8`, amber
`#efc47c`, Cabinet Grotesk headings and DM Sans text (both self-hosted in
`public/fonts`), and the EPL seal (`public/brand`). Light is the default;
members can switch to dark in their profile sheet (stored on their phone).
All colours are CSS variables at the top of `styles/globals.css`.

## Layout

```
pages/
  index.js            the bare address: "use your personal link"
  m/[token].js        a person's app
  _document.js        applies the saved light/dark theme before first paint
  api/me.js           everything a signed-in person can see, in one request
  api/answer.js       say whether you can play a hold or a show
  api/blackout.js     create / edit / delete your own blackout dates
  api/upload-photo.js
  api/song-knowledge.js  your answer for a song
  api/songs.js        the full song catalog, and one song's lyrics
  api/calendar/[token].js  the shared calendar for Apple Calendar (.ics)
components/
  EplApp.js           loading, tabs, back stack, profile sheet, theme
  HomeScreen.js       needs you, next show, this week, upcoming
  CaughtUp.js         the one-time celebration when nothing is left
  SecretGame.js       the hidden game's way in, and the frame it runs in
  CalendarScreen.js   month view (Personal / Echo Play Live), coming up, holds, blackouts
  ShowScreen.js       call times, directions, lineup, crew, set, notes, weather
  PracticeScreen.js   practices: coming up, called off, who's needed
  PeopleScreen.js     everyone in EPL, by band or A–Z
  SongsScreen.js      the Songs tab: library (filters, catalog) / setlists
  SetlistsScreen.js   setlists in running order; the song page; who knows it
  ui.js               shared pieces: cards, rows, tags, sheets, avatars
  context.js          what every screen can reach (data, api, navigation)
lib/
  airtable.js         the one place that talks to Airtable
  identity.js         personal-link token → member or crew record
  data.js, cache.js   reading tables, with a short shared cache
  holds.js            a member's own dates on hold, kept apart from shows
  sharedCalendar.js   the shared Google calendar: links and the Apple feed
  visibility.js       which fields and shows a person may receive
  derive.js           whose show is this, who is out, what needs you
  format.js           dates, times, durations
styles/
  globals.css         design tokens and every component style
```
