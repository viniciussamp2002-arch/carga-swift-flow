import { describe, expect, it } from "vitest";
import { findCoords, geoKey, routeStops, routeSummary, type GeoIndex } from "./load-route";

const n = (id: string, cidade: string, status = "em_rota") => ({ id, numero: id, cliente: `Cliente ${id}`, cidade, uf: "PI", status });
const layout = [{ id: "a", descricao: "", notas: ["3"] }, { id: "b", descricao: "", notas: ["1", "2"] }, { id: "c", descricao: "", notas: ["4"] }];

describe("routeStops", () => {
  it("reverses the saved loading-map sequence, one stop per city, without changing the loading map", () => {
    const stops = routeStops([n("1", "Floriano"), n("2", "Floriano"), n("3", "Urucui"), n("4", "Bom Jesus")], [], layout, true);
    expect(stops.map((s) => `${s.seq} ${s.key}`)).toEqual(["1 BOM JESUS/PI", "2 FLORIANO/PI", "3 URUCUI/PI"]);
    expect(stops[1]?.total).toBe(2);
    expect(layout.map((g) => g.notas)).toEqual([["3"], ["1", "2"], ["4"]]);
  });

  it("turns a city green only when every note there is delivered", () => {
    const stops = routeStops([n("1", "Floriano", "entregue"), n("2", "Floriano"), n("3", "Urucui", "entregue"), n("4", "Bom Jesus")], [], layout, true);
    expect(stops.map((s) => s.state)).toEqual(["pendente", "parcial", "entregue"]);
    expect(stops.map((s) => s.next)).toEqual([true, false, false]);
    expect(routeSummary(stops)).toMatchObject({ total: 3, done: 1 });
    expect(routeSummary(stops).next?.key).toBe("BOM JESUS/PI");
  });

  it("keeps a returned note in its city without counting it as delivered", () => {
    const back = [{ tipo: "retorno", nota: n("3", "Urucui", "disponivel") }, { tipo: "recusa", nota: n("2", "Floriano", "devolvida") }];
    const stops = routeStops([n("1", "Floriano", "entregue"), n("4", "Bom Jesus")], back, layout, true);
    expect(stops.map((s) => `${s.key} ${s.state} ${s.delivered}/${s.total}`)).toEqual(["BOM JESUS/PI pendente 0/1", "FLORIANO/PI entregue 1/2", "URUCUI/PI voltou 0/1"]);
    expect(stops[1]?.notes.map((x) => x.outcome).sort()).toEqual(["entregue", "recusa"]);
  });

  it("marks no next stop while the load has not left", () => {
    expect(routeStops([n("1", "Floriano")], [], [], false).some((s) => s.next)).toBe(false);
  });

  it("makes Campo Maior the first delivery when it is ninth in loading order", () => {
    const cities = ["Floriano", "Picos", "Oeiras", "Piripiri", "Pedro II", "Parnaíba", "Barras", "Altos", "Campo Maior"];
    const notes = cities.map((city, i) => n(String(i + 1), city));
    const loading = notes.map((note) => ({ id: note.id, notas: [note.id] }));
    const stops = routeStops(notes, [], loading, true);
    expect(stops.map((stop) => stop.cidade)).toEqual([...cities].reverse().map((city) => city.toUpperCase()));
    expect(routeSummary(stops).next).toMatchObject({ seq: 1, cidade: "CAMPO MAIOR" });
    notes[8]!.status = "entregue";
    expect(routeSummary(routeStops(notes, [], loading, true)).next?.cidade).toBe("ALTOS");
  });
});

describe("city coordinates", () => {
  const index: GeoIndex = { PI: { "BARRA D ALCANTARA": [-6.516, -42.115], URUCUI: [-7.239, -44.557] } };
  it("matches names written with or without accents and apostrophes", () => {
    expect(geoKey("Barra D'Alcântara")).toBe("BARRA D ALCANTARA");
    expect(findCoords(index, "BARRA D ALCANTARA", "pi")).toEqual([-6.516, -42.115]);
    expect(findCoords(index, "Uruçuí", "PI")).toEqual([-7.239, -44.557]);
  });
  it("returns nothing for an unknown city or another state", () => {
    expect(findCoords(index, "Urucui", "MA")).toBeNull();
    expect(findCoords(index, "Cidade Inexistente", "PI")).toBeNull();
  });
});
