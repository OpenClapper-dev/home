-- The orders of a list (#60): one or more, each with a name. The main order is the one readers get and
-- the one list_items.position holds; the films of the others are kept here as a JSON array of film ids,
-- made to fit the list's films when read (a film added elsewhere goes to the end). A list without a row
-- has one order, "My order", its main order: every list from before this migration.
CREATE TABLE list_orders (
  list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  id TEXT NOT NULL,                        -- made by the page, unique in its list
  name TEXT NOT NULL,
  position INTEGER NOT NULL,               -- the place among the list's orders
  main INTEGER NOT NULL DEFAULT 0,         -- 1 for exactly one order of a list
  films TEXT NOT NULL DEFAULT '[]',        -- film ids in order; not read for the main order
  PRIMARY KEY (list_id, id)
);
