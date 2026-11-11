-- A private, unguessable ticket per voice, so a visitor can follow their suggestion.
ALTER TABLE voices ADD COLUMN ticket TEXT;
CREATE UNIQUE INDEX voices_ticket ON voices (ticket);
