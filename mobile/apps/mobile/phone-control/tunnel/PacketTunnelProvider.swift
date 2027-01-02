/**
 * The principal class of the DaniDexPhoneTunnel extension. The route and its checks are the unchanged
 * cell-use sources next to this file. Only packets for the one address of this phone go in, and they
 * come back to the same phone: there is no VPN server.
 */
final class PacketTunnelProvider: CellUsePacketTunnelProvider, @unchecked Sendable {}
