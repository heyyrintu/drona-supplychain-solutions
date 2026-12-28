// Drona TMS trip planner. Runs entirely in the browser: no order data leaves the page.
// Method: Clarke-Wright savings to group orders into trips, then 2-opt to order the stops.
// This is a deterministic optimiser, not an AI model.
(function (root) {
  'use strict';

  // Approximate town or industrial-area centres (latitude, longitude).
  const PLACES = {
    'Alwar': [27.553, 76.635], 'Bahadurgarh': [28.692, 76.924], 'Bawal': [28.079, 76.583],
    'Bhiwadi': [28.210, 76.861], 'Bilaspur (Gurugram)': [28.302, 76.900], 'Delhi (Okhla)': [28.535, 77.273],
    'Delhi (Narela)': [28.843, 77.092], 'Dharuhera': [28.206, 76.797], 'Faridabad': [28.408, 77.318],
    'Farrukhnagar': [28.448, 76.824], 'Ghaziabad': [28.669, 77.454], 'Greater Noida': [28.474, 77.504],
    'Gurugram': [28.459, 77.027], 'Hapur': [28.731, 77.776], 'Jaipur': [26.912, 75.787],
    'Jhajjar': [28.606, 76.656], 'Karnal': [29.686, 76.990], 'Kundli': [28.875, 77.120],
    'Luhari (Jhajjar)': [28.400, 76.750], 'Manesar': [28.357, 76.938], 'Meerut': [28.984, 77.706],
    'Neemrana': [27.989, 76.388], 'Noida': [28.570, 77.320], 'Palwal': [28.144, 77.326],
    'Panipat': [29.391, 76.970], 'Rewari': [28.199, 76.617], 'Rohtak': [28.895, 76.607],
    'Sohna': [28.247, 77.066], 'Sonipat': [28.993, 77.015], 'Tauru': [28.212, 76.952]
  };

  // Roads are longer than straight lines; 1.3 is a planning estimate, not a routed distance.
  const ROAD_FACTOR = 1.3;

  function distanceKm(from, to) {
    const [lat1, lng1] = PLACES[from];
    const [lat2, lng2] = PLACES[to];
    const rad = Math.PI / 180;
    const a = Math.sin((lat2 - lat1) * rad / 2) ** 2 +
      Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lng2 - lng1) * rad / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(a)) * ROAD_FACTOR;
  }

  function routeKm(depot, stops) {
    const path = [depot, ...stops.map(stop => stop.place), depot];
    let km = 0;
    for (let i = 1; i < path.length; i++) km += distanceKm(path[i - 1], path[i]);
    return km;
  }

  // Freight rule for one trip. Change this to match your transporter contracts.
  function tripFreight(km, stopCount, settings) {
    return km * settings.ratePerKm;
  }

  const load = stops => stops.reduce((sum, stop) => sum + stop.kg, 0);

  function twoOpt(depot, stops) {
    let best = stops;
    let improved = true;
    while (improved) {
      improved = false;
      for (let i = 0; i < best.length - 1; i++) {
        for (let j = i + 1; j < best.length; j++) {
          const candidate = [...best.slice(0, i), ...best.slice(i, j + 1).reverse(), ...best.slice(j + 1)];
          if (routeKm(depot, candidate) < routeKm(depot, best) - 1e-9) {
            best = candidate;
            improved = true;
          }
        }
      }
    }
    return best;
  }

  // Baseline: load vehicles in the order the shipments were entered.
  function asEntered(orders, settings) {
    const trips = [];
    for (const order of orders) {
      const trip = trips[trips.length - 1];
      if (trip && load(trip) + order.kg <= settings.capacityKg && trip.length < settings.maxStops) trip.push(order);
      else trips.push([order]);
    }
    return trips;
  }

  function optimise(orders, settings) {
    const depot = settings.depot;
    let trips = orders.map(order => [order]);
    const savings = [];
    for (let i = 0; i < orders.length; i++) {
      for (let j = i + 1; j < orders.length; j++) {
        savings.push({
          a: orders[i], b: orders[j],
          km: distanceKm(depot, orders[i].place) + distanceKm(depot, orders[j].place) -
            distanceKm(orders[i].place, orders[j].place)
        });
      }
    }
    savings.sort((x, y) => y.km - x.km);
    for (const saving of savings) {
      if (saving.km <= 0) break;
      const first = trips.find(trip => trip.includes(saving.a));
      const second = trips.find(trip => trip.includes(saving.b));
      if (first === second || first.length + second.length > settings.maxStops ||
        load(first) + load(second) > settings.capacityKg) continue;
      const isEnd = (trip, stop) => trip[0] === stop || trip[trip.length - 1] === stop;
      if (!isEnd(first, saving.a) || !isEnd(second, saving.b)) continue;
      const left = first[first.length - 1] === saving.a ? first : [...first].reverse();
      const right = second[0] === saving.b ? second : [...second].reverse();
      trips = trips.filter(trip => trip !== first && trip !== second);
      trips.push([...left, ...right]);
    }
    return trips.map(trip => twoOpt(depot, trip));
  }

  function describe(trips, settings) {
    return trips.map((stops, index) => {
      const km = routeKm(settings.depot, stops);
      let clock = settings.startMinutes;
      let from = settings.depot;
      const timed = stops.map(stop => {
        clock += distanceKm(from, stop.place) / settings.speedKmph * 60;
        const arrival = clock;
        clock += settings.unloadMinutes;
        from = stop.place;
        return { ...stop, arrival };
      });
      return {
        id: 'TRIP-' + String(index + 1).padStart(2, '0'),
        stops: timed, km, kg: load(stops),
        utilisation: load(stops) / settings.capacityKg,
        returnAt: clock + distanceKm(from, settings.depot) / settings.speedKmph * 60,
        freight: tripFreight(km, stops.length, settings)
      };
    });
  }

  function plan(orders, settings) {
    const fits = orders.filter(order => order.kg <= settings.capacityKg);
    const oversize = orders.filter(order => order.kg > settings.capacityKg);
    const total = trips => trips.reduce((sum, trip) => sum + trip.km, 0);
    const baseline = describe(asEntered(fits, settings), settings);
    let trips = describe(optimise(fits, settings), settings);
    // The heuristic is not guaranteed to win, so never return a plan worse than the input order.
    if (total(trips) > total(baseline)) trips = baseline;
    return { trips, baseline, oversize, km: total(trips), baselineKm: total(baseline) };
  }

  const api = { PLACES, distanceKm, routeKm, tripFreight, plan };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  root.DronaPlanner = api;

  // ---- Page ----
  const form = document.querySelector('#planner-form');
  if (!form) return;

  const SAMPLE = [['Bawal', 1800], ['Faridabad', 2200], ['Neemrana', 2500], ['Ghaziabad', 1500],
    ['Dharuhera', 1200], ['Noida', 1900], ['Bhiwadi', 900], ['Palwal', 1400]];
  const rows = document.querySelector('#order-rows');
  const output = document.querySelector('#plan-output');
  const message = document.querySelector('#planner-message');
  const exportButton = document.querySelector('#plan-export');
  let current = null;

  const element = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const clockText = minutes => {
    const m = Math.round(minutes);
    const day = Math.floor(m / 1440);
    return String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0') + (day ? ' +' + day + 'd' : '');
  };
  const kmText = km => Math.round(km).toLocaleString('en-IN') + ' km';
  const rupees = value => '₹' + Math.round(value).toLocaleString('en-IN');

  function placeSelect(value, label) {
    const select = element('select');
    select.setAttribute('aria-label', label);
    for (const place of Object.keys(PLACES)) select.append(new Option(place, place, false, place === value));
    return select;
  }

  function addRow(place, kg) {
    const row = element('tr');
    const weight = element('input');
    Object.assign(weight, { type: 'number', min: 1, max: 60000, required: true, value: kg });
    weight.setAttribute('aria-label', 'Weight in kg');
    const remove = element('button', 'Remove', 'row-remove');
    remove.type = 'button';
    remove.addEventListener('click', () => { row.remove(); number(); clear(); });
    for (const child of [element('span'), placeSelect(place, 'Delivery place'), weight, remove]) {
      const cell = element('td');
      cell.append(child);
      row.append(cell);
    }
    rows.append(row);
    number();
  }
  const number = () => [...rows.children].forEach((row, i) => { row.querySelector('span').textContent = 'S' + (i + 1); });

  function clear() {
    current = null;
    exportButton.disabled = true;
    output.replaceChildren();
    message.textContent = 'Inputs changed. Select Plan trips to update the plan.';
  }

  function render(result) {
    const saved = result.baselineKm - result.km;
    const metrics = element('div', undefined, 'tms-metrics');
    for (const [label, value] of [
      ['Vehicles', String(result.trips.length)],
      ['Total distance', kmText(result.km)],
      ['Saved vs entered order', kmText(saved) + ' (' + Math.round(100 * saved / (result.baselineKm || 1)) + '%)'],
      ['Estimated freight', rupees(result.trips.reduce((sum, trip) => sum + trip.freight, 0))]
    ]) {
      const box = element('div');
      box.append(element('span', label), element('strong', value));
      metrics.append(box);
    }
    const cards = result.trips.map(trip => {
      const card = element('article', undefined, 'trip-card');
      const head = element('header');
      head.append(element('h3', trip.id), element('span', kmText(trip.km) + ' · ' + rupees(trip.freight)));
      const bar = element('div', undefined, 'load-bar');
      const fill = element('span');
      fill.style.width = Math.round(trip.utilisation * 100) + '%';
      bar.append(fill);
      const list = element('ol');
      for (const stop of trip.stops) {
        const item = element('li');
        item.append(element('strong', stop.place), element('span', stop.id + ' · ' + stop.kg.toLocaleString('en-IN') + ' kg · arrive ' + clockText(stop.arrival)));
        list.append(item);
      }
      card.append(head, element('p', 'Load ' + trip.kg.toLocaleString('en-IN') + ' kg, ' + Math.round(trip.utilisation * 100) + '% of capacity. Back at depot ' + clockText(trip.returnAt) + '.'), bar, list);
      return card;
    });
    const grid = element('div', undefined, 'trip-grid');
    grid.append(...cards);
    output.replaceChildren(metrics, grid);
  }

  function run() {
    if (!form.reportValidity()) return;
    const value = name => form.elements.namedItem(name).value;
    const [hours, minutes] = value('start').split(':').map(Number);
    const settings = {
      depot: value('depot'), capacityKg: Number(value('capacity')), maxStops: Number(value('stops')),
      ratePerKm: Number(value('rate')), speedKmph: Number(value('speed')), unloadMinutes: Number(value('unload')),
      startMinutes: hours * 60 + minutes
    };
    const orders = [...rows.children].map((row, i) => ({
      id: 'S' + (i + 1), place: row.querySelector('select').value, kg: Number(row.querySelector('input').value)
    }));
    if (!orders.length) { message.textContent = 'Add at least one shipment.'; return; }
    current = plan(orders, settings);
    render(current);
    exportButton.disabled = !current.trips.length;
    message.textContent = current.oversize.length
      ? 'Not planned, heavier than one vehicle: ' + current.oversize.map(order => order.id).join(', ') + '. Split the load or raise the capacity.'
      : orders.length + (orders.length === 1 ? ' shipment' : ' shipments') + ' planned.';
  }

  function download() {
    const lines = [['Trip', 'Stop', 'Shipment', 'Place', 'Weight kg', 'Arrival', 'Trip km', 'Trip freight INR']];
    for (const trip of current.trips) trip.stops.forEach((stop, i) => lines.push([trip.id, i + 1, stop.id, stop.place, stop.kg, clockText(stop.arrival), Math.round(trip.km), Math.round(trip.freight)]));
    const link = element('a');
    link.href = URL.createObjectURL(new Blob([lines.map(line => line.map(cell => '"' + cell + '"').join(',')).join('\r\n')], { type: 'text/csv' }));
    link.download = 'drona-tms-trip-plan.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  const depot = placeSelect('Manesar', 'Depot');
  Object.assign(depot, { id: 'depot', name: 'depot' });
  document.querySelector('#depot-slot').append(depot);
  SAMPLE.forEach(([place, kg]) => addRow(place, kg));
  form.addEventListener('submit', event => { event.preventDefault(); run(); });
  form.addEventListener('input', clear);
  document.querySelector('#order-add').addEventListener('click', () => {
    if (rows.children.length >= 40) { message.textContent = 'This demo plans up to 40 shipments at a time.'; return; }
    addRow('Gurugram', 1000);
    clear();
  });
  exportButton.addEventListener('click', download);
  run();
})(typeof window === 'undefined' ? globalThis : window);
