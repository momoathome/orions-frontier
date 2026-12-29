-- How often a public page was the first one opened, per UTC day.
CREATE TABLE page_visits (
  day date NOT NULL,
  page varchar(16) NOT NULL,
  lang varchar(2) NOT NULL,
  visits integer NOT NULL,
  PRIMARY KEY (day, page, lang)
);
