/**
 * The Dani turn budget, in one place.
 *
 * Three numbers decide whether a turn on the Dani route can ever produce an answer, and until now each lived in
 * its own file with its own owner: the app's limit on a turn that produced nothing, the proxy's wait for the
 * hosted endpoint, and the account worker's chain of free models. They did not fit inside each other, so a
 * slow day spent the whole turn waiting and then answered after the app had already called the turn dead. That
 * is what a user sees as a model that stopped responding.
 *
 * The rule these numbers have to keep: the worker must answer before the proxy stops waiting, and the proxy
 * must stop waiting early enough that a second attempt still fits inside one turn. Change one and the others
 * move with it; there is no fourth number.
 */

/** The app ends a turn that has produced nothing for this long. */
export const TURN_STALL_MS = 120_000;

/**
 * One wait for the hosted endpoint. Measured against the real endpoint with a signed-in session on 11 December:
 * the fast model answers in 2.4s and the deep one took 45.4s, 32.4s and 38.5s for a one-word prompt. So this
 * sits above the slowest measured answer or a working request is cut off, and two attempts still fit inside one
 * turn: 2 x 55,000 is 110,000, inside 120,000 with room. The fast row never comes near it.
 */
export const HOSTED_ATTEMPT_MS = 55_000;

/** The worker's whole chain of free models: the proxy's wait, less a margin to send what it found. */
export const WORKER_CHAIN_MS = HOSTED_ATTEMPT_MS - 5_000; // 50,000
