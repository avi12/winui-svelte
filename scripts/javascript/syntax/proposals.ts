import list from "./proposals.json" with { type: "json" };

/** Every proposal TC39 has finished since ES2016, and whether it is syntax: the committed copy of its list. */
export const finishedProposals = list.proposals;
