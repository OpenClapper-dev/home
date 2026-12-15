-- What an author keeps about an entry of a list for themselves: a list is also their own record,
-- with films still to watch beside the ones to show. None of the three is ever public.
ALTER TABLE list_items ADD COLUMN active INTEGER NOT NULL DEFAULT 1;    -- 0: kept on the list, left out of everything public
ALTER TABLE list_items ADD COLUMN watched INTEGER NOT NULL DEFAULT 0;   -- the author's own tracking
ALTER TABLE list_items ADD COLUMN private_note TEXT;                    -- beside `note`, which readers see
