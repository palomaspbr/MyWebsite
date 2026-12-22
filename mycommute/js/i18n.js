// Portuguese (default) and English texts. t('key', {n: 3}) fills {n}. data-t="key" on an element sets its text.
const TEXT = {
  tagline: ['Ônibus, metrô e trem em São Paulo, de porta a porta.', 'Bus, metro and train in São Paulo, door to door.'],
  tab_go: ['Ir', 'Go'], tab_stops: ['Paradas', 'Stops'], tab_saved: ['Salvos', 'Saved'], sections: ['Seções', 'Sections'],
  from: ['De', 'From'], to: ['Para', 'To'], stop: ['Parada, estação ou endereço', 'Stop, station or address'],
  place_hint: ['Endereço, estação ou lugar', 'Address, station or place'],
  my_location: ['Minha localização', 'My location'], use_location: ['Usar minha localização', 'Use my location'],
  use_map: ['Escolher no mapa', 'Choose on the map'], swap: ['Trocar origem e destino', 'Swap from and to'],
  when: ['Quando', 'When'], date_time: ['Data e hora', 'Date and time'],
  leave_now: ['Sair agora', 'Leave now'], leave_at: ['Sair às', 'Leave at'], arrive_by: ['Chegar até', 'Arrive by'],
  search: ['Ver rotas', 'Find routes'], searching: ['Procurando rotas…', 'Finding routes…'], loading: ['Carregando…', 'Loading…'],
  need_places: ['Escolha a origem e o destino na lista de sugestões.', 'Pick both places from the suggestions.'],
  need_time: ['Escolha a data e a hora.', 'Pick a date and time.'],
  no_routes: ['Nenhuma rota encontrada. Tente outro horário ou um ponto mais perto de uma avenida.', 'No routes found. Try another time, or a point closer to a main road.'],
  no_places: ['Nada encontrado na Grande São Paulo.', 'Nothing found in Greater São Paulo.'],
  no_stops: ['Nenhuma parada por perto.', 'No stops nearby.'], no_arrivals: ['Sem partidas nas próximas horas.', 'No departures in the next hours.'],
  err_net: ['Não consegui falar com o servidor de rotas. Veja sua internet e tente de novo.', "Couldn't reach the route server. Check your connection and try again."],
  err_location: ['Não consegui pegar sua localização. Veja a permissão do navegador.', "Couldn't get your location. Check the browser permission."],
  err_map: ['O mapa não carregou.', "The map didn't load."],
  again: ['Tentar de novo', 'Try again'], later_trips: ['Mais tarde', 'Later trips'],
  tag_first: ['Chega primeiro', 'Arrives first'], tag_latest: ['Sai mais tarde', 'Leaves latest'], tag_few: ['Menos trocas', 'Fewer transfers'],
  tag_est: ['Horário estimado', 'Estimated times'],
  est_note: ['Horários estimados: neste horário o metrô passa a cada 1 ou 2 minutos, sem hora marcada.', 'Estimated times: at this hour the metro runs every 1 or 2 minutes, with no fixed times.'],
  n_transfers: ['{n} trocas', '{n} transfers'], one_transfer: ['1 troca', '1 transfer'], direct: ['direto', 'direct'],
  walk_total: ['{n} min a pé', '{n} min walk'], also: ['também às {x}', 'also at {x}'], only_walk: ['Só a pé', 'Walk only'],
  back: ['Voltar', 'Back'], save: ['Salvar', 'Save'], saved: ['Salvo', 'Saved'], share: ['Compartilhar', 'Share'], copied: ['Link copiado.', 'Link copied.'],
  walk_to: ['Caminhe {n} min até {x}', 'Walk {n} min to {x}'], take: ['sentido {x}', 'towards {x}'], get_off: ['Desça em {x}', 'Get off at {x}'],
  n_stops: ['{n} paradas · {m} min', '{n} stops · {m} min'], one_stop: ['1 parada · {m} min', '1 stop · {m} min'], arrive: ['Chegada: {x}', 'Arrive: {x}'],
  next_live: ['Ao vivo: {x}', 'Live: {x}'], live: ['ao vivo', 'live'], scheduled: ['tabela', 'timetable'],
  nearby: ['Paradas perto de mim', 'Stops near me'], refresh: ['Atualizar', 'Refresh'], now_word: ['agora', 'now'],
  every_min: ['a cada 1–2 min', 'every 1–2 min'], city: ['SPTrans, Metrô e trens', 'SPTrans, Metrô and trains'], intercity: ['Intermunicipal', 'Intermunicipal'],
  trips: ['Trajetos', 'Trips'], stops_h: ['Paradas', 'Stops'], reverse: ['Volta', 'Way back'], remove: ['Apagar {x}', 'Remove {x}'], removed: ['Apagado.', 'Removed.'],
  none_saved: ['Nada salvo ainda. Procure uma rota ou uma parada e toque em Salvar. Fica só neste aparelho.', 'Nothing saved yet. Find a route or a stop and tap Save. It stays on this device only.'],
  pick_title: ['Arraste o mapa até o ponto', 'Drag the map to the point'], pick_ok: ['Usar este ponto', 'Use this point'], map_point: ['Ponto no mapa', 'Point on the map'], close: ['Fechar', 'Close'],
  install: ['Instalar', 'Install'], ios_install: ['No iPhone: toque em Compartilhar e em "Adicionar à Tela de Início".', 'On iPhone: tap Share, then "Add to Home Screen".'],
  live_off: ['Chegadas ao vivo ainda não estão ligadas: os horários são os da tabela.', 'Live arrivals are not connected yet: times come from the timetable.'],
  places_by: ['Endereços e lugares:', 'Addresses and places:'],
  data_by: ['Rotas e horários:', 'Routes and timetables:'], disclaimer: ['Confira com a operadora antes de viagens importantes.', 'Check with the operator before important trips.'],
  privacy: ['Seus trajetos ficam só neste aparelho. A busca de rotas envia os dois pontos ao Transitous.', 'Your trips stay on this device. A route search sends both points to Transitous.'],
  other_lang: ['English', 'Português'], light: ['Mudar para o modo claro', 'Switch to light mode'], dark: ['Mudar para o modo escuro', 'Switch to dark mode'],
};
let lang = 0;
try { lang = localStorage.getItem('mycommute.lang') === 'en' ? 1 : 0; } catch { /* private mode */ }

export const langCode = () => (lang ? 'en' : 'pt');
export function t(key, vars) {
  let s = (TEXT[key] || [key, key])[lang];
  for (const k in vars || {}) s = s.replace(`{${k}}`, () => vars[k]);
  return s;
}
export function switchLang() {
  lang = lang ? 0 : 1;
  try { localStorage.setItem('mycommute.lang', langCode()); } catch { /* this visit only */ }
}
export function translatePage() {
  document.documentElement.lang = lang ? 'en' : 'pt-BR';
  document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t); });
}
