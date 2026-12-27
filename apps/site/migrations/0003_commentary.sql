-- A commentary on an entry of a list (#34): longer than the note, plain text in paragraphs, public
-- with the entry and shown only on its list's page. It belongs to the entry: the same film on
-- another list has its own.
ALTER TABLE list_items ADD COLUMN commentary TEXT;

-- Articles no longer relate to lists (#34). The table never reached production.
DROP TABLE article_lists;
