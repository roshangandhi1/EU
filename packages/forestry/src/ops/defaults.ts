import type { OpsActivity, OpsSpecies } from "./types";

type A = Omit<OpsActivity, "sortOrder" | "active" | "needsSpecies" | "asksMethod" | "isWeeding" | "weeklyTarget" | "targetBasis" | "mdPerHaTarget" | "plotStream"> &
  Partial<Pick<OpsActivity, "needsSpecies" | "asksMethod" | "isWeeding" | "weeklyTarget" | "targetBasis" | "mdPerHaTarget" | "plotStream">>;

/**
 * The starting activity catalogue, taken from GoCongo's weekly forestry workbook (w/c 23 Nov 2026).
 * Every field can be changed in Setup; a saved row replaces the default with the same key.
 */
const list: A[] = [
  // Nursery operations
  { key: "pot_filling", nameEn: "Pot filling", nameFr: "Remplissage de pots", section: "nursery", unit: "pots", location: "nursery", weeklyTarget: 12_000, targetBasis: "2,000/day × 6 days" },
  { key: "seed_sowing", nameEn: "Seed sowing", nameFr: "Semis", section: "nursery", unit: "seeds", location: "nursery", needsSpecies: true },
  { key: "nursery_weeding", nameEn: "Nursery weeding", nameFr: "Désherbage de la pépinière", section: "nursery", unit: "none", location: "nursery" },
  { key: "seedling_transplanting", nameEn: "Seedling transplanting", nameFr: "Repiquage des plants", section: "nursery", unit: "none", location: "nursery" },
  { key: "nursery_watering", nameEn: "Watering (nursery)", nameFr: "Arrosage (pépinière)", section: "nursery", unit: "none", location: "nursery" },
  { key: "nursery_cleaning", nameEn: "General cleaning", nameFr: "Nettoyage général", section: "nursery", unit: "none", location: "nursery" },
  { key: "nursery_spraying", nameEn: "Chemical spraying", nameFr: "Pulvérisation chimique", section: "nursery", unit: "none", location: "text" },
  { key: "nursery_other", nameEn: "Other nursery work", nameFr: "Autre travail de pépinière", section: "nursery", unit: "none", location: "text" },
  // Nursery construction
  { key: "shade_net", nameEn: "Shade net installation", nameFr: "Pose du filet d'ombrage", section: "construction", unit: "m2", location: "text" },
  { key: "shade_construction", nameEn: "Constructing shade", nameFr: "Construction de l'ombrière", section: "construction", unit: "none", location: "text" },
  { key: "bed_construction", nameEn: "Bed construction", nameFr: "Construction des planches", section: "construction", unit: "none", location: "text" },
  { key: "fencing", nameEn: "Fencing", nameFr: "Clôture", section: "construction", unit: "m", location: "text" },
  { key: "post_holes", nameEn: "Digging holes (timber posts)", nameFr: "Trous pour poteaux", section: "construction", unit: "holes", location: "text" },
  { key: "post_concreting", nameEn: "Concreting timber posts", nameFr: "Bétonnage des poteaux", section: "construction", unit: "posts", location: "text" },
  { key: "construction_other", nameEn: "Other construction", nameFr: "Autre construction", section: "construction", unit: "none", location: "text" },
  // Field / commercial planting
  { key: "mark_pit", nameEn: "Mark & pit", nameFr: "Piquetage et trouaison", section: "field", unit: "ha", location: "text" },
  { key: "preplant_spray", nameEn: "Pre-plant spray", nameFr: "Pulvérisation avant plantation", section: "field", unit: "ha", location: "text" },
  { key: "field_slashing", nameEn: "Slashing", nameFr: "Fauchage", section: "field", unit: "none", location: "text" },
  { key: "field_planting", nameEn: "Planting", nameFr: "Plantation", section: "field", unit: "ha", location: "text", weeklyTarget: 2, targetBasis: "wetland exotics target" },
  { key: "field_ring_weeding", nameEn: "Ring weeding", nameFr: "Désherbage en cercle", section: "field", unit: "ha", location: "text" },
  { key: "field_watering", nameEn: "Watering (field)", nameFr: "Arrosage (champ)", section: "field", unit: "ha", location: "text" },
  { key: "termicide", nameEn: "Termicide application", nameFr: "Application de termicide", section: "field", unit: "ha", location: "text" },
  // Bamboo
  { key: "bamboo_marking", nameEn: "Marking & pegging", nameFr: "Marquage et piquetage", section: "bamboo", unit: "ha", location: "plot", plotStream: "bamboo", weeklyTarget: 12, targetBasis: "2 ha/day × 6 days", mdPerHaTarget: 6 },
  { key: "bamboo_ring_weeding", nameEn: "Ring weeding", nameFr: "Désherbage en cercle", section: "bamboo", unit: "ha", location: "plot", plotStream: "bamboo", weeklyTarget: 10, mdPerHaTarget: 6, asksMethod: true, isWeeding: true },
  { key: "bamboo_slashing", nameEn: "Slashing", nameFr: "Fauchage", section: "bamboo", unit: "ha", location: "plot", plotStream: "bamboo", asksMethod: true },
  { key: "bamboo_planting", nameEn: "Planting", nameFr: "Plantation", section: "bamboo", unit: "ha", location: "plot", plotStream: "bamboo" },
  { key: "bamboo_other", nameEn: "Other bamboo work", nameFr: "Autre travail bambou", section: "bamboo", unit: "none", location: "plot", plotStream: "bamboo" },
  // Miombo
  { key: "miombo_fire_trace", nameEn: "Fire trace", nameFr: "Pare-feu", section: "miombo", unit: "m", location: "plot", plotStream: "miombo" },
  { key: "miombo_planting", nameEn: "Planting", nameFr: "Plantation", section: "miombo", unit: "seedlings", location: "plot", plotStream: "miombo" },
  { key: "miombo_gap_planting", nameEn: "Gap planting", nameFr: "Regarnissage", section: "miombo", unit: "seedlings", location: "plot", plotStream: "miombo" },
  { key: "miombo_weeding", nameEn: "Weeding", nameFr: "Désherbage", section: "miombo", unit: "ha", location: "plot", plotStream: "miombo", isWeeding: true },
  { key: "miombo_other", nameEn: "Other miombo work", nameFr: "Autre travail miombo", section: "miombo", unit: "none", location: "plot", plotStream: "miombo" },
  // General
  { key: "general_site", nameEn: "General work (cleaners, security)", nameFr: "Travaux généraux (nettoyage, sécurité)", section: "general", unit: "none", location: "text" },
  { key: "general_other", nameEn: "Other field operation", nameFr: "Autre opération de terrain", section: "general", unit: "none", location: "text" },
];

export const defaultOpsActivities: OpsActivity[] = list.map((a, i) => ({
  needsSpecies: false, asksMethod: false, isWeeding: false, weeklyTarget: null, targetBasis: null, mdPerHaTarget: null, plotStream: null,
  ...a, sortOrder: (i + 1) * 10, active: true,
}));

/** Nursery species and the cumulative sown to 22 Nov 2026, from the workbook's species tracker. */
export const defaultOpsSpecies: OpsSpecies[] = ([
  ["acacia_nilotica", "Acacia nilotica", "indigenous", 11_325],
  ["acacia_nigrescens", "Acacia nigrescens", "indigenous", 10_660],
  ["p_thonningii", "P. thonningii", "indigenous", 13_545],
  ["t_mollis", "T. mollis", "indigenous", 8_625],
  ["c_mopane", "Colophospermum mopane", "indigenous", 0],
  ["marula", "Marula (Sclerocarya birrea)", "indigenous", 0],
  ["baobab", "Baobab (Adansonia digitata)", "indigenous", 0],
  ["gmelina_arborea", "Gmelina arborea", "commercial", 9_238],
  ["e_cloeziana", "Eucalyptus cloeziana", "eucalyptus", 14_890],
  ["e_grandis", "Eucalyptus grandis", "eucalyptus", 0],
] as const).map(([key, name, speciesGroup, baseline], i) => ({
  key, name, speciesGroup, baseline, baselineAsOf: "2026-11-22", sortOrder: (i + 1) * 10, active: true,
}));
