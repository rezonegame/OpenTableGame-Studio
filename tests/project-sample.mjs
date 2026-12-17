import { create } from "../src/model.ts";
import { reference } from "../src/workspace.ts";
import { part, blank, tile } from "../src/atlas.ts";
const rules = create(2),
  board = create(7),
  cards = create(1, true);
rules.title = "渡口规则";
rules.rules =
  "每轮可采集一次或交付一次。林场提供两份木材，港口消耗四份木材换一张订单。率先完成三张订单获胜。";
board.title = "河谷地图";
cards.title = "港口订单";
cards.items[0].reference = reference(board, "");
board.items[0].reference = reference(rules, "");
board.media = {
  river:
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
};
board.assets = ["river"];
const a = (board.atlas = blank()),
  forest = part("terrain"),
  shield = part("token"),
  panel = part("panel"),
  v = tile("square");
forest.title = "林场";
shield.title = "订单";
panel.title = "渡口商人";
v.title = "河流";
v.color = "#d1e6f4";
v.n = 0;
board.templates = [{ name: "渡口面板", layout: panel.layout }];
a.tiles.push(forest, shield, panel, v);
a.free = {
  width: 300,
  height: 190,
  objects: [
    ...Array.from({ length: 6 }, (_, i) => ({
      id: v.id,
      x: 50 * i,
      y: 70,
      w: 50,
      h: 50,
    })),
    { id: forest.id, x: 10, y: 12, w: 65, h: 55 },
    { id: shield.id, x: 235, y: 135, w: 35, h: 40 },
  ],
};
console.log(JSON.stringify([cards, board, rules]));
