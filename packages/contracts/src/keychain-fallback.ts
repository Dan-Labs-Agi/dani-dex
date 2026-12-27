/** What the app tells the window when the system keychain did not answer and it fell back to its own key file. */
export interface KeychainFallbackNotice {
  readonly message: string;
}
