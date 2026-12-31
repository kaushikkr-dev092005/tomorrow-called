# Early Riser

A small bakery, for taking into the future. It is ordinary Go and Postgres, with a card machine behind a real certificate.

It is a sample, and it keeps five mistakes on purpose. Each is one that real shops make:

| Breaks on | What happens | Why |
| --- | --- | --- |
| 11 January 2027 | The board says the sale ends in -1 days | Nobody checks that the sale is over |
| 1 April 2027 | Everything is free | The price list runs out, and no price counts as zero |
| 14 June 2027, 09:00 UTC | The card machine stops | Its certificate lasts a year, and nobody renews it |
| 29 February 2028, for one day | The shop doesn't open | There was no 29 February last year |
| 19 January 2038, 03:14 UTC | It can't write down orders | The time no longer fits in 32 bits |

`go test` checks what a customer would expect. All five tests pass today. They need a local Postgres with a database called `bakery`, and are skipped without one.
