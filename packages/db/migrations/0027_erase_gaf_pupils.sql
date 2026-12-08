-- One-off data change (Roshan, 8 Dec 2026: "Erase them for good"): permanently erases the
-- George Arthur Forrest School (site "gaf") pupil records that migration 0026 voided, together with
-- records at that school that were already voided before it. Only voided rows from before
-- 2026-12-08 12:10 UTC are touched, so the re-uploaded pupils (and anything voided later) stay.
-- Their audit, change-feed, sync and evidence rows go too; one audit row per table ("purge")
-- records the counts. School setup and every other school are untouched. No-op elsewhere.
SELECT pg_advisory_xact_lock(734220001);
--> statement-breakpoint
WITH d AS (
	DELETE FROM "school_absences"
	WHERE "scope_id" = 'gaf' AND "voided_at" IS NOT NULL AND "voided_at" < '2026-12-08 12:10:00+00'
	  AND EXISTS (SELECT 1 FROM "sites" s WHERE s."id" = 'gaf' AND s."kind" = 'school' AND s."name" LIKE 'George Arthur Forrest%')
	RETURNING "id"::text AS "id"
), a AS (
	DELETE FROM "audit_log" WHERE "entity" = 'school.absence' AND "record_id" IN (SELECT "id" FROM d)
), c AS (
	DELETE FROM "change_log" WHERE "entity" = 'school.absence' AND "record_id" IN (SELECT "id" FROM d)
), m AS (
	DELETE FROM "sync_mutations" WHERE "entity" = 'school.absence' AND "record_id" IN (SELECT "id" FROM d)
), x AS (
	DELETE FROM "sync_conflicts" WHERE "entity" = 'school.absence' AND "record_id" IN (SELECT "id" FROM d)
), v AS (
	DELETE FROM "evidence_decisions" WHERE "entity" = 'school.absence' AND "record_id" IN (SELECT "id" FROM d)
)
INSERT INTO "audit_log" ("entity", "record_id", "scope_id", "op", "user_id", "server_time", "new_values", "note")
SELECT 'site', 'gaf', NULL, 'purge', 'system:migration-0027', now(), jsonb_build_object('entity', 'school.absence', 'records', count(*)), 'Permanently erased voided GAF pupil data (re-upload)'
FROM d HAVING count(*) > 0;
--> statement-breakpoint
WITH d AS (
	DELETE FROM "school_registers"
	WHERE "scope_id" = 'gaf' AND "voided_at" IS NOT NULL AND "voided_at" < '2026-12-08 12:10:00+00'
	  AND EXISTS (SELECT 1 FROM "sites" s WHERE s."id" = 'gaf' AND s."kind" = 'school' AND s."name" LIKE 'George Arthur Forrest%')
	RETURNING "id"::text AS "id"
), a AS (
	DELETE FROM "audit_log" WHERE "entity" = 'school.register' AND "record_id" IN (SELECT "id" FROM d)
), c AS (
	DELETE FROM "change_log" WHERE "entity" = 'school.register' AND "record_id" IN (SELECT "id" FROM d)
), m AS (
	DELETE FROM "sync_mutations" WHERE "entity" = 'school.register' AND "record_id" IN (SELECT "id" FROM d)
), x AS (
	DELETE FROM "sync_conflicts" WHERE "entity" = 'school.register' AND "record_id" IN (SELECT "id" FROM d)
), v AS (
	DELETE FROM "evidence_decisions" WHERE "entity" = 'school.register' AND "record_id" IN (SELECT "id" FROM d)
)
INSERT INTO "audit_log" ("entity", "record_id", "scope_id", "op", "user_id", "server_time", "new_values", "note")
SELECT 'site', 'gaf', NULL, 'purge', 'system:migration-0027', now(), jsonb_build_object('entity', 'school.register', 'records', count(*)), 'Permanently erased voided GAF pupil data (re-upload)'
FROM d HAVING count(*) > 0;
--> statement-breakpoint
WITH d AS (
	DELETE FROM "school_payments"
	WHERE "scope_id" = 'gaf' AND "voided_at" IS NOT NULL AND "voided_at" < '2026-12-08 12:10:00+00'
	  AND EXISTS (SELECT 1 FROM "sites" s WHERE s."id" = 'gaf' AND s."kind" = 'school' AND s."name" LIKE 'George Arthur Forrest%')
	RETURNING "id"::text AS "id"
), a AS (
	DELETE FROM "audit_log" WHERE "entity" = 'school.payment' AND "record_id" IN (SELECT "id" FROM d)
), c AS (
	DELETE FROM "change_log" WHERE "entity" = 'school.payment' AND "record_id" IN (SELECT "id" FROM d)
), m AS (
	DELETE FROM "sync_mutations" WHERE "entity" = 'school.payment' AND "record_id" IN (SELECT "id" FROM d)
), x AS (
	DELETE FROM "sync_conflicts" WHERE "entity" = 'school.payment' AND "record_id" IN (SELECT "id" FROM d)
), v AS (
	DELETE FROM "evidence_decisions" WHERE "entity" = 'school.payment' AND "record_id" IN (SELECT "id" FROM d)
)
INSERT INTO "audit_log" ("entity", "record_id", "scope_id", "op", "user_id", "server_time", "new_values", "note")
SELECT 'site', 'gaf', NULL, 'purge', 'system:migration-0027', now(), jsonb_build_object('entity', 'school.payment', 'records', count(*)), 'Permanently erased voided GAF pupil data (re-upload)'
FROM d HAVING count(*) > 0;
--> statement-breakpoint
WITH d AS (
	DELETE FROM "school_exemptions"
	WHERE "scope_id" = 'gaf' AND "voided_at" IS NOT NULL AND "voided_at" < '2026-12-08 12:10:00+00'
	  AND EXISTS (SELECT 1 FROM "sites" s WHERE s."id" = 'gaf' AND s."kind" = 'school' AND s."name" LIKE 'George Arthur Forrest%')
	RETURNING "id"::text AS "id"
), a AS (
	DELETE FROM "audit_log" WHERE "entity" = 'school.exemption' AND "record_id" IN (SELECT "id" FROM d)
), c AS (
	DELETE FROM "change_log" WHERE "entity" = 'school.exemption' AND "record_id" IN (SELECT "id" FROM d)
), m AS (
	DELETE FROM "sync_mutations" WHERE "entity" = 'school.exemption' AND "record_id" IN (SELECT "id" FROM d)
), x AS (
	DELETE FROM "sync_conflicts" WHERE "entity" = 'school.exemption' AND "record_id" IN (SELECT "id" FROM d)
), v AS (
	DELETE FROM "evidence_decisions" WHERE "entity" = 'school.exemption' AND "record_id" IN (SELECT "id" FROM d)
)
INSERT INTO "audit_log" ("entity", "record_id", "scope_id", "op", "user_id", "server_time", "new_values", "note")
SELECT 'site', 'gaf', NULL, 'purge', 'system:migration-0027', now(), jsonb_build_object('entity', 'school.exemption', 'records', count(*)), 'Permanently erased voided GAF pupil data (re-upload)'
FROM d HAVING count(*) > 0;
--> statement-breakpoint
WITH d AS (
	DELETE FROM "school_marks"
	WHERE "scope_id" = 'gaf' AND "voided_at" IS NOT NULL AND "voided_at" < '2026-12-08 12:10:00+00'
	  AND EXISTS (SELECT 1 FROM "sites" s WHERE s."id" = 'gaf' AND s."kind" = 'school' AND s."name" LIKE 'George Arthur Forrest%')
	RETURNING "id"::text AS "id"
), a AS (
	DELETE FROM "audit_log" WHERE "entity" = 'school.mark' AND "record_id" IN (SELECT "id" FROM d)
), c AS (
	DELETE FROM "change_log" WHERE "entity" = 'school.mark' AND "record_id" IN (SELECT "id" FROM d)
), m AS (
	DELETE FROM "sync_mutations" WHERE "entity" = 'school.mark' AND "record_id" IN (SELECT "id" FROM d)
), x AS (
	DELETE FROM "sync_conflicts" WHERE "entity" = 'school.mark' AND "record_id" IN (SELECT "id" FROM d)
), v AS (
	DELETE FROM "evidence_decisions" WHERE "entity" = 'school.mark' AND "record_id" IN (SELECT "id" FROM d)
)
INSERT INTO "audit_log" ("entity", "record_id", "scope_id", "op", "user_id", "server_time", "new_values", "note")
SELECT 'site', 'gaf', NULL, 'purge', 'system:migration-0027', now(), jsonb_build_object('entity', 'school.mark', 'records', count(*)), 'Permanently erased voided GAF pupil data (re-upload)'
FROM d HAVING count(*) > 0;
--> statement-breakpoint
WITH d AS (
	DELETE FROM "school_measurements"
	WHERE "scope_id" = 'gaf' AND "voided_at" IS NOT NULL AND "voided_at" < '2026-12-08 12:10:00+00'
	  AND EXISTS (SELECT 1 FROM "sites" s WHERE s."id" = 'gaf' AND s."kind" = 'school' AND s."name" LIKE 'George Arthur Forrest%')
	RETURNING "id"::text AS "id"
), a AS (
	DELETE FROM "audit_log" WHERE "entity" = 'school.measurement' AND "record_id" IN (SELECT "id" FROM d)
), c AS (
	DELETE FROM "change_log" WHERE "entity" = 'school.measurement' AND "record_id" IN (SELECT "id" FROM d)
), m AS (
	DELETE FROM "sync_mutations" WHERE "entity" = 'school.measurement' AND "record_id" IN (SELECT "id" FROM d)
), x AS (
	DELETE FROM "sync_conflicts" WHERE "entity" = 'school.measurement' AND "record_id" IN (SELECT "id" FROM d)
), v AS (
	DELETE FROM "evidence_decisions" WHERE "entity" = 'school.measurement' AND "record_id" IN (SELECT "id" FROM d)
)
INSERT INTO "audit_log" ("entity", "record_id", "scope_id", "op", "user_id", "server_time", "new_values", "note")
SELECT 'site', 'gaf', NULL, 'purge', 'system:migration-0027', now(), jsonb_build_object('entity', 'school.measurement', 'records', count(*)), 'Permanently erased voided GAF pupil data (re-upload)'
FROM d HAVING count(*) > 0;
--> statement-breakpoint
WITH d AS (
	DELETE FROM "school_enrolments"
	WHERE "scope_id" = 'gaf' AND "voided_at" IS NOT NULL AND "voided_at" < '2026-12-08 12:10:00+00'
	  AND EXISTS (SELECT 1 FROM "sites" s WHERE s."id" = 'gaf' AND s."kind" = 'school' AND s."name" LIKE 'George Arthur Forrest%')
	RETURNING "id"::text AS "id"
), a AS (
	DELETE FROM "audit_log" WHERE "entity" = 'school.enrolment' AND "record_id" IN (SELECT "id" FROM d)
), c AS (
	DELETE FROM "change_log" WHERE "entity" = 'school.enrolment' AND "record_id" IN (SELECT "id" FROM d)
), m AS (
	DELETE FROM "sync_mutations" WHERE "entity" = 'school.enrolment' AND "record_id" IN (SELECT "id" FROM d)
), x AS (
	DELETE FROM "sync_conflicts" WHERE "entity" = 'school.enrolment' AND "record_id" IN (SELECT "id" FROM d)
), v AS (
	DELETE FROM "evidence_decisions" WHERE "entity" = 'school.enrolment' AND "record_id" IN (SELECT "id" FROM d)
)
INSERT INTO "audit_log" ("entity", "record_id", "scope_id", "op", "user_id", "server_time", "new_values", "note")
SELECT 'site', 'gaf', NULL, 'purge', 'system:migration-0027', now(), jsonb_build_object('entity', 'school.enrolment', 'records', count(*)), 'Permanently erased voided GAF pupil data (re-upload)'
FROM d HAVING count(*) > 0;
--> statement-breakpoint
WITH d AS (
	DELETE FROM "school_students"
	WHERE "scope_id" = 'gaf' AND "voided_at" IS NOT NULL AND "voided_at" < '2026-12-08 12:10:00+00'
	  AND EXISTS (SELECT 1 FROM "sites" s WHERE s."id" = 'gaf' AND s."kind" = 'school' AND s."name" LIKE 'George Arthur Forrest%')
	RETURNING "id"::text AS "id"
), a AS (
	DELETE FROM "audit_log" WHERE "entity" = 'school.student' AND "record_id" IN (SELECT "id" FROM d)
), c AS (
	DELETE FROM "change_log" WHERE "entity" = 'school.student' AND "record_id" IN (SELECT "id" FROM d)
), m AS (
	DELETE FROM "sync_mutations" WHERE "entity" = 'school.student' AND "record_id" IN (SELECT "id" FROM d)
), x AS (
	DELETE FROM "sync_conflicts" WHERE "entity" = 'school.student' AND "record_id" IN (SELECT "id" FROM d)
), v AS (
	DELETE FROM "evidence_decisions" WHERE "entity" = 'school.student' AND "record_id" IN (SELECT "id" FROM d)
)
INSERT INTO "audit_log" ("entity", "record_id", "scope_id", "op", "user_id", "server_time", "new_values", "note")
SELECT 'site', 'gaf', NULL, 'purge', 'system:migration-0027', now(), jsonb_build_object('entity', 'school.student', 'records', count(*)), 'Permanently erased voided GAF pupil data (re-upload)'
FROM d HAVING count(*) > 0;
