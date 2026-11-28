export interface DexReference { name: string; url: string }
export interface DexResource { url: string }
export interface DexPage { count: number; next: string | null; results: DexReference[] }
export interface DexName { name: string; language: DexReference }
export interface DexFlavorText { flavor_text: string; language: DexReference; version: DexReference }

export interface DexSpecies {
  id: number;
  name: string;
  names?: DexName[];
  genera?: { genus: string; language: DexReference }[];
  flavor_text_entries?: DexFlavorText[];
  form_descriptions?: { description: string; language: DexReference }[];
  generation?: DexReference;
  pokedex_numbers?: { entry_number: number; pokedex: DexReference }[];
  varieties?: { is_default: boolean; pokemon: DexReference }[];
  evolution_chain?: DexResource | null;
  color?: DexReference | null;
  shape?: DexReference | null;
  habitat?: DexReference | null;
  egg_groups?: DexReference[];
  growth_rate?: DexReference | null;
  gender_rate?: number | null;
  capture_rate?: number | null;
  base_happiness?: number | null;
  hatch_counter?: number | null;
  is_baby?: boolean;
  is_legendary?: boolean;
  is_mythical?: boolean;
  has_gender_differences?: boolean;
  forms_switchable?: boolean;
}

export interface DexPokemonType { slot: number; type: DexReference }
export interface DexPokemonStat { base_stat: number; effort: number; stat: DexReference }
export interface DexPokemonAbility { is_hidden: boolean; slot: number; ability: DexReference }
export interface DexLearnDetail { level_learned_at: number; move_learn_method: DexReference; version_group: DexReference; order?: number | null }
export interface DexPokemon {
  id: number;
  name: string;
  species?: DexReference;
  is_default?: boolean;
  height?: number | null;
  weight?: number | null;
  base_experience?: number | null;
  location_area_encounters?: string;
  types?: DexPokemonType[];
  stats?: DexPokemonStat[];
  abilities?: DexPokemonAbility[];
  moves?: { move: DexReference; version_group_details: DexLearnDetail[] }[];
  forms?: DexReference[];
  past_types?: { generation: DexReference; types: DexPokemonType[] }[];
  past_stats?: { generation: DexReference; stats: DexPokemonStat[] }[];
  past_abilities?: { generation: DexReference; abilities: (Omit<DexPokemonAbility, 'ability'> & { ability: DexReference | null })[] }[];
  sprites?: Record<string, unknown>;
  cries?: { latest?: string | null; legacy?: string | null };
}

export interface DexEvolutionNode {
  is_baby: boolean;
  species: DexReference;
  evolution_details: Record<string, DexReference | string | boolean | number | null>[];
  evolves_to: DexEvolutionNode[];
}
export interface DexEvolutionChain { id: number; chain: DexEvolutionNode; baby_trigger_item?: DexReference | null }
export interface DexEncounter {
  location_area: DexReference;
  version_details: {
    version: DexReference;
    max_chance: number;
    encounter_details: { chance: number; min_level: number; max_level: number; condition_values: DexReference[]; method: DexReference }[];
  }[];
}
export interface DexDescription {
  names?: DexName[];
  flavor_text_entries?: { flavor_text: string; language: DexReference; version_group: DexReference }[];
  effect_entries?: { effect: string; short_effect: string; language: DexReference }[];
}
export interface DexAbility extends DexDescription { id: number; name: string; generation?: DexReference }
export interface DexMove extends DexDescription {
  id: number;
  name: string;
  type?: DexReference | null;
  damage_class?: DexReference | null;
  power?: number | null;
  accuracy?: number | null;
  pp?: number | null;
  priority?: number | null;
  learned_by_pokemon?: DexReference[];
}
export interface DexForm {
  id: number;
  name: string;
  form_name?: string;
  names?: DexName[];
  form_names?: DexName[];
  pokemon?: DexReference;
  sprites?: Record<string, unknown>;
  version_group?: DexReference;
  types?: DexPokemonType[];
  is_default?: boolean;
  is_battle_only?: boolean;
  is_mega?: boolean;
}
export interface DexVersion {
  name: string;
  versionGroup: string;
  generation: string;
  regions: string[];
  order: number | null;
}
export interface DexRegional {
  id: number;
  name: string;
  names?: DexName[];
  region?: DexReference | null;
  is_main_series?: boolean;
  pokemon_entries?: { entry_number: number; pokemon_species: DexReference }[];
}
export interface DexGeneration { id: number; name: string; main_region?: DexReference; pokemon_species?: DexReference[]; version_groups?: DexReference[] }
export interface DexRegion { id: number; name: string; main_generation?: DexReference; pokedexes?: DexReference[]; version_groups?: DexReference[] }
export interface DexVersionResource { id: number; name: string; names?: DexName[]; version_group?: DexReference }
export interface DexVersionGroup { id: number; name: string; order?: number; generation?: DexReference; regions?: DexReference[]; versions?: DexReference[] }
export interface DexType { id: number; name: string; names?: DexName[]; damage_relations?: Record<string, DexReference[]> }
export interface DexEggGroup { id: number; name: string; names?: DexName[]; pokemon_species?: DexReference[] }
export interface DexGrowthRate { id: number; name: string; formula?: string; descriptions?: { description: string; language: DexReference }[]; levels?: { level: number; experience: number }[] }
export interface DexCharacteristic { id: number; gene_modulo?: number; possible_values?: number[]; highest_stat?: DexReference; descriptions?: { description: string; language: DexReference }[] }
