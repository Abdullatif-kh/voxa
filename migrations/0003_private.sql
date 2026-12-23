-- A doctor's email is stored twice: a keyed hash in `email`, to find the account, and the encrypted address
-- in `email_sealed`, to write to it. `phone` is encrypted too. A copy of the database alone shows neither.
-- Accounts made before this have a readable email, so they must sign up again. No site was online before it.
ALTER TABLE users ADD COLUMN email_sealed TEXT NOT NULL DEFAULT '';
ALTER TABLE invites ADD COLUMN email_sealed TEXT NOT NULL DEFAULT '';
