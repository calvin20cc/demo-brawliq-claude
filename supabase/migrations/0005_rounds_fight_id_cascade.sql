-- Add ON DELETE CASCADE to rounds.fight_id → fights.id so that deleting a fight
-- row cascades to its child rounds, preventing FK-violation errors on admin
-- corrections or ingest re-bootstraps. The ingest worker uses upserts exclusively,
-- so this constraint is not triggered during normal operation.
ALTER TABLE rounds
  DROP CONSTRAINT rounds_fight_id_fights_id_fk,
  ADD CONSTRAINT rounds_fight_id_fights_id_fk
    FOREIGN KEY (fight_id) REFERENCES fights(id) ON DELETE CASCADE;
