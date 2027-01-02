-- How strong a bot is meant to be; bots that exist already start as weak ones.
ALTER TABLE bot_controllers ADD COLUMN strength varchar(8) NOT NULL DEFAULT 'weak';
