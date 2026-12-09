// A live position, outside any framework's reactivity: a player pushes the
// moment it is at (in seconds), a position bar and its clock read it. Since
// 1.2 it is the transport's `TimeSource`; the name stays for 1.1.1's players.
export type { TimeSource as PositionSource } from "./time";
