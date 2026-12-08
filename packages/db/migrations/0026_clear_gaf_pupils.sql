-- One-off data change (Roshan, 8 Dec 2026): the pupil data of George Arthur Forrest School
-- (site "gaf") was wrong and will be uploaded again from scratch. Every pupil of that school and
-- every record hanging off a pupil (enrolments, attendance, fee payments, exemptions, marks,
-- height/weight) is voided, the app's own delete: hidden everywhere, restorable, and sent to the
-- phones through the change feed so cached pupils disappear there too.
-- School setup is NOT touched: year, terms, classes, classrooms, fee items and plans, grading
-- scheme, subjects, receipt books, phone letters, users. No other school is touched (every
-- statement is scoped to scope_id = 'gaf'). On a database without that school this does nothing.
SELECT pg_advisory_xact_lock(734220001);
--> statement-breakpoint
WITH v AS (
	UPDATE "school_absences" SET "voided_at" = now(), "void_reason" = 'Cleared for re-upload: GAF pupil data was incorrect (Roshan, 8 Dec 2026)', "version" = "version" + 1, "updated_server_time" = now()
	WHERE "scope_id" = 'gaf' AND "voided_at" IS NULL
	  AND EXISTS (SELECT 1 FROM "sites" s WHERE s."id" = 'gaf' AND s."kind" = 'school' AND s."name" LIKE 'George Arthur Forrest%')
	RETURNING "id"
), a AS (
	INSERT INTO "audit_log" ("entity", "record_id", "scope_id", "op", "user_id", "server_time", "new_values", "note")
	SELECT 'school.absence', v."id"::text, 'gaf', 'void', 'system:migration-0026', now(), jsonb_build_object('voidReason', 'Cleared for re-upload: GAF pupil data was incorrect (Roshan, 8 Dec 2026)'), 'Bulk clear of GAF pupil data for re-upload'
	FROM v
)
INSERT INTO "change_log" ("entity", "record_id", "scope_id", "changed_at")
SELECT 'school.absence', v."id"::text, 'gaf', now() FROM v ORDER BY v."id";
--> statement-breakpoint
WITH v AS (
	UPDATE "school_registers" SET "voided_at" = now(), "void_reason" = 'Cleared for re-upload: GAF pupil data was incorrect (Roshan, 8 Dec 2026)', "version" = "version" + 1, "updated_server_time" = now()
	WHERE "scope_id" = 'gaf' AND "voided_at" IS NULL
	  AND EXISTS (SELECT 1 FROM "sites" s WHERE s."id" = 'gaf' AND s."kind" = 'school' AND s."name" LIKE 'George Arthur Forrest%')
	RETURNING "id"
), a AS (
	INSERT INTO "audit_log" ("entity", "record_id", "scope_id", "op", "user_id", "server_time", "new_values", "note")
	SELECT 'school.register', v."id"::text, 'gaf', 'void', 'system:migration-0026', now(), jsonb_build_object('voidReason', 'Cleared for re-upload: GAF pupil data was incorrect (Roshan, 8 Dec 2026)'), 'Bulk clear of GAF pupil data for re-upload'
	FROM v
)
INSERT INTO "change_log" ("entity", "record_id", "scope_id", "changed_at")
SELECT 'school.register', v."id"::text, 'gaf', now() FROM v ORDER BY v."id";
--> statement-breakpoint
WITH v AS (
	UPDATE "school_payments" SET "voided_at" = now(), "void_reason" = 'Cleared for re-upload: GAF pupil data was incorrect (Roshan, 8 Dec 2026)', "version" = "version" + 1, "updated_server_time" = now()
	WHERE "scope_id" = 'gaf' AND "voided_at" IS NULL
	  AND EXISTS (SELECT 1 FROM "sites" s WHERE s."id" = 'gaf' AND s."kind" = 'school' AND s."name" LIKE 'George Arthur Forrest%')
	RETURNING "id"
), a AS (
	INSERT INTO "audit_log" ("entity", "record_id", "scope_id", "op", "user_id", "server_time", "new_values", "note")
	SELECT 'school.payment', v."id"::text, 'gaf', 'void', 'system:migration-0026', now(), jsonb_build_object('voidReason', 'Cleared for re-upload: GAF pupil data was incorrect (Roshan, 8 Dec 2026)'), 'Bulk clear of GAF pupil data for re-upload'
	FROM v
)
INSERT INTO "change_log" ("entity", "record_id", "scope_id", "changed_at")
SELECT 'school.payment', v."id"::text, 'gaf', now() FROM v ORDER BY v."id";
--> statement-breakpoint
WITH v AS (
	UPDATE "school_exemptions" SET "voided_at" = now(), "void_reason" = 'Cleared for re-upload: GAF pupil data was incorrect (Roshan, 8 Dec 2026)', "version" = "version" + 1, "updated_server_time" = now()
	WHERE "scope_id" = 'gaf' AND "voided_at" IS NULL
	  AND EXISTS (SELECT 1 FROM "sites" s WHERE s."id" = 'gaf' AND s."kind" = 'school' AND s."name" LIKE 'George Arthur Forrest%')
	RETURNING "id"
), a AS (
	INSERT INTO "audit_log" ("entity", "record_id", "scope_id", "op", "user_id", "server_time", "new_values", "note")
	SELECT 'school.exemption', v."id"::text, 'gaf', 'void', 'system:migration-0026', now(), jsonb_build_object('voidReason', 'Cleared for re-upload: GAF pupil data was incorrect (Roshan, 8 Dec 2026)'), 'Bulk clear of GAF pupil data for re-upload'
	FROM v
)
INSERT INTO "change_log" ("entity", "record_id", "scope_id", "changed_at")
SELECT 'school.exemption', v."id"::text, 'gaf', now() FROM v ORDER BY v."id";
--> statement-breakpoint
WITH v AS (
	UPDATE "school_marks" SET "voided_at" = now(), "void_reason" = 'Cleared for re-upload: GAF pupil data was incorrect (Roshan, 8 Dec 2026)', "version" = "version" + 1, "updated_server_time" = now()
	WHERE "scope_id" = 'gaf' AND "voided_at" IS NULL
	  AND EXISTS (SELECT 1 FROM "sites" s WHERE s."id" = 'gaf' AND s."kind" = 'school' AND s."name" LIKE 'George Arthur Forrest%')
	RETURNING "id"
), a AS (
	INSERT INTO "audit_log" ("entity", "record_id", "scope_id", "op", "user_id", "server_time", "new_values", "note")
	SELECT 'school.mark', v."id"::text, 'gaf', 'void', 'system:migration-0026', now(), jsonb_build_object('voidReason', 'Cleared for re-upload: GAF pupil data was incorrect (Roshan, 8 Dec 2026)'), 'Bulk clear of GAF pupil data for re-upload'
	FROM v
)
INSERT INTO "change_log" ("entity", "record_id", "scope_id", "changed_at")
SELECT 'school.mark', v."id"::text, 'gaf', now() FROM v ORDER BY v."id";
--> statement-breakpoint
WITH v AS (
	UPDATE "school_measurements" SET "voided_at" = now(), "void_reason" = 'Cleared for re-upload: GAF pupil data was incorrect (Roshan, 8 Dec 2026)', "version" = "version" + 1, "updated_server_time" = now()
	WHERE "scope_id" = 'gaf' AND "voided_at" IS NULL
	  AND EXISTS (SELECT 1 FROM "sites" s WHERE s."id" = 'gaf' AND s."kind" = 'school' AND s."name" LIKE 'George Arthur Forrest%')
	RETURNING "id"
), a AS (
	INSERT INTO "audit_log" ("entity", "record_id", "scope_id", "op", "user_id", "server_time", "new_values", "note")
	SELECT 'school.measurement', v."id"::text, 'gaf', 'void', 'system:migration-0026', now(), jsonb_build_object('voidReason', 'Cleared for re-upload: GAF pupil data was incorrect (Roshan, 8 Dec 2026)'), 'Bulk clear of GAF pupil data for re-upload'
	FROM v
)
INSERT INTO "change_log" ("entity", "record_id", "scope_id", "changed_at")
SELECT 'school.measurement', v."id"::text, 'gaf', now() FROM v ORDER BY v."id";
--> statement-breakpoint
WITH v AS (
	UPDATE "school_enrolments" SET "voided_at" = now(), "void_reason" = 'Cleared for re-upload: GAF pupil data was incorrect (Roshan, 8 Dec 2026)', "version" = "version" + 1, "updated_server_time" = now()
	WHERE "scope_id" = 'gaf' AND "voided_at" IS NULL
	  AND EXISTS (SELECT 1 FROM "sites" s WHERE s."id" = 'gaf' AND s."kind" = 'school' AND s."name" LIKE 'George Arthur Forrest%')
	RETURNING "id"
), a AS (
	INSERT INTO "audit_log" ("entity", "record_id", "scope_id", "op", "user_id", "server_time", "new_values", "note")
	SELECT 'school.enrolment', v."id"::text, 'gaf', 'void', 'system:migration-0026', now(), jsonb_build_object('voidReason', 'Cleared for re-upload: GAF pupil data was incorrect (Roshan, 8 Dec 2026)'), 'Bulk clear of GAF pupil data for re-upload'
	FROM v
)
INSERT INTO "change_log" ("entity", "record_id", "scope_id", "changed_at")
SELECT 'school.enrolment', v."id"::text, 'gaf', now() FROM v ORDER BY v."id";
--> statement-breakpoint
WITH v AS (
	UPDATE "school_students" SET "voided_at" = now(), "void_reason" = 'Cleared for re-upload: GAF pupil data was incorrect (Roshan, 8 Dec 2026)', "version" = "version" + 1, "updated_server_time" = now()
	WHERE "scope_id" = 'gaf' AND "voided_at" IS NULL
	  AND EXISTS (SELECT 1 FROM "sites" s WHERE s."id" = 'gaf' AND s."kind" = 'school' AND s."name" LIKE 'George Arthur Forrest%')
	RETURNING "id"
), a AS (
	INSERT INTO "audit_log" ("entity", "record_id", "scope_id", "op", "user_id", "server_time", "new_values", "note")
	SELECT 'school.student', v."id"::text, 'gaf', 'void', 'system:migration-0026', now(), jsonb_build_object('voidReason', 'Cleared for re-upload: GAF pupil data was incorrect (Roshan, 8 Dec 2026)'), 'Bulk clear of GAF pupil data for re-upload'
	FROM v
)
INSERT INTO "change_log" ("entity", "record_id", "scope_id", "changed_at")
SELECT 'school.student', v."id"::text, 'gaf', now() FROM v ORDER BY v."id";
