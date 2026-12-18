-- Full text index over library items and PDF pages.
-- One row per item (page_number 0) and one row per PDF page. Kept in step by the library service.
CREATE VIRTUAL TABLE `library_fts` USING fts5(
  `title`,
  `body`,
  `tags`,
  `item_id` UNINDEXED,
  `page_number` UNINDEXED,
  tokenize = 'porter unicode61'
);
