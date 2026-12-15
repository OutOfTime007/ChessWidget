// Lichess Puzzle Widget til Scriptable (iPad/iPhone)
// Viser et nyt, tilfældigt puslespil fra lichess.org hver gang widgetten opdateres.
// Tryk på widgetten for at løse puslespillet på lichess.org.
//
// Widget-parameter (valgfri): et motiv, f.eks. mateIn2, fork, pin, endgame, backRankMate.
// Er feltet tomt, får du blandede puslespil.

const ANGLE = (args.widgetParameter || "").trim();

// Valgfrit: personligt Lichess-token (rettighed "puzzle:read"), så du får puslespil på dit niveau.
// Opret det på lichess.org/account/oauth/token og indsæt det mellem anførselstegnene.
// Tomt = tilfældige puslespil uden login.
const TOKEN = "";
const CHESSJS_URL = "https://cdnjs.cloudflare.com/ajax/libs/chess.js/0.10.3/chess.min.js";

const fm = FileManager.local();
const dir = fm.joinPath(fm.documentsDirectory(), "lichess-puzzle");
if (!fm.fileExists(dir)) fm.createDirectory(dir);
const chessPath = fm.joinPath(dir, "chess.js");
const lastPath = fm.joinPath(dir, "last-" + (ANGLE || "mixed") + ".json");

const THEMES = {
  mate: "Mat", mateIn1: "Mat i 1", mateIn2: "Mat i 2", mateIn3: "Mat i 3", mateIn4: "Mat i 4", mateIn5: "Mat i 5",
  backRankMate: "Bagerste række", smotheredMate: "Kvalt mat", anastasiaMate: "Anastasias mat",
  arabianMate: "Arabisk mat", bodenMate: "Bodens mat", hookMate: "Krogmat", doubleBishopMate: "To løbere",
  fork: "Gaffel", pin: "Binding", skewer: "Spyd", discoveredAttack: "Opdækket angreb",
  doubleCheck: "Dobbeltskak", hangingPiece: "Ubeskyttet brik", trappedPiece: "Fanget brik",
  sacrifice: "Offer", deflection: "Aflednig", attraction: "Tiltrækning", clearance: "Rydning",
  interference: "Blokering", intermezzo: "Mellemtræk", quietMove: "Stille træk", zugzwang: "Træktvang",
  advancedPawn: "Fremrykket bonde", promotion: "Forvandling", underPromotion: "Underforvandling",
  capturingDefender: "Fjern forsvarer", exposedKing: "Udsat konge", kingsideAttack: "Kongeflanke",
  queensideAttack: "Dronningeflanke", defensiveMove: "Forsvar", equality: "Udligning",
  advantage: "Fordel", crushing: "Afgørende fordel", opening: "Åbning", middlegame: "Midtspil",
  endgame: "Slutspil", rookEndgame: "Tårnslutspil", pawnEndgame: "Bondeslutspil",
  bishopEndgame: "Løberslutspil", knightEndgame: "Springerslutspil", queenEndgame: "Dronningslutspil",
  short: "Kort", long: "Lang", veryLong: "Meget lang", oneMove: "Ét træk",
  master: "Mesterparti", masterVsMaster: "Mester mod mester", superGM: "Stormesterparti",
};

// --- chess.js: hentes én gang og gemmes lokalt ---------------------------------
async function getChess() {
  let src = null;
  if (fm.fileExists(chessPath)) src = fm.readString(chessPath);
  if (!src || src.length < 5000) {
    src = await new Request(CHESSJS_URL).loadString();
    if (!src || src.length < 5000) throw new Error("Kunne ikke hente skakmotor");
    fm.writeString(chessPath, src);
  }
  const exp = {};
  const factory = new Function(
    "exports",
    src + "\n;return (typeof Chess !== 'undefined') ? Chess : exports.Chess;"
  );
  const Chess = factory(exp);
  if (!Chess) throw new Error("Skakmotor kunne ikke startes");
  return Chess;
}

// --- Lichess ------------------------------------------------------------------
async function fetchPuzzle() {
  const url = "https://lichess.org/api/puzzle/next" + (ANGLE ? "?angle=" + encodeURIComponent(ANGLE) : "");
  const req = new Request(url);
  req.headers = { Accept: "application/json", "User-Agent": "ScriptableLichessWidget/1.0" };
  if (TOKEN) req.headers.Authorization = "Bearer " + TOKEN;
  const data = await req.loadJSON();
  if (!data || !data.puzzle || !data.game || !data.game.pgn) throw new Error("Uventet svar fra Lichess");
  return data;
}

// Afspil partiet frem til puslespillets startstilling.
function buildPosition(Chess, data) {
  const sans = data.game.pgn
    .replace(/\{[^}]*\}/g, " ")
    .trim()
    .split(/\s+/)
    .map((s) => s.replace(/^\d+\.+/, ""))
    .filter((s) => s && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(s));
  const ip = data.puzzle.initialPly;
  const sol0 = data.puzzle.solution[0];
  for (const n of [ip + 1, ip, ip + 2]) {
    if (n < 1 || n > sans.length) continue;
    const g = new Chess();
    let ok = true;
    let last = null;
    for (let i = 0; i < n; i++) {
      const m = g.move(sans[i], { sloppy: true });
      if (!m) { ok = false; break; }
      last = m;
    }
    if (!ok) continue;
    const legal = g.moves({ verbose: true }).some((m) => m.from + m.to + (m.promotion || "") === sol0);
    if (legal) return { g, last };
  }
  throw new Error("Kunne ikke opbygge stillingen");
}

// --- Tegn brættet ---------------------------------------------------------------
const GLYPH = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };

function drawBoard(g, last) {
  const S = 800;
  const sq = S / 8;
  const flipped = g.turn() === "b"; // spilleren, der skal trække, vender ind mod bunden
  const dc = new DrawContext();
  dc.size = new Size(S, S);
  dc.opaque = true;
  dc.respectScreenScale = false;

  const board = g.board();
  const pos = (name) => {
    const f = "abcdefgh".indexOf(name[0]);
    const r = 8 - parseInt(name[1], 10);
    return { c: flipped ? 7 - f : f, r: flipped ? 7 - r : r };
  };

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const light = (r + c) % 2 === 0;
      dc.setFillColor(new Color(light ? "#f2efe6" : "#9a968d"));
      dc.fillRect(new Rect(c * sq, r * sq, sq, sq));
    }
  }
  if (last) {
    dc.setFillColor(new Color("#f7ec5a", 0.55));
    for (const name of [last.from, last.to]) {
      const p = pos(name);
      dc.fillRect(new Rect(p.c * sq, p.r * sq, sq, sq));
    }
  }

  dc.setFont(Font.systemFont(sq * 0.8));
  dc.setTextAlignedCenter();
  for (let fr = 0; fr < 8; fr++) {
    for (let ff = 0; ff < 8; ff++) {
      const piece = board[fr][ff];
      if (!piece) continue;
      const r = flipped ? 7 - fr : fr;
      const c = flipped ? 7 - ff : ff;
      const glyph = GLYPH[piece.type] + "︎";
      const rect = new Rect(c * sq, r * sq - sq * 0.07, sq, sq);
      if (piece.color === "w") {
        dc.setTextColor(new Color("#2a2118"));
        for (const [dx, dy] of [[-3, 0], [3, 0], [0, -3], [0, 3], [-2, -2], [2, 2], [-2, 2], [2, -2]]) {
          dc.drawTextInRect(glyph, new Rect(rect.x + dx, rect.y + dy, sq, sq));
        }
        dc.setTextColor(Color.white());
        dc.drawTextInRect(glyph, rect);
      } else {
        dc.setTextColor(new Color("#17140f"));
        dc.drawTextInRect(glyph, rect);
      }
    }
  }
  return dc.getImage();
}

// --- Widget ---------------------------------------------------------------------
function describe(g, data) {
  const side = g.turn() === "w" ? "Hvid trækker" : "Sort trækker";
  const nMoves = Math.ceil(data.puzzle.solution.length / 2);
  const themes = (data.puzzle.themes || [])
    .filter((t) => THEMES[t])
    .slice(0, 3)
    .map((t) => THEMES[t])
    .join(" · ");
  return {
    side,
    task: "Find " + nMoves + (nMoves === 1 ? " træk" : " træk"),
    rating: "Sværhed " + data.puzzle.rating,
    themes,
  };
}

function addText(parent, text, size, color, bold) {
  const t = parent.addText(text);
  t.font = bold ? Font.boldSystemFont(size) : Font.mediumSystemFont(size);
  t.textColor = new Color(color);
  return t;
}

// Hent brættet som billede fra Lichess (samme brikker som på lichess.org).
// Kan det ikke hentes, tegnes brættet lokalt i stedet.
async function boardImage(g, last) {
  try {
    const flippedColor = g.turn() === "w" ? "white" : "black";
    let url =
      "https://lichess1.org/export/fen.gif?fen=" + encodeURIComponent(g.fen()) +
      "&color=" + flippedColor + "&theme=newspaper&piece=cburnett";
    if (last) url += "&lastMove=" + last.from + last.to;
    if (g.in_check()) {
      const b = g.board();
      for (let r = 0; r < 8; r++) {
        for (let f = 0; f < 8; f++) {
          const pc = b[r][f];
          if (pc && pc.type === "k" && pc.color === g.turn()) url += "&check=" + "abcdefgh"[f] + (8 - r);
        }
      }
    }
    const req = new Request(url);
    req.headers = { "User-Agent": "ScriptableLichessWidget/1.0" };
    const img = await req.loadImage();
    if (img && img.size.width > 100) return img;
  } catch (e) {}
  return drawBoard(g, last);
}

// Afrund brættets hjørner lidt ved at male hjørnerne i widgettens baggrundsfarve.
function roundCorners(img, r) {
  const S = 800;
  const dc = new DrawContext();
  dc.size = new Size(S, S);
  dc.opaque = true;
  dc.respectScreenScale = false;
  dc.drawImageInRect(img, new Rect(0, 0, S, S));
  dc.setFillColor(new Color("#262421"));
  const k = 0.5523 * r;
  const corners = [[0, 0, 1, 1], [S, 0, -1, 1], [0, S, 1, -1], [S, S, -1, -1]];
  for (const [x, y, sx, sy] of corners) {
    const p = new Path();
    p.move(new Point(x, y));
    p.addLine(new Point(x + sx * r, y));
    p.addCurve(
      new Point(x, y + sy * r),
      new Point(x + sx * (r - k), y),
      new Point(x, y + sy * (r - k))
    );
    p.closeSubpath();
    dc.addPath(p);
    dc.fillPath();
  }
  return dc.getImage();
}

async function buildWidget() {
  const w = new ListWidget();
  w.backgroundColor = new Color("#262421");
  w.setPadding(12, 0, 12, 0);
  const next = new Date();
  next.setMinutes(next.getMinutes() + 15);
  w.refreshAfterDate = next;

  try {
    const Chess = await getChess();
    let data;
    let offline = false;
    try {
      data = await fetchPuzzle();
      fm.writeString(lastPath, JSON.stringify(data));
    } catch (e) {
      if (!fm.fileExists(lastPath)) throw e;
      data = JSON.parse(fm.readString(lastPath));
      offline = true;
    }

    const { g, last } = buildPosition(Chess, data);
    const img = roundCorners(await boardImage(g, last), 28);
    w.url = "https://lichess.org/training/" + data.puzzle.id;
    w.spacing = 0;

    const im = w.addImage(img);
    im.applyFittingContentMode();
    im.centerAlignImage();
    im.url = w.url;
  } catch (e) {
    addText(w, "Kunne ikke hente puslespil", 14, "#ffffff", true);
    w.addSpacer(4);
    addText(w, String(e && e.message ? e.message : e), 11, "#bababa", false);
  }
  return w;
}

const widget = await buildWidget();
if (config.runsInWidget) {
  Script.setWidget(widget);
} else {
  await widget.presentLarge();
}
Script.complete();
