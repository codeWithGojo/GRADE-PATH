/* Structure diagrams for History stories, drawn by learn.js as SVG boxes and arrows (no copied images).
   Coordinates are in a 600-wide box; h is the diagram height. Each node: [id, label, x, y, width].
   Each edge: [from, to, optional label]. Draft, with the stories they belong to. */
(function (root) {
  "use strict";
  const diagrams = {
    oyo: {
      title: "Checks and balances in Old Oyo", h: 300,
      caption: "The Alaafin ruled with the Oyo Mesi, a council of seven chiefs led by the Basorun; the Ogboni checked the Oyo Mesi; the army was led by the Are-Ona-Kakanfo.",
      nodes: [["alaafin", "Alaafin (king)", 300, 40, 170], ["mesi", "Oyo Mesi (7 chiefs)", 150, 150, 220], ["ogboni", "Ogboni (earth society)", 450, 150, 200], ["army", "Are-Ona-Kakanfo (army)", 150, 255, 220], ["provinces", "Provinces and tributaries", 450, 255, 220]],
      edges: [["mesi", "alaafin", "could reject him"], ["ogboni", "mesi", "checked"], ["alaafin", "provinces", "collected tribute"], ["alaafin", "army"]]
    },
    "delta-states": {
      title: "The house system of a Delta city-state", h: 300,
      caption: "A house was both a trading firm and an extended family; able members, free or enslaved, could rise to lead it.",
      nodes: [["king", "King (Amanyanabo)", 300, 40, 200], ["house1", "Trading house A", 150, 140, 180], ["house2", "Trading house B", 450, 140, 180], ["head", "House head", 150, 230, 150], ["members", "Members, canoes, traders", 450, 240, 220]],
      edges: [["house1", "king", "council"], ["house2", "king", "council"], ["head", "house1", "leads"], ["members", "house2", "work for"]]
    },
    sokoto: {
      title: "How the Sokoto Caliphate was organised", h: 280,
      caption: "Two capitals shared the caliphate; emirs ruled provinces and sent tribute.",
      nodes: [["caliph", "Sultan at Sokoto (east)", 180, 40, 250], ["gwandu", "Emir of Gwandu (west)", 460, 40, 200], ["e1", "Kano, Zaria, Katsina…", 180, 160, 250], ["e2", "Nupe, Ilorin…", 460, 160, 200], ["people", "Districts, towns, villages", 320, 250, 260]],
      edges: [["e1", "caliph", "tribute"], ["e2", "gwandu", "tribute"], ["people", "e1", "taxes"]]
    },
    amalgamation: {
      title: "From colonies and protectorates to Nigeria", h: 300,
      caption: "Separate British territories were merged step by step.",
      nodes: [["lagos", "Lagos Colony (1861)", 120, 40, 200], ["rnc", "Royal Niger Company (1886–1899)", 440, 40, 260], ["south", "Southern Nigeria (1900)", 120, 150, 210], ["north", "Northern Nigeria (1900)", 440, 150, 210], ["south2", "Southern Nigeria + Lagos (1906)", 120, 250, 240], ["nigeria", "Nigeria (1914)", 440, 250, 180]],
      edges: [["lagos", "south2"], ["south", "south2"], ["rnc", "north"], ["rnc", "south"], ["south2", "nigeria"], ["north", "nigeria"]]
    },
    nationalism: {
      title: "Constitutions on the road to independence", h: 140,
      caption: "Each constitution gave Nigerians more say, ending in independence in 1960.",
      nodes: [["c1922", "Clifford 1922", 60, 60, 110], ["c1946", "Richards 1946", 185, 60, 115], ["c1951", "Macpherson 1951", 315, 60, 130], ["c1954", "Lyttelton 1954", 445, 60, 120], ["ind", "1960", 560, 60, 70]],
      edges: [["c1922", "c1946"], ["c1946", "c1951"], ["c1951", "c1954"], ["c1954", "ind"]]
    },
    tiv: {
      title: "A segmentary lineage (Tiv example)", h: 260,
      caption: "Small groups stand apart in small quarrels but join their wider lineage against outsiders.",
      nodes: [["tiv", "Tiv (common ancestor)", 300, 40, 220], ["a", "Lineage A", 160, 130, 140], ["b", "Lineage B", 440, 130, 140], ["a1", "A1", 90, 220, 80], ["a2", "A2", 230, 220, 80], ["b1", "B1", 370, 220, 80], ["b2", "B2", 510, 220, 80]],
      edges: [["a", "tiv"], ["b", "tiv"], ["a1", "a"], ["a2", "a"], ["b1", "b"], ["b2", "b"]]
    }
  };
  root.GradePathHistoryDiagrams = diagrams;
  if (typeof module !== "undefined" && module.exports) module.exports = diagrams;
})(globalThis);
