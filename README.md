# DENeB Deadlines

**Website:** https://niklasmurkenup.github.io/deneb-deadlines/
**Calendar feed:** https://niklasmurkenup.github.io/deneb-deadlines/deadlines.ics
(Google Calendar: *Other calendars → + → From URL*; Apple/Outlook: *subscribe to internet calendar*)

A public, searchable list of upcoming **application and submission deadlines** for jobs,
conferences and workshops in development economics, collected from the weekly newsletter of the
[Development Economics Network Berlin (DENeB)](https://www.diw.de/de/diw_01.c.630403.de/veranstaltungen/seminar_series_on_research_in_development_economics.html).

This is an unofficial, volunteer-run summary. Entries are extracted automatically and titles are
shortened. **Always check the official announcement before applying.**

## How it works

1. The DENeB newsletter (sent from `DENeB@diw.de`) is forwarded automatically by an email filter to a
   [Pipedream](https://pipedream.com) workflow.
2. The script in [`pipedream/parse_newsletter.js`](pipedream/parse_newsletter.js) extracts each item that
   has a deadline, decodes email-security links into their real addresses, and opens a pull request
   adding the new items to [`data/deadlines.json`](data/deadlines.json).
3. A maintainer checks the pull request and merges it.
4. A GitHub Action ([`.github/workflows/build.yml`](.github/workflows/build.yml)) checks the data, builds
   the calendar feed ([`scripts/build_ics.py`](scripts/build_ics.py)) and publishes the site with GitHub Pages.

Only facts (title, organiser, place, dates, deadline) and a link to the original announcement are stored.
Newsletter text and attachments are not republished.

## Missing or wrong deadline?

[Open an issue](../../issues/new), or edit `data/deadlines.json` directly and open a pull request.
Each entry looks like this:

```json
{
  "id": "catalan-economic-society-congress-2027-01-15",
  "type": "conference",
  "title": "Catalan Economic Society Congress",
  "organiser": "Catalan Economic Society",
  "location": "Barcelona",
  "event_dates": "June 3–4, 2027",
  "deadline": "2027-01-15",
  "link": "https://sce.iec.cat/activitats/cesc/",
  "source": "DENeB newsletter 2026-11-27",
  "added": "2026-12-08"
}
```

`type` is `job` or `conference`; `deadline` is `YYYY-MM-DD`; `id` must be unique.
Optional: `"audience": "early-career"` marks events for PhD students / early-career researchers (left out when the announcement doesn't say).

Setup instructions for maintainers: [SETUP.md](SETUP.md).
