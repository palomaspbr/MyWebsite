// Search words. The index in data/ is built with the same rules by tools/mycommute/build_places.py: change both together.
const LONG = { r: 'rua', av: 'avenida', al: 'alameda', pca: 'praca', pc: 'praca', tv: 'travessa', trav: 'travessa', estr: 'estrada', rod: 'rodovia',
  dr: 'doutor', dra: 'doutora', prof: 'professor', profa: 'professora', pres: 'presidente', cel: 'coronel', gal: 'general', gen: 'general', cap: 'capitao',
  sta: 'santa', sto: 'santo', eng: 'engenheiro', brig: 'brigadeiro', mal: 'marechal', des: 'desembargador', sen: 'senador', dep: 'deputado', ver: 'vereador',
  gov: 'governador', cons: 'conselheiro', visc: 'visconde', pe: 'padre', maj: 'major', ten: 'tenente', sgt: 'sargento', jd: 'jardim', vl: 'vila', pq: 'parque',
  br: 'barao', sd: 'soldado', sra: 'senhora', xv: 'quinze' };
// "Rua Vinte e Cinco de Março" and "Rua 25 de Março" are the same street
const NUMBERS = { um: 1, dois: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14,
  catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30 };
const SKIP = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'a', 'o', 'em', 'na', 'no']);
/** Words that help the order but never exclude a result. */
export const SOFT = new Set(['rua', 'avenida', 'alameda', 'praca', 'travessa', 'estrada', 'rodovia', 'sao', 'paulo', 'sp', 'brasil', 'n', 'numero',
  'metro', 'estacao', 'cptm', 'trem'].map(fold));

/** Spelling that varies in names: Dionysia/Dionísia, Luiz/Luís, Thereza/Tereza. */
export function fold(w) {
  const x = w.length > 3 ? w.replace(/z/g, 's') : w; // "Zé" is not "Sé"
  return x.replace(/ph/g, 'f').replace(/th/g, 't').replace(/y/g, 'i').replace(/w/g, 'v').replace(/([a-z])\1+/g, '$1');
}
export function words(text) {
  return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’`´]/g, '').split(/[^a-z0-9]+/)
    .filter((w) => w && !SKIP.has(w)).reduce((out, w) => {
      const long = LONG[w] || w, n = NUMBERS[long];
      if (n && n < 10 && (out.at(-1) === '20' || out.at(-1) === '30')) out.push(String(+out.pop() + n));
      else out.push(n ? String(n) : fold(long));
      return out;
    }, []);
}
