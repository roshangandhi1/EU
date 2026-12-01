ALTER TABLE "forestry_settings" ADD COLUMN "ha_per_sample_point" double precision DEFAULT 4 NOT NULL;--> statement-breakpoint
UPDATE "forestry_settings" SET "ha_per_sample_point" = 1.0 / "samples_per_ha" WHERE "samples_per_ha" > 0;--> statement-breakpoint
UPDATE "forestry_settings" SET "ha_per_sample_point" = 4, "min_samples_per_plot" = 3, "max_samples_per_plot" = GREATEST("max_samples_per_plot", 100),
	"species_list" = '[{"key":"bambusa_vulgaris","latin":"Bambusa vulgaris","en":"green","fr":"vert"},{"key":"oxytenanthera_abyssinica","latin":"Oxytenanthera abyssinica","en":"yellow","fr":"jaune"}]'::jsonb,
	"version" = "version" + 1, "updated_server_time" = now()
	WHERE "stream" = 'bamboo';
