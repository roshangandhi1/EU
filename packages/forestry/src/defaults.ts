/** Seed settings. Density rules from the September 2026 Appendix (bamboo 400/ha) and the logframe (miombo 300/ha). */
export const defaultSettings = {
  bamboo: {
    densityRulePerHa: 400,
    sampleRadiusM: 10,
    // One random sample point for every 4 ha, at least 3, rounded up (Roshan, 1 Dec 2026).
    haPerSamplePoint: 4,
    minSamplesPerPlot: 3,
    maxSamplesPerPlot: 100,
    // Shown everywhere as "Bambusa vulgaris (green)" (Roshan, 1 Dec 2026). Edited in one place: Bamboo > Settings.
    speciesList: [
      { key: "bambusa_vulgaris", latin: "Bambusa vulgaris", en: "green", fr: "vert" },
      { key: "oxytenanthera_abyssinica", latin: "Oxytenanthera abyssinica", en: "yellow", fr: "jaune" },
    ],
  },
  miombo: {
    densityRulePerHa: 300,
    sampleRadiusM: 10,
    haPerSamplePoint: 2,
    minSamplesPerPlot: 5,
    maxSamplesPerPlot: 30,
    // The nursery holds nine indigenous varieties; only two are named in the documents so far.
    speciesList: [
      { key: "pterocarpus_angolensis", latin: "Pterocarpus angolensis", en: "Mukwa", fr: "Mukwa" },
      { key: "afzelia_quanzensis", latin: "Afzelia quanzensis", en: "Pod mahogany", fr: "Afzélia" },
    ],
  },
} as const;

/**
 * How each stream records planting (Roshan, 1 Dec 2026, bamboo only):
 * - bamboo: plants per hectare per species; the total is that times the plot's area. No replacement planting.
 * - miombo: plants counted, with replacement (gap filling) planting recorded separately.
 */
export const plantingRules = {
  bamboo: { entry: "per_ha", replacement: false },
  miombo: { entry: "count", replacement: true },
} as const satisfies Record<"bamboo" | "miombo", { entry: "per_ha" | "count"; replacement: boolean }>;
