import { bracketFromSeeds } from "../../shared/nba.js";

export const SEEDS = {
  E: ["BOS", "NYK", "MIL", "CLE", "ORL", "IND", "PHI", "MIA"],
  W: ["OKC", "DEN", "MIN", "LAC", "DAL", "PHX", "LAL", "NOP"],
};
export const BRACKET = bracketFromSeeds(SEEDS);

/** Every series won by the better seed: Boston beats Oklahoma City. */
export const CHALK = {
  E1: "BOS",
  E2: "CLE",
  E3: "MIL",
  E4: "NYK",
  W1: "OKC",
  W2: "LAC",
  W3: "MIN",
  W4: "DEN",
  ES1: "BOS",
  ES2: "NYK",
  WS1: "OKC",
  WS2: "DEN",
  ECF: "BOS",
  WCF: "OKC",
  FINALS: "BOS",
};
