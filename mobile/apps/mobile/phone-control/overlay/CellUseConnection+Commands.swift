
// Added by Dani Dex. The build appends this to CellUseConnection.swift, because `driver` is private to
// that file and its public API sends input only for a bounded run of an agent.
#if os(iOS)
extension CellUseConnection {
    /// The saved pairing that the current session uses.
    public var sessionDeviceID: String? { driver.session?.device.id.rawValue }

    /// Sends one command. Only the release of held input goes out when the screen or the input is not ready.
    public func send(_ command: DeviceCommand) async throws {
        guard let session = driver.session, state.isReady || command == .releaseAllInput else {
            throw PhoneSetupIssue.inputUnavailable
        }
        try await session.command(command)
    }
}
#endif
