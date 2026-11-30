import type { StatKey } from './pokemon-data';
import type { DexIndexEntry } from './pokedex-index';
import type { DexVersion } from './pokedex-types';

// Public PokéAPI source data, fetched only when its corresponding feature is used.
export const DEX_CSV_BASE = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv';
export type DexCsv = (file: string) => Promise<string>;

function csvRows(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === '"') {
      if (quoted && source[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (char === ',' || char === '\n' || char === '\r')) {
      row.push(field);
      field = '';
      if (char !== ',') {
        if (char === '\r' && source[i + 1] === '\n') i++;
        rows.push(row);
        row = [];
      }
    } else field += char;
  }
  if (row.length || field) rows.push([...row, field]);
  return rows.slice(1);
}

const indexed = (rows: string[][]) => new Map(rows.map(([id, ...columns]) => [id, columns]));
const identifiers = (rows: string[][]) => new Map(rows.map(([id, name]) => [id, name]));
function grouped(rows: string[][]): Map<string | undefined, string[][]> {
  const groups = new Map<string | undefined, string[][]>();
  for (const [id, ...columns] of rows) {
    const values = groups.get(id) ?? [];
    values.push(columns);
    groups.set(id, values);
  }
  return groups;
}

async function loadRows(csv: DexCsv, ...files: string[]): Promise<string[][][]> {
  return Promise.all(files.map(async (file) => csvRows(await csv(file))));
}

export async function loadDexVersions(csv: DexCsv): Promise<Map<string, DexVersion>> {
  const [versionRows = [], groups = [], groupRegions = [], generations = [], regions = []] = await loadRows(csv,
    'versions', 'version_groups', 'version_group_regions', 'generations', 'regions');
  const groupsById = indexed(groups);
  const regionsByGroup = grouped(groupRegions);
  const regionNames = identifiers(regions);
  const generationNames = new Map(generations.map(([id, , name]) => [id, name]));
  const versions = new Map<string, DexVersion>();
  for (const [, groupId, name] of versionRows) {
    const [versionGroup, generationId, order] = groupsById.get(groupId) ?? [];
    const generation = generationNames.get(generationId);
    if (!name || !versionGroup || !generation) continue;
    const regionList = (regionsByGroup.get(groupId) ?? []).flatMap(([id]) => regionNames.get(id) ?? []);
    versions.set(name, { name, versionGroup, generation, regions: regionList, order: order ? Number(order) : null });
  }
  return versions;
}

const STAT_KEYS: Record<string, StatKey | undefined> = { 1: 'hp', 2: 'attack', 3: 'defense', 4: 'spAttack', 5: 'spDefense', 6: 'speed' };
const REGIONAL = /^(alola|galar|hisui|paldea)(-|$)/;
const SPECIAL = /^(mega|gmax|gigantamax|primal|eternamax|tera|terastal|stellar)(-|$)/;
const metric = (value: string | undefined) => value ? Number(value) / 10 : undefined;

export async function loadAdvancedDex(csv: DexCsv): Promise<DexIndexEntry[]> {
  const [pokemon = [], speciesRows = [], localized = [], formRows = [], formNamesRows = [], typeRows = [], types = [], statsRows = [], abilityRows = [], abilities = [], generations = [], regions = []] = await loadRows(csv,
    'pokemon', 'pokemon_species', 'pokemon_species_names', 'pokemon_forms', 'pokemon_form_names', 'pokemon_types', 'types',
    'pokemon_stats', 'pokemon_abilities', 'abilities', 'generations', 'regions');
  const speciesById = indexed(speciesRows);
  const speciesNames = grouped(localized);
  const formNames = grouped(formNamesRows);
  const forms = grouped(formRows.map(([id, name, formName, pokemonId, version, isDefault, battleOnly, mega]) => [pokemonId ?? '', id ?? '', name ?? '', formName ?? '', version ?? '', isDefault ?? '', battleOnly ?? '', mega ?? '']));
  const pokemonTypes = grouped(typeRows);
  const typeNames = identifiers(types);
  const pokemonStats = grouped(statsRows);
  const pokemonAbilities = grouped(abilityRows);
  const abilityNames = identifiers(abilities);
  const generationById = indexed(generations);
  const regionNames = identifiers(regions);

  return pokemon.flatMap(([id, name, speciesId, height, weight, , , isDefault]) => {
    const species = speciesById.get(speciesId);
    if (!id || !name || !speciesId || !species) return [];
    const [speciesName, generationId, , , , , , , , , baby, , , , , legendary, mythical] = species;
    const [regionId, generation] = generationById.get(generationId) ?? [];
    const region = regionNames.get(regionId);
    const localizedSpecies = speciesNames.get(speciesId) ?? [];
    const varietyForms = forms.get(id) ?? [];
    const names = varietyForms.filter(([, , , , formDefault]) => formDefault === '1')
      .flatMap(([formId, slug]) => [slug ?? '', ...(formNames.get(formId) ?? []).flatMap(([, formName, pokemonName]) => [formName ?? '', pokemonName ?? ''])]);
    if (isDefault === '1') names.push(...localizedSpecies.map(([, translated]) => translated ?? ''));
    const defaultForms = varietyForms.filter(([, , , , formDefault]) => formDefault === '1');
    const formSlugs = defaultForms.map(([, , form]) => form ?? '');
    const suffix = name.startsWith(`${speciesName}-`) ? name.slice((speciesName?.length ?? 0) + 1) : '';
    const isMega = defaultForms.some(([, , , , , , mega]) => mega === '1');
    const isSpecial = isMega || SPECIAL.test(suffix) || formSlugs.some((form) => SPECIAL.test(form))
      || defaultForms.some(([, , , , , battleOnly]) => battleOnly === '1');
    const orderedTypes = [...(pokemonTypes.get(id) ?? [])].sort((a, b) => Number(a[1]) - Number(b[1]));
    const stats: DexIndexEntry['stats'] = {};
    for (const [key, value] of pokemonStats.get(id) ?? []) {
      const stat = STAT_KEYS[key ?? ''];
      if (stat && value) stats[stat] = Number(value);
    }
    const entry = { id: Number(id), name, speciesId: Number(speciesId), isDefault: isDefault === '1',
      names: [...new Set(names.filter(Boolean))], genera: [...new Set(localizedSpecies.flatMap(([, , genus]) => genus || []))],
      generation, region, types: orderedTypes.flatMap(([typeId]) => typeNames.get(typeId) ?? []), stats,
      isBaby: baby === '1', isLegendary: legendary === '1', isMythical: mythical === '1',
      isMega, isSpecial, isRegional: REGIONAL.test(suffix) || formSlugs.some((form) => REGIONAL.test(form)),
      height: metric(height), weight: metric(weight), abilities: (pokemonAbilities.get(id) ?? []).flatMap(([abilityId]) => abilityNames.get(abilityId) ?? []),
    } satisfies DexIndexEntry;
    const visualForms: DexIndexEntry[] = varietyForms.flatMap(([formId, slug, formSlug, , formDefault, battleOnly, mega]) => {
      if (!slug || formDefault === '1') return [];
      return [{ ...entry, name: slug, form: slug, isDefault: false, isMega: mega === '1',
        isSpecial: mega === '1' || battleOnly === '1' || SPECIAL.test(formSlug ?? ''),
        isRegional: REGIONAL.test(formSlug ?? '') || entry.isRegional,
        names: [slug, ...(formNames.get(formId ?? '') ?? []).flatMap(([, formName, pokemonName]) => [formName ?? '', pokemonName ?? ''])].filter(Boolean) }];
    });
    return [entry, ...visualForms];
  });
}
