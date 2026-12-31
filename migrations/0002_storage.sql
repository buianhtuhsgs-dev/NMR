DROP TRIGGER image_budget_before;
DROP TRIGGER image_budget_release;
ALTER TABLE images ADD COLUMN remote TEXT;
ALTER TABLE images ADD COLUMN digest TEXT;
CREATE TABLE chunks(image_id TEXT REFERENCES images(id) ON DELETE CASCADE, part INTEGER, data BLOB NOT NULL, PRIMARY KEY(image_id,part));
CREATE TABLE withdrawals(path TEXT PRIMARY KEY, sample_id TEXT NOT NULL, requested TEXT NOT NULL);
CREATE TRIGGER image_budget_before BEFORE INSERT ON images WHEN (SELECT bytes FROM storage_budget WHERE id=1)+NEW.size>450000000 BEGIN SELECT RAISE(ABORT,'NMR storage budget reached'); END;
CREATE TRIGGER image_budget_release AFTER DELETE ON images WHEN OLD.remote IS NULL BEGIN UPDATE storage_budget SET bytes=bytes-OLD.size WHERE id=1; END;
CREATE TRIGGER archived AFTER UPDATE OF remote ON images WHEN OLD.remote IS NULL AND NEW.remote IS NOT NULL BEGIN
 DELETE FROM chunks WHERE image_id=NEW.id;
 UPDATE storage_budget SET bytes=bytes-OLD.size WHERE id=1;
END;
CREATE TRIGGER withdraw BEFORE DELETE ON images WHEN OLD.remote IS NOT NULL BEGIN
 INSERT INTO withdrawals VALUES(OLD.remote,OLD.sample_id,datetime('now'));
END;
