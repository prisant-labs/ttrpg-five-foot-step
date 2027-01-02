// The campaigns that the website serves at /labs/campaigns/. Every map here is original: its name, floor plan, rooms and text.
// Never add a map that is drawn from a published adventure or traced from a picture (README.md, "What stays out").
// Each map's file is site/campaigns/<campaign>/maps/<id>.battlemap.json or <id>.town.json, and its picture is pictures/<id>.jpg.
export const campaigns = [{
  id: "kestrel-road", name: "The Kestrel Road", date: "2027-01-01",
  text: "An original set of two towns and nine battle maps along one old trade road, from a river crossing to a mine with a singing anvil.",
  intro: "Use the maps together or one at a time, and bring your own story. Red markers show where enemies stand, and the trap numbers are only a start. Nobody has played these maps yet.",
  parts: [
    ["Hollinford and the road", [
      ["hollinford", "Hollinford", "A village at a river crossing, with an inn, a tavern, a smithy and farms. A base for the party.", "Town"],
      ["cartwheel-bend", "Cartwheel Bend", "An overturned cart on a bend in the road, with cover on both sides and a muddy trail out.", "34 × 24 squares"],
      ["gullet-hollow", "Gullet Hollow", "Toll thieves live in an old lime kiln. A hidden flue leads round the front door. Level 2 is for the game master only.", "36 × 28 squares, 2 levels"],
    ]],
    ["The hills and the wood", [
      ["kestrel-watch", "Kestrel Watch", "A broken watchtower, a dry well and somebody who digs. A signal vault lies below.", "32 × 30 squares, 2 levels"],
      ["gannets-notch", "Gannet’s Notch", "A raiders’ camp in a ravine, with a lookout in front and a thorny gully round the back.", "42 × 30 squares"],
      ["bramble-parlour", "The Bramble Parlour", "A house of living thorns, and a table laid for two. Made for a talk and not for a fight.", "22 × 22 squares"],
      ["thornwall-keep", "Thornwall Keep", "A stronghold round a drowned courtyard, with an undercroft and more than one way in.", "44 × 40 squares, 2 levels"],
    ]],
    ["Emberwick and the mine", [
      ["emberwick", "Emberwick", "A glassmakers’ town that burned. Most houses are ruins, and a few still have a roof.", "Town"],
      ["emberwick-glassworks", "The Glassworks", "A dragon sleeps among the furnaces. An ash tunnel runs under the floor.", "42 × 34 squares, 2 levels"],
      ["emberwick-perfumers-house", "The Perfumer’s House", "A small house with a wild garden, burned boards and a locked bedroom.", "28 × 26 squares, 2 levels"],
      ["anvil-deeps", "The Anvil Deeps", "A mine in three levels: old galleries, a river in the dark and a great forge.", "56 × 40 squares, 3 levels"],
    ]],
  ],
}];
