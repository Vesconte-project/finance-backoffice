# Weekly Atlas administration

`/relationship-map` reads only the weekly Atlas contracts, through the parsers in
`lib/atlas-weekly-admin.ts`. They refuse any other response shape, and there is no
fallback to older tables or fields.

- **Health** compares the calendar close of the expected closed week with the latest
  published closed snapshot. It does not say that a build ran. A missing calendar and
  a missing publication are different states.
- **Coverage** compares the registered universe with the nodes of the latest published
  closed week. The snapshot has no exclusion reason per company, so the page says that
  the reasons were not recorded. Without a publication, coverage is unavailable, not
  zero.
